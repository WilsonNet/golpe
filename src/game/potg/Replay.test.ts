/**
 * The projector's interpolation.
 *
 * A replay is drawn at whatever the display runs at over footage recorded at
 * the server's tick, so everything that moves has to be placed *between* the
 * two bracketing frames rather than snapped to the earlier one. Snapping was
 * the first version's bug for bullets and grenades: fighters glided while
 * projectiles stepped forward 40px at a time, which is precisely the "does not
 * look like the match" a replay is not allowed to have.
 *
 * The director owns the footage cursor and the camera edit, so these tests
 * drive the real `PotgReplay` and simply step it like the game loop does.
 */

import { describe, expect, it } from "vitest";
import { packState } from "../online/wire";
import { HERO_IDS } from "../simulation/Heroes";
import { createPlayerState } from "../simulation/Physics";
import { decodeClip, encodeClip } from "./codec";
import { PotgReplay, type ReplaySample } from "./Replay";
import {
	POTG_CLIP_VERSION,
	type PotgClip,
	type PotgEvents,
	type PotgFrame,
	type PotgWorld,
} from "./types";

const STEP_MS = 1000 / 60;

function player(
	x: number,
	y: number,
	over: Partial<PotgFrame["p"][number]> = {},
): PotgFrame["p"][number] {
	return {
		c: 0,
		s: packState(createPlayerState(x, y)),
		hp: 100,
		a: 1,
		k: 0,
		m: 0,
		u: 0,
		...over,
	};
}

type Placed = [id: number, x: number, y: number];

function frame(
	t: number,
	body: PotgFrame["p"][number],
	bullets: Placed[] = [],
	grenades: Placed[] = [],
	over: { w?: Partial<PotgWorld>; e?: PotgEvents } = {},
): PotgFrame {
	const flying = ([id, x, y]: Placed) => ({
		id,
		ownerId: "a",
		ownerTeam: null,
		x,
		y,
		vx: 0,
		vy: 0,
	});
	return {
		t,
		p: [body],
		w: {
			bullets: bullets.map(flying),
			grenades: grenades.map(flying),
			singularity: null,
			blossom: null,
			axes: [],
			rupture: null,
			traps: [],
			trapCanisters: [],
			heGrenades: [],
			smokeGrenades: [],
			smokeClouds: [],
			ammoPacks: [],
			cinematic: null,
			control: null,
			...over.w,
		},
		...(over.e ? { e: over.e } : {}),
	};
}

function clip(frames: PotgFrame[]): PotgClip {
	const member = { id: "a", name: "A", team: null, bot: false };
	return {
		version: POTG_CLIP_VERSION,
		roomId: "r",
		hz: 60,
		durationMs: frames[frames.length - 1]?.t ?? 0,
		actionAtMs: 0,
		protagonist: member,
		beats: [],
		score: 100,
		kills: 1,
		stats: { kills: 1, damage: 0, denies: 0, absorbed: 0 },
		cast: [member],
		frames,
		screens: 1,
	};
}

/** Step the projector until the footage cursor passes `untilMs`. */
function run(replay: PotgReplay, untilMs: number): ReplaySample[] {
	const samples: ReplaySample[] = [];
	for (let i = 0; i < 2000; i++) {
		const sample = replay.step(STEP_MS);
		if (!sample) break;
		samples.push(sample);
		if (sample.shot.clipMs >= untilMs) break;
	}
	return samples;
}

describe("PotgReplay", () => {
	it("interpolates a fighter between the bracketing frames", () => {
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300), []),
				frame(50, player(140, 300), []),
				frame(100, player(180, 300), []),
			]),
		);
		const xs = run(replay, 100).map((s) => s.fighters[0]?.state.x ?? 0);
		// At least one frame was drawn strictly between two recordings, and the
		// drawn path never steps backwards.
		expect(xs.some((x) => x > 101 && x < 139)).toBe(true);
		for (let i = 1; i < xs.length; i++) {
			expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1] ?? 0);
		}
	});

	it("interpolates a bullet between the frames that carry its id", () => {
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300), [[7, 100, 200]]),
				frame(50, player(100, 300), [[7, 140, 200]]),
				frame(100, player(100, 300), [[7, 180, 200]]),
			]),
		);
		const xs = run(replay, 100).map((s) => s.world.bullets[0]?.x ?? 0);
		expect(xs.some((x) => x > 101 && x < 139)).toBe(true);
		for (let i = 1; i < xs.length; i++) {
			expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1] ?? 0);
		}
	});

	it("never chases a bullet that only the later frame has", () => {
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300), [[7, 100, 200]]),
				frame(50, player(100, 300), [[8, 400, 200]]),
			]),
		);
		// Bullet 7 is gone and bullet 8 is somebody else's: while the earlier
		// frame is still the bracket's left edge, the drawn position must stay
		// where it was recorded, not glide toward an unrelated bullet 300px away.
		const xs = run(replay, 40).map((s) => s.world.bullets[0]?.x ?? 0);
		expect(Math.max(...xs)).toBe(100);
	});

	it("never slides a grenade into the place of one that exploded", () => {
		const replay = new PotgReplay(
			clip([
				// Two grenades in the air; the first explodes between the frames.
				frame(
					0,
					player(100, 300),
					[],
					[
						[1, 100, 100],
						[2, 500, 100],
					],
				),
				frame(50, player(100, 300), [], [[2, 510, 100]]),
			]),
		);
		const mid = run(replay, 60).find((s) => s.shot.clipMs > 5);
		expect(mid?.world.grenades[0]?.x ?? 0).toBeLessThan(130);
	});

	it("does not slide a fighter across the arena when they respawn", () => {
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300)),
				frame(16, player(700, 300)),
				frame(100, player(700, 300)),
			]),
		);
		const xs = run(replay, 100).map((s) => s.fighters[0]?.state.x ?? 0);
		expect(new Set(xs)).toEqual(new Set([100, 700]));
	});

	it("draws each moment as the hero that was played in it", () => {
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300, { k: 1, m: 0.5 })),
				frame(50, player(100, 300, { k: 3, m: -1 })),
				frame(100, player(100, 300, { k: 3 })),
			]),
		);
		const seen = run(replay, 90).map((s) => s.fighters[0]);
		expect(seen[0]).toMatchObject({ hero: HERO_IDS[1], aim: 0.5 });
		expect(seen.at(-1)).toMatchObject({ hero: HERO_IDS[3], aim: -1 });
	});

	it("hands every recorded effect out exactly once", () => {
		const boom = (x: number) => ({ explosions: [{ x, y: 0, radius: 9 }] });
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300)),
				// Closer together than one drawn frame at full speed.
				frame(5, player(100, 300), [], [], { e: boom(1) }),
				frame(6, player(100, 300), [], [], { e: boom(2) }),
				frame(100, player(100, 300), [], [], { e: boom(3) }),
			]),
		);
		const xs = run(replay, Number.POSITIVE_INFINITY).flatMap((s) =>
			s.events.flatMap((e) => (e.explosions ?? []).map((b) => b.x)),
		);
		expect(xs).toEqual([1, 2, 3]);
	});

	it("hands the footage's frags out once, for the kill feed", () => {
		const kill = {
			killerId: "a",
			victimId: "b",
			cause: "slash" as const,
		};
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300)),
				frame(50, player(100, 300), [], [], { e: { kills: [kill] } }),
				frame(100, player(100, 300)),
			]),
		);
		const kills = run(replay, Number.POSITIVE_INFINITY).flatMap((s) =>
			s.events.flatMap((e) => e.kills ?? []),
		);
		expect(kills).toEqual([kill]);
	});

	it("plays an ultimate's freeze in real time, under one card", () => {
		const frozen = {
			w: { cinematic: { casterId: "a", remainingMs: 1000, totalMs: 1100 } },
		};
		const replay = new PotgReplay(
			clip([
				frame(0, player(100, 300)),
				frame(100, player(100, 300), [], [], frozen),
				frame(1100, player(100, 300), [], [], frozen),
				frame(1200, player(100, 300)),
				frame(1300, player(100, 300)),
			]),
		);
		const samples = run(replay, 1300);
		expect(samples.filter((s) => s.cast !== null)).toHaveLength(1);
		const held = samples.filter((s) => s.world.cinematic !== null);
		expect(Math.min(...held.slice(1).map((s) => s.shot.rate))).toBe(1);
	});
});

describe("the clip on the wire", () => {
	it("decodes to the frames that were encoded", () => {
		const smoke = {
			id: 4,
			ownerId: "a",
			ownerTeam: null,
			x: 50,
			y: 60,
			remainingMs: 900,
		};
		const original = clip([
			frame(0, player(100, 300), [[1, 10, 20]]),
			frame(16.7, player(104.5, 300, { k: 2, u: 1 }), [], [], {
				w: { smokeClouds: [smoke] },
				e: { denies: [{ denierId: "a", x: 1, y: 2 }] },
			}),
			frame(33.3, player(104.5, 300, { k: 2, hp: 40 }), [], [], {
				w: { smokeClouds: [smoke] },
			}),
		]);
		const packed = encodeClip(original);
		// Unchanged is not sent: the point of the encoding.
		expect(packed.frames[2]?.w).toBeUndefined();
		expect(packed.frames[2]?.p[0]?.length).toBeLessThan(8);
		expect(decodeClip(JSON.parse(JSON.stringify(packed)))).toEqual(original);
	});
});
