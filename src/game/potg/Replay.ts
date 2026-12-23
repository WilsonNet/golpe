/**
 * Playing a Play of the Game clip back.
 *
 * This is a **projector**, not a simulation. It never calls `tickPlayer`, never
 * predicts and never reconciles: every fighter's position comes straight out of
 * the recorded frame, because the whole point of a replay is that it shows what
 * actually happened rather than a re-derivation of it. Re-simulating from
 * recorded inputs was the obvious alternative and is the wrong one — it would
 * need the exact server tick alignment, and the first floating-point difference
 * would have the replay diverge from the match it is a replay of.
 *
 * What it *does* reuse is the encoding. A frame's fighter is a `PackedState`,
 * the same one the snapshot carries, so unpacking gives a real `PlayerPosition`
 * and the ordinary animation, sprite-sync, nameplate, shadow and sword-effect
 * systems draw the replay with no second code path. That reuse is why a replay
 * shows guard sparks and swing trails at all.
 *
 * There is a frame for every server tick, and the screen is not in step with
 * them, so positions are interpolated between the two that bracket the footage
 * cursor. Only positions are: every timer, flag and enum is taken from the
 * earlier frame, because half a stun is not a state the game has.
 */

import type {
	SnapshotAxe,
	SnapshotBullet,
	SnapshotCinematic,
} from "../online/types";
import { unpackAxe, unpackState } from "../online/wire";
import { DEFAULT_HERO, HERO_IDS, type HeroId } from "../simulation/Heroes";
import type { PlayerPosition } from "../simulation/Physics";
import { PotgDirector, type PotgShot, type Subject } from "./Director";
import type {
	PotgCastMember,
	PotgClip,
	PotgEvents,
	PotgFrame,
	PotgWorld,
} from "./types";

/**
 * Faster than anything in the game moves, in px per ms of footage.
 *
 * A respawn is a jump across the arena between two ticks. Interpolated, it is a
 * body sliding through every wall on the way — and in slow motion, slowly.
 */
const MAX_SPEED_PX_PER_MS = 4.8;

/** One fighter, as the replay wants it drawn this frame. */
interface ReplayFighter {
	member: PotgCastMember;
	state: PlayerPosition;
	hp: number;
	alive: boolean;
	/** The hero they were playing at this moment of footage. */
	hero: HeroId;
	aim: number;
	/** An armed ultimate was being held: draw the charge aura. */
	charging: boolean;
}

/** Everything to draw for one rendered frame of the replay. */
export interface ReplaySample {
	shot: PotgShot;
	fighters: ReplayFighter[];
	/** The arena's other contents, with everything in flight interpolated. */
	world: Omit<PotgWorld, "axes" | "bullets"> & {
		axes: SnapshotAxe[];
		bullets: SnapshotBullet[];
	};
	/** What the footage passed since the last sample. Play each of these once. */
	events: PotgEvents[];
	/** Set on the one frame an ultimate's card has to go up. */
	cast: SnapshotCinematic | null;
}

function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

/** Place `from` a fraction of the way to `to`, unless it teleported. */
function between<T extends { x: number; y: number }>(
	from: T,
	to: { x: number; y: number } | undefined,
	t: number,
	spanMs: number,
): T {
	if (!to || t <= 0) return from;
	const jumped =
		Math.hypot(to.x - from.x, to.y - from.y) > MAX_SPEED_PX_PER_MS * spanMs;
	if (jumped) return from;
	return { ...from, x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) };
}

export class PotgReplay {
	private readonly director: PotgDirector;
	/**
	 * Where in the frame array the last sample landed.
	 *
	 * Monotonic, because `clipMs` is: the director only ever moves the footage
	 * cursor forward, so a scan from here is O(1) amortised and a binary search
	 * every frame would be solving a problem this does not have.
	 */
	private cursor = 0;
	private finished = false;
	/**
	 * The last frame whose events were handed out. Starts on the first: whatever
	 * went off on it went off behind the title card.
	 */
	private played = 0;
	/** The current freeze's card is already up. */
	private cardUp = false;

	constructor(readonly clip: PotgClip) {
		this.director = new PotgDirector(
			clip,
			(ms) => this.subjectAt(ms),
			(ms) => this.bracket(ms).a.w.cinematic !== null,
		);
	}

	get done(): boolean {
		return this.finished;
	}

	/** End it now. What the skip button and a match reset both do. */
	skip() {
		this.director.skip();
		this.finished = true;
	}

	/**
	 * Advance one rendered frame.
	 *
	 * Returns null once the sequence is over, which is the caller's signal to hand
	 * the camera and the entities back to the live match.
	 */
	step(dtMs: number): ReplaySample | null {
		if (this.finished) return null;
		const shot = this.director.step(dtMs);
		if (shot.phase === "done") {
			this.finished = true;
			return null;
		}

		const { a, b, t, span } = this.bracket(shot.clipMs);
		const fighters: ReplayFighter[] = [];
		for (const p of a.p) {
			const member = this.clip.cast[p.c];
			if (!member) continue;
			// The matching fighter in the next frame, by cast index rather than by
			// array position: a fighter who joins or leaves mid-clip shifts the array,
			// and interpolating one fighter toward another's position is the worst
			// possible artefact — a body sliding across the arena for one frame.
			const next = t > 0 ? b?.p.find((q) => q.c === p.c) : undefined;
			fighters.push({
				member,
				state: between(unpackState(p.s), next && unpackState(next.s), t, span),
				hp: p.hp,
				alive: p.a === 1,
				hero: HERO_IDS[p.k] ?? DEFAULT_HERO,
				aim: p.m,
				charging: p.u === 1,
			});
		}

		// Matched **by id**, never by array position: the server splices a spent
		// projectile out, and every one behind it would glide toward a stranger.
		const flying = <T extends { id: number; x: number; y: number }>(
			from: readonly T[],
			to: readonly { id: number; x: number; y: number }[] | undefined,
		): T[] =>
			from.map((item) =>
				between(
					item,
					to?.find((n) => n.id === item.id),
					t,
					span,
				),
			);

		return {
			shot,
			fighters,
			world: {
				...a.w,
				bullets: flying(a.w.bullets, b?.w.bullets),
				grenades: flying(a.w.grenades, b?.w.grenades),
				heGrenades: flying(a.w.heGrenades, b?.w.heGrenades),
				trapCanisters: flying(a.w.trapCanisters, b?.w.trapCanisters),
				smokeGrenades: flying(a.w.smokeGrenades, b?.w.smokeGrenades),
				axes: flying(a.w.axes.map(unpackAxe), b?.w.axes),
			},
			events: this.takeEvents(),
			cast: this.takeCast(a, shot.phase === "intro"),
		};
	}

	/** Every event between the last sample and this one, however far it moved. */
	private takeEvents(): PotgEvents[] {
		const out: PotgEvents[] = [];
		while (this.played < this.cursor) {
			const events = this.clip.frames[++this.played]?.e;
			if (events) out.push(events);
		}
		return out;
	}

	/** The freeze this frame is inside of, the first time it can be seen. */
	private takeCast(
		frame: PotgFrame,
		hidden: boolean,
	): SnapshotCinematic | null {
		const { cinematic } = frame.w;
		if (!cinematic) this.cardUp = false;
		if (!cinematic || hidden || this.cardUp) return null;
		this.cardUp = true;
		return cinematic;
	}

	/**
	 * Where the protagonist was, for the director's camera.
	 *
	 * Interpolated exactly like the drawn fighter. Read off the earlier frame
	 * alone, the camera chased a target that stood still and jumped while its
	 * subject glided, and the whole shot shivered.
	 */
	private subjectAt(clipMs: number): Subject {
		const { a, b, t, span } = this.bracket(clipMs);
		const index = this.clip.cast.findIndex(
			(c) => c.id === this.clip.protagonist.id,
		);
		const entry = a.p.find((p) => p.c === index);
		if (!entry) return { x: 0, y: 0, vx: 0, facing: 1 };
		const next = b?.p.find((p) => p.c === index);
		const state = between(
			unpackState(entry.s),
			next && unpackState(next.s),
			t,
			span,
		);
		return { x: state.x, y: state.y, vx: state.vx, facing: state.facing };
	}

	/**
	 * The two frames `clipMs` falls between, and how far between them it is.
	 *
	 * `b` is undefined past the end of the footage, which is the outro holding on
	 * the last frame — the one moment in the sequence where a still image is
	 * exactly what is wanted.
	 */
	private bracket(clipMs: number) {
		const frames = this.clip.frames;
		while (
			this.cursor + 1 < frames.length &&
			(frames[this.cursor + 1]?.t ?? 0) <= clipMs
		) {
			this.cursor++;
		}
		const a = frames[this.cursor] ?? frames[0];
		const b = frames[this.cursor + 1];
		if (!a) throw new Error("replay clip has no frames");
		const span = b ? b.t - a.t : 0;
		const t = span > 0 ? Math.min(1, Math.max(0, (clipMs - a.t) / span)) : 0;
		return { a, b, t, span };
	}
}
