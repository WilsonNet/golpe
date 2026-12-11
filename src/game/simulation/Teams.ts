import {
	ROUND_FREEZE_MS,
	ROUND_RESET_DELAY_MS,
	TDM_MIN_SCREENS,
	TDM_SCORE_LIMIT,
} from "../../tweakables/match.js";

export {
	ROUND_FREEZE_MS,
	ROUND_RESET_DELAY_MS,
	TDM_MIN_SCREENS,
	TDM_SCORE_LIMIT,
};

/**
 * Team deathmatch: sides, the friendly-fire rule, and the wipe-out round.
 *
 * Pure and shared, like everything else in `simulation/`. The server is the only
 * judge of a kill and of a round ending, but *both* sides ask these functions —
 * a client predicts the black hole's pull through `fieldAffects`, and a client
 * that disagreed about who is a teammate would drag its own side into a hole the
 * server is not pulling them into.
 *
 * No wall-clock reads in here. Elapsed time arrives as a number, exactly as it
 * does in `Deathmatch.ts`.
 *
 * **The mode is a property of the room**, fixed by whoever created it. Deathmatch
 * is still the default; team deathmatch is what `?mode=tdm` asks for.
 */

/** Which ruleset a room plays. */
export type MatchMode = "ffa" | "tdm" | "5cp";

/**
 * A side. `null` is "no team", which is what every fighter in a free-for-all is
 * — and the value that makes the friendly-fire rule fall back to "everybody is
 * hostile" without a mode check at every call site.
 */
export type TeamId = 0 | 1;

export const TEAM_COUNT = 2;

/** What the scoreboard calls each side. Index is the team id. */
export const TEAM_NAMES = ["AZURE", "EMBER"] as const;

/** One fighter, as the round rules see it. */
export interface TeamMember {
	team: TeamId | null;
	alive: boolean;
}

/** One fighter, as auto-balance sees them: humans balance with humans, bots with bots. */
export interface TeamBalanceMember {
	id: string;
	team: TeamId | null;
	bot: boolean;
	alive: boolean;
	/** True while mid-punish so a mid-round balance never becomes a free escape. */
	locked?: boolean;
}

/** A single side reassignment planned by `planAutoBalance`. */
export interface TeamMove {
	id: string;
	from: TeamId;
	to: TeamId;
}

/**
 * Are these two on the same side?
 *
 * `null` is nobody's teammate — including another `null`. That is what makes a
 * free-for-all fall out of the team rules for free: in FFA every fighter carries
 * `team: null`, so every pair is hostile without a single `mode === "ffa"` test
 * anywhere in the damage path.
 */
export function sameTeam(
	a: TeamId | null | undefined,
	b: TeamId | null | undefined,
): boolean {
	return a !== null && a !== undefined && a === b;
}

/**
 * **The friendly-fire rule, and the only place it is written.**
 *
 * Every weapon asks this rather than comparing teams itself: swords in
 * `resolveMeleeHits`, bullets in `tickBullets`, and the black hole through
 * `fieldAffects`. One predicate is what stops a mode being added and one damage
 * path quietly keeping the old behaviour — which in a team game is the bug that
 * loses the round for you.
 */
export function hostile(
	a: TeamId | null | undefined,
	b: TeamId | null | undefined,
): boolean {
	return !sameTeam(a, b);
}

/**
 * The side a new fighter joins: whichever is smaller, ties to the lower id.
 *
 * Deterministic rather than random, so a room seated in one order twice comes
 * out the same way — and so a probe can assert the split instead of hoping for
 * it. Counts arrive indexed by team id.
 */
export function balanceTeam(counts: readonly number[]): TeamId {
	let best: TeamId = 0;
	for (let t = 1; t < TEAM_COUNT; t++) {
		if ((counts[t] ?? 0) < (counts[best] ?? 0)) best = t as TeamId;
	}
	return best;
}

/**
 * The side a newly arriving fighter joins under opt-in auto-balance:
 * pick the side with fewer fighters of the same kind (human vs bot), breaking
 * ties by fewer total fighters, then team 0 (AZURE).
 */
export function balanceTeamFor(
	members: readonly Pick<TeamBalanceMember, "team" | "bot">[],
	isBot: boolean,
): TeamId {
	const sameKind = [0, 0];
	const totals = [0, 0];
	for (const m of members) {
		if (m.team !== 0 && m.team !== 1) continue;
		totals[m.team] = (totals[m.team] ?? 0) + 1;
		if (m.bot === isBot) {
			sameKind[m.team] = (sameKind[m.team] ?? 0) + 1;
		}
	}
	const s0 = sameKind[0] ?? 0;
	const s1 = sameKind[1] ?? 0;
	if (s0 !== s1) return s0 < s1 ? 0 : 1;
	const t0 = totals[0] ?? 0;
	const t1 = totals[1] ?? 0;
	if (t0 !== t1) return t0 < t1 ? 0 : 1;
	return 0;
}

/**
 * Plan the minimal team moves to keep humans split evenly with humans, bots
 * split evenly with bots, and overall side totals within 1 of each other.
 *
 * Dead fighters are moved before living ones, and later-seated fighters before
 * earlier ones. Fighters marked `locked` (mid-stun, root, knockdown, dragon
 * ride, or plunge-stuck) are skipped so auto-balance never grants a free escape.
 */
export function planAutoBalance(
	members: readonly TeamBalanceMember[],
): TeamMove[] {
	const seated = members
		.map((m, idx) => ({ ...m, idx }))
		.filter(
			(m): m is TeamBalanceMember & { team: TeamId; idx: number } =>
				m.team === 0 || m.team === 1,
		);

	let h0 = 0;
	let h1 = 0;
	let b0 = 0;
	let b1 = 0;
	for (const m of seated) {
		if (m.bot) {
			if (m.team === 0) b0++;
			else b1++;
		} else {
			if (m.team === 0) h0++;
			else h1++;
		}
	}

	const totalH = h0 + h1;
	const totalB = b0 + b1;
	const hOpts =
		totalH % 2 === 0
			? [totalH / 2]
			: [Math.ceil(totalH / 2), Math.floor(totalH / 2)];
	const bOpts =
		totalB % 2 === 0
			? [totalB / 2]
			: [Math.ceil(totalB / 2), Math.floor(totalB / 2)];

	let bestTarget: {
		th0: number;
		tb0: number;
		totalMoves: number;
		hMoves: number;
	} | null = null;
	for (const th0 of hOpts) {
		for (const tb0 of bOpts) {
			const team0 = th0 + tb0;
			const team1 = totalH - th0 + (totalB - tb0);
			if (Math.abs(team0 - team1) > 1) continue;
			const hMoves = Math.abs(h0 - th0);
			const totalMoves = hMoves + Math.abs(b0 - tb0);
			if (
				!bestTarget ||
				totalMoves < bestTarget.totalMoves ||
				(totalMoves === bestTarget.totalMoves && hMoves < bestTarget.hMoves) ||
				(totalMoves === bestTarget.totalMoves &&
					hMoves === bestTarget.hMoves &&
					th0 > bestTarget.th0)
			) {
				bestTarget = { th0, tb0, totalMoves, hMoves };
			}
		}
	}

	if (!bestTarget) return [];

	const moves: TeamMove[] = [];
	const collectMoves = (isBot: boolean, current0: number, target0: number) => {
		const delta = current0 - target0;
		if (delta === 0) return;
		const from: TeamId = delta > 0 ? 0 : 1;
		const to: TeamId = from === 0 ? 1 : 0;
		const need = Math.abs(delta);
		const candidates = seated
			.filter((m) => m.bot === isBot && m.team === from && m.locked !== true)
			.sort((a, b) => {
				if (a.alive !== b.alive) return a.alive ? 1 : -1;
				return b.idx - a.idx;
			});
		const count = Math.min(need, candidates.length);
		for (let i = 0; i < count; i++) {
			const pick = candidates[i];
			if (pick) moves.push({ id: pick.id, from, to });
		}
	};

	collectMoves(false, h0, bestTarget.th0);
	collectMoves(true, b0, bestTarget.tb0);
	return moves;
}

/** How many fighters each side has, indexed by team id. */
export function teamCounts(members: readonly TeamMember[]): number[] {
	const counts = new Array<number>(TEAM_COUNT).fill(0);
	for (const m of members) {
		if (m.team === null) continue;
		counts[m.team] = (counts[m.team] ?? 0) + 1;
	}
	return counts;
}

/** How many fighters each side still has standing, indexed by team id. */
export function aliveCounts(members: readonly TeamMember[]): number[] {
	const counts = new Array<number>(TEAM_COUNT).fill(0);
	for (const m of members) {
		if (m.team === null || !m.alive) continue;
		counts[m.team] = (counts[m.team] ?? 0) + 1;
	}
	return counts;
}

/**
 * How a round ended, if it has.
 *
 * `"win"` names the side left standing; `"draw"` is both sides gone on the same
 * tick, which a black hole makes perfectly possible and which scores nobody.
 * `null` means the round is still being fought.
 */
export type RoundResult =
	| { kind: "win"; team: TeamId }
	| { kind: "draw" }
	| null;

/**
 * Is this round over, and who took it?
 *
 * **A round ends by wipe-out, never by a timer.** That is the whole shape of the
 * mode: a dead fighter stays dead, so the last member of a side is playing for
 * their entire team and everyone else is watching them do it.
 *
 * Both sides must have had somebody in them to begin with. Without that check a
 * room with one fighter in it "wipes" the empty side sixty times a second and
 * wins the match before the second player has finished connecting.
 */
export function roundResult(members: readonly TeamMember[]): RoundResult {
	const seated = teamCounts(members);
	for (let t = 0; t < TEAM_COUNT; t++) {
		if ((seated[t] ?? 0) === 0) return null;
	}

	const alive = aliveCounts(members);
	const standing: TeamId[] = [];
	for (let t = 0; t < TEAM_COUNT; t++) {
		if ((alive[t] ?? 0) > 0) standing.push(t as TeamId);
	}
	if (standing.length === 0) return { kind: "draw" };
	if (standing.length === 1)
		return { kind: "win", team: standing[0] as TeamId };
	return null;
}

/**
 * Has a team won the match, and which one?
 *
 * Score first, then the clock — the same order `matchEndReason` uses, and for
 * the same reason: a round won on the final second is a won match rather than an
 * expired one.
 */
export function teamMatchWinner(
	scores: readonly number[],
	scoreLimit: number,
): TeamId | null {
	let best: TeamId | null = null;
	for (let t = 0; t < TEAM_COUNT; t++) {
		const score = scores[t] ?? 0;
		if (score < scoreLimit) continue;
		if (best === null || score > (scores[best] ?? 0)) best = t as TeamId;
	}
	return best;
}

/**
 * Who is ahead on rounds, ignoring the limit. `null` is a tie.
 *
 * What the podium shows when the clock runs out with nobody at the limit.
 */
export function teamAhead(scores: readonly number[]): TeamId | null {
	let best: TeamId = 0;
	let tied = false;
	for (let t = 1; t < TEAM_COUNT; t++) {
		const score = scores[t] ?? 0;
		const bestScore = scores[best] ?? 0;
		if (score > bestScore) {
			best = t as TeamId;
			tied = false;
		} else if (score === bestScore) {
			tied = true;
		}
	}
	return tied ? null : best;
}

/** The name of a side, for a scoreboard row or a battle message. */
export function teamName(team: TeamId | null | undefined): string {
	return team === null || team === undefined
		? ""
		: (TEAM_NAMES[team] ?? `TEAM ${team}`);
}
