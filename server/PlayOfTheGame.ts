/**
 * The server's highlight reel: a ring buffer of footage, and the judgement of
 * which slice of it was the match.
 *
 * Only the server can do this, and for the same reason only the server may
 * decide a hit landed: a play is made of kills, denies and round wipes, and no
 * client knows about all of them — a client only ever sees the ones it was
 * near. A client-side reel would give every player a different Play of the
 * Game, which is the one thing the ceremony cannot survive.
 *
 * **The footage is the snapshot, taken every tick.** Every frame here is built
 * from the same `GameSnapshot` the room broadcasts, so a field added to
 * `PlayerPosition` reaches the reel with nobody remembering to. It is taken at
 * the tick rate rather than the broadcast's 20Hz because the reel has nothing
 * to predict with: a live client simulates the ticks between two snapshots, and
 * a replay that interpolated them drew swings that stood still and jumped.
 *
 * Memory is bounded by construction: `POTG_BUFFER_MS` of frames, trimmed on
 * every capture, plus at most one cut clip. See `scoring.ts` for why the buffer
 * is exactly as long as it is.
 */

import type { GameSnapshot } from "../src/game/online/types.js";
import { unpackIntent } from "../src/game/online/wire.js";
import {
	beats,
	describePlay,
	PlayTracker,
	POTG_BUFFER_MS,
	POTG_LEAD_MS,
	POTG_MAX_CLIP_MS,
	POTG_TAIL_MS,
} from "../src/game/potg/scoring.js";
import {
	type HighlightEvent,
	type HighlightKind,
	POTG_CLIP_VERSION,
	POTG_EVENT_KEYS,
	POTG_WORLD_KEYS,
	type PotgAnnounce,
	type PotgCastMember,
	type PotgClip,
	type PotgEvents,
	type PotgFrame,
	type PotgPlay,
	type PotgWorld,
} from "../src/game/potg/types.js";
import { HERO_IDS, kitFor } from "../src/game/simulation/Heroes.js";
import type { TeamId } from "../src/game/simulation/Teams.js";
import { ultCap } from "../src/game/simulation/Ultimate.js";

/**
 * Shortest clip worth cutting, in frames.
 *
 * Half a second at the broadcast rate. A play scored in the opening moments of
 * a match has almost no lead-in to draw on, and a cinematic that opens on two
 * frames of footage is worse than no cinematic — the announcement still names
 * the player, which is the part that mattered.
 */
const MIN_CLIP_FRAMES = 10;

/** What a play is made of when it is not a frag or a deny: pressure. */
const PRESSURE: ReadonlySet<HighlightKind> = new Set([
	"damageDealt",
	"damageAbsorbed",
]);

/**
 * The instants the edit slows down and punches on, on the clip's clock.
 *
 * **Frags and denies only.** A damage burst scores, but it is a running total
 * crossing a line, not something that happened on screen — and with every burst
 * a beat, the footage lurched in and out of slow motion through the whole play.
 * A play that was nothing but pressure keeps its last burst, so it still has
 * one.
 *
 * One entry per instant: a frag is a `kill` plus a modifier for each thing that
 * was notable about it, all sharing a timestamp. The first keeps the slot,
 * which is the modifier that made the moment unusual.
 */
function beatsOf(events: readonly HighlightEvent[], base: number) {
	const loud = events.filter((e) => !PRESSURE.has(e.kind));
	const seen = new Set<number>();
	const beats: PotgClip["beats"] = [];
	for (const e of loud.length > 0 ? loud : events.slice(-1)) {
		const t = Math.max(0, Math.round(e.t - base));
		if (seen.has(t)) continue;
		seen.add(t);
		beats.push({ t, kind: e.kind, victimName: e.victimName });
	}
	return beats;
}

/** What the recorder needs to know about the room it is filming. */
export interface PotgRoomInfo {
	roomId: string;
	/** Frames per second of footage — the room's tick rate. */
	hz: number;
	/** Arena width in 800px screens, so a replay builds the same world. */
	screens: number;
}

export class PotgRecorder {
	/** Footage, oldest first, trimmed to `POTG_BUFFER_MS`. */
	private frames: PotgFrame[] = [];
	/** Everybody who has appeared, in the order they first did. */
	private cast: PotgCastMember[] = [];
	private castIndex = new Map<string, number>();

	private readonly tracker: PlayTracker;
	private best: PotgPlay | null = null;
	private bestClip: PotgClip | null = null;

	/**
	 * The best play, when its clip was cut before its tail had been filmed.
	 *
	 * The frag that ends a match ends it on that tick, so cutting there froze the
	 * reel on the blow with its own sparks still unborn. The arena keeps running
	 * under the victory card; the camera does too, for `POTG_TAIL_MS`.
	 */
	private awaitingTail: PotgPlay | null = null;
	/** The match is over: nothing after this scores. */
	private finished = false;
	/** One-shot events already filmed — a snapshot repeats them until it is sent. */
	private filmed = new WeakSet<object>();

	constructor(
		private readonly info: () => PotgRoomInfo,
		teamOf: (id: string) => TeamId | null,
	) {
		// Cut the moment a run closes rather than at the end of the match: the
		// footage of a play that happened four minutes ago is long gone from the
		// ring buffer by then, and keeping the whole match in memory to avoid this
		// would be a hundred megabytes per room to save one function call.
		this.tracker = new PlayTracker((play) => this.consider(play), teamOf);
	}

	/** The clip this match settled on, or null while it is still being played. */
	get clip(): PotgClip | null {
		return this.finished ? this.bestClip : null;
	}

	/**
	 * Record a scoring moment.
	 *
	 * A frag is one `kill` plus a modifier event per thing that was notable about
	 * it, all at the same `t` — see `HIGHLIGHT_WEIGHTS`. The caller decides what
	 * was notable, because only the caller can see the state that made it so. A
	 * `damageDealt`/`damageAbsorbed` event carries its burst size in `amount`,
	 * which is what the card's stat line is built from.
	 */
	note(
		t: number,
		kind: HighlightKind,
		actor: { id: string; name: string },
		victim: { id: string; name: string } = { id: "", name: "" },
		amount?: number,
		ult?: HighlightEvent["ult"],
	) {
		if (this.finished) return;
		const event: HighlightEvent = {
			t,
			kind,
			actorId: actor.id,
			actorName: actor.name,
			victimId: victim.id,
			victimName: victim.name,
			...(amount !== undefined ? { amount } : {}),
			...(ult !== undefined ? { ult } : {}),
		};
		this.tracker.note(event);
	}

	/** Close runs whose window has expired. Called on the room's fixed tick. */
	tick(now: number) {
		this.tracker.tick(now);
	}

	/**
	 * Keep one frame of footage. Called once per simulated tick, with the
	 * snapshot of that tick.
	 */
	capture(
		t: number,
		snap: GameSnapshot,
		member: (id: string) => PotgCastMember,
	) {
		// The reel is cut and its tail is filmed: the rest of the podium's
		// half-minute is footage nobody will ever ask for.
		if (this.finished && !this.awaitingTail) return;

		const world = { control: snap.match.teams?.control ?? null } as PotgWorld;
		for (const key of POTG_WORLD_KEYS)
			Object.assign(world, { [key]: snap[key] });
		const events = this.freshEvents(snap);
		this.frames.push({
			t,
			p: snap.players.map((p) => ({
				c: this.castOf(member(p.id)),
				s: p.state,
				hp: Math.round(p.hp),
				a: (p.alive ? 1 : 0) as 0 | 1,
				k: HERO_IDS.indexOf(p.hero),
				m: p.aim ?? 0,
				u: (p.alive &&
				p.input !== null &&
				unpackIntent(p.input).ultimate &&
				p.ult >= ultCap(kitFor(p.hero).ultimate)
					? 1
					: 0) as 0 | 1,
			})),
			w: world,
			...(events ? { e: events } : {}),
		});

		const play = this.awaitingTail;
		if (play && t >= play.endMs + POTG_TAIL_MS) {
			this.bestClip = this.cut(play) ?? this.bestClip;
			this.awaitingTail = null;
		}

		// Trimmed from the front on every capture rather than on a timer: the
		// buffer's length is the invariant, and a timer is one more thing that can
		// be forgotten in a code path that returns early.
		const oldest = t - POTG_BUFFER_MS;
		let drop = 0;
		while (drop < this.frames.length && (this.frames[drop]?.t ?? 0) < oldest) {
			drop++;
		}
		if (drop > 0) this.frames.splice(0, drop);
	}

	/** The snapshot's one-shot events that no earlier frame already holds. */
	private freshEvents(snap: GameSnapshot): PotgEvents | null {
		let fresh: Record<string, object[]> | null = null;
		for (const key of POTG_EVENT_KEYS) {
			const events = (snap[key] as object[]).filter((e) => !this.filmed.has(e));
			if (events.length === 0) continue;
			for (const e of events) this.filmed.add(e);
			fresh ??= {};
			fresh[key] = events;
		}
		return fresh as PotgEvents | null;
	}

	/**
	 * The match is over. Close everything, publish the winner, and say what to
	 * announce.
	 *
	 * Returns null when nothing happened worth showing — an empty room, or a
	 * match that ran out of clock with nobody having scored. A ceremony for a
	 * fight that never took place is worse than no ceremony.
	 */
	finish(): PotgAnnounce | null {
		this.tracker.flush();
		this.finished = true;
		const play = this.best;
		if (!play) return null;

		const { headline, subtitle } = describePlay(play);
		return {
			roomId: this.info().roomId,
			protagonistId: play.actorId,
			protagonistName: play.actorName,
			team: play.team,
			headline,
			subtitle,
			score: play.score,
			kills: play.kills,
			stats: { ...play.stats },
			hasClip: this.bestClip !== null,
		};
	}

	/** A new match in the same room: forget everything, including the reel. */
	reset() {
		// Flushed **first**, because closing a run re-enters `consider` — doing it
		// after the clear would repopulate exactly what was just cleared.
		this.tracker.flush();
		this.frames.length = 0;
		this.cast.length = 0;
		this.castIndex.clear();
		this.best = null;
		this.bestClip = null;
		this.awaitingTail = null;
		this.finished = false;
	}

	/**
	 * A run closed. If it is the best so far, cut its footage out of the buffer
	 * **now**, while the footage still exists.
	 */
	private consider(play: PotgPlay) {
		if (!beats(play, this.best)) return;
		const clip = this.cut(play);
		if (!clip) return;
		this.best = play;
		this.bestClip = clip;
		const filmedTo = this.frames[this.frames.length - 1]?.t ?? 0;
		this.awaitingTail = filmedTo < play.endMs + POTG_TAIL_MS ? play : null;
	}

	private cut(play: PotgPlay): PotgClip | null {
		const from = play.startMs - POTG_LEAD_MS;
		const to = Math.min(play.endMs + POTG_TAIL_MS, from + POTG_MAX_CLIP_MS);
		const window = this.frames.filter((f) => f.t >= from && f.t <= to);
		if (window.length < MIN_CLIP_FRAMES) return null;

		// Rebased onto the clip's own clock, and copied while doing it: the ring
		// buffer keeps growing under this, and a clip that aliased it would have its
		// timestamps rewritten by the next match.
		const base = window[0]?.t ?? 0;
		const frames = window.map((f) => ({ ...f, t: f.t - base }));
		const info = this.info();
		const protagonist = this.cast[this.castIndex.get(play.actorId) ?? -1] ?? {
			id: play.actorId,
			name: play.actorName,
			team: play.team,
			bot: false,
		};

		return {
			version: POTG_CLIP_VERSION,
			roomId: info.roomId,
			hz: info.hz,
			durationMs: Math.round(frames[frames.length - 1]?.t ?? 0),
			actionAtMs: Math.max(0, Math.round(play.startMs - base)),
			protagonist,
			beats: beatsOf(play.events, base),
			score: play.score,
			kills: play.kills,
			stats: { ...play.stats },
			// A snapshot of the cast as it stands, so a fighter who leaves before the
			// match ends is still named in the replay they are in.
			cast: this.cast.map((c) => ({ ...c })),
			frames,
			screens: info.screens,
		};
	}

	/** This fighter's index in the cast, adding them if this is the first sight. */
	private castOf(member: PotgCastMember): number {
		const known = this.castIndex.get(member.id);
		if (known !== undefined) {
			// Refreshed rather than frozen at first sight: a human's name arrives in
			// the roster message, which can land after the first snapshot they are in.
			const entry = this.cast[known];
			if (entry) {
				entry.name = member.name;
				entry.team = member.team;
				entry.bot = member.bot;
			}
			return known;
		}
		const index = this.cast.length;
		this.cast.push({ ...member });
		this.castIndex.set(member.id, index);
		return index;
	}
}
