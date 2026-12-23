/**
 * The room's decision about what it plays next.
 *
 * Counter-Strike's shape: the host queues the next mode and arena, or puts a
 * ballot to the room and the most votes win. Nothing here touches a fighter or
 * a world — `GameRoom` asks `settle()` once, at the moment a new match starts,
 * and builds whatever comes back.
 */

import type {
	MatchOption,
	NextMatchDecider,
	NextMatchRequest,
	NextMatchState,
} from "../src/game/online/nextMatch.js";
import {
	type MatchMode,
	TDM_MIN_SCREENS,
} from "../src/game/simulation/Teams.js";
import {
	mapKey,
	mapScreens,
	type TilemapSpec,
} from "../src/game/simulation/Tilemap.js";
import { CP_SCREENS } from "../src/tweakables/control.js";
import {
	BALLOT_DEFAULT,
	BALLOT_MAX,
	BALLOT_MIN,
} from "../src/tweakables/match.js";

/** A map from `maps/`, as the server read it. */
export interface ServerMap {
	id: string;
	spec: TilemapSpec;
}

/** An option plus the geometry the server builds it from. */
export interface PlayableMatch extends MatchOption {
	/** The authored map, or null for a generated arena. */
	map: TilemapSpec | null;
}

/**
 * Every match a room can play, grouped by mode.
 *
 * Built so that an impossible pairing is absent rather than refused: a map
 * narrower than the team floor has no team entry, and control points has the
 * one arena it is.
 */
export function playableMatches(
	library: readonly ServerMap[],
	/** The map the room was created on, which may not be in the library. */
	roomMap: TilemapSpec | null,
	/** Width of the generated arena in a free-for-all. */
	classicScreens: number,
): PlayableMatch[] {
	const maps = library.map((m) => ({
		id: `map:${m.id}`,
		arena: m.spec.meta?.name ?? m.id,
		screens: mapScreens(m.spec),
		map: m.spec,
	}));
	if (roomMap) {
		const key = mapKey(roomMap);
		if (!library.some((m) => mapKey(m.spec) === key)) {
			maps.push({
				id: "room",
				arena: roomMap.meta?.name ?? "This room's map",
				screens: mapScreens(roomMap),
				map: roomMap,
			});
		}
	}
	const on = (
		mode: MatchMode,
		a: { id: string; arena: string; screens: number; map: TilemapSpec | null },
	): PlayableMatch => ({
		key: `${mode}/${a.id}`,
		mode,
		arena: a.arena,
		screens: a.screens,
		map: a.map,
	});
	const classic = (screens: number) => ({
		id: "classic",
		arena: "Classic",
		screens,
		map: null,
	});
	return [
		on("ffa", classic(classicScreens)),
		...maps.map((m) => on("ffa", m)),
		on("tdm", classic(Math.max(TDM_MIN_SCREENS, classicScreens))),
		...maps
			.filter((m) => m.screens >= TDM_MIN_SCREENS)
			.map((m) => on("tdm", m)),
		on("5cp", {
			id: "line",
			arena: "The line",
			screens: CP_SCREENS,
			map: null,
		}),
	];
}

/** The option a room is playing, given how it was built. */
export function currentMatch(
	options: readonly PlayableMatch[],
	mode: MatchMode,
	map: TilemapSpec | null,
): PlayableMatch | undefined {
	const key = map ? mapKey(map) : null;
	return options.find(
		(o) => o.mode === mode && (o.map ? mapKey(o.map) : null) === key,
	);
}

export class NextMatch {
	private decide: NextMatchDecider = "host";
	private pick: PlayableMatch;
	private ballot: string[];
	private readonly votes = new Map<string, string>();

	constructor(
		private readonly options: readonly PlayableMatch[],
		private current: PlayableMatch,
	) {
		this.pick = current;
		this.ballot = this.openingBallot();
	}

	/** Apply one request. False when it was refused or changed nothing. */
	handle(req: NextMatchRequest, from: string, admin: boolean): boolean {
		if (req.op === "vote") {
			if (this.decide !== "vote" || !this.ballot.includes(req.key))
				return false;
			if (this.votes.get(from) === req.key) return false;
			this.votes.set(from, req.key);
			return true;
		}
		if (!admin) return false;
		if (req.op === "decide") {
			if (this.decide === req.by) return false;
			this.decide = req.by;
			return true;
		}
		const option = this.options.find((o) => o.key === req.key);
		if (!option) return false;
		if (req.op === "pick") {
			if (this.pick === option) return false;
			this.pick = option;
			return true;
		}
		return this.toggleBallot(option.key);
	}

	/** A voter left, and their vote leaves with them. */
	drop(id: string) {
		this.votes.delete(id);
	}

	/**
	 * Decide, and start the next cycle from the result.
	 *
	 * Nobody voting is not a tie between everything on the ballot: it is a room
	 * that did not ask for a change, so it plays the same match again.
	 */
	settle(random: () => number = Math.random): PlayableMatch {
		if (this.decide === "vote") {
			const tally = this.tally();
			const most = Math.max(0, ...Object.values(tally));
			const tied = this.ballot.filter((k) => most > 0 && tally[k] === most);
			const won = tied[Math.floor(random() * tied.length)];
			this.pick = this.options.find((o) => o.key === won) ?? this.current;
		}
		this.votes.clear();
		this.current = this.pick;
		return this.current;
	}

	stateFor(id: string, voters: number): NextMatchState {
		return {
			decide: this.decide,
			current: this.current.key,
			pick: this.pick.key,
			options: this.options.map(({ key, mode, arena, screens }) => ({
				key,
				mode,
				arena,
				screens,
			})),
			ballot: [...this.ballot],
			votes: this.tally(),
			mine: this.votes.get(id) ?? null,
			voters,
		};
	}

	private tally(): Record<string, number> {
		const out: Record<string, number> = {};
		for (const key of this.votes.values()) out[key] = (out[key] ?? 0) + 1;
		return out;
	}

	private toggleBallot(key: string): boolean {
		if (!this.ballot.includes(key)) {
			if (this.ballot.length >= BALLOT_MAX) return false;
			const on = new Set([...this.ballot, key]);
			// Printed in the option list's own order, so a row never jumps
			// because of when the host happened to add it.
			this.ballot = this.options
				.map((o) => o.key)
				.filter((candidate) => on.has(candidate));
			return true;
		}
		if (this.ballot.length <= BALLOT_MIN) return false;
		this.ballot = this.ballot.filter((k) => k !== key);
		for (const [voter, vote] of this.votes) {
			if (vote === key) this.votes.delete(voter);
		}
		return true;
	}

	/** The same match again, one of each other mode, then more arenas. */
	private openingBallot(): string[] {
		const chosen = [this.current];
		for (const o of this.options) {
			if (!chosen.some((c) => c.mode === o.mode)) chosen.push(o);
		}
		for (const o of this.options) {
			if (chosen.length >= BALLOT_DEFAULT) break;
			if (!chosen.includes(o)) chosen.push(o);
		}
		return this.options.filter((o) => chosen.includes(o)).map((o) => o.key);
	}
}
