import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { MAX_PLAYERS } from "../../tweakables/match.js";
import {
	applyWorld,
	buildWorld,
	MAX_SCREENS,
	narrowGaps,
	PLAYER_HEIGHT,
	PLAYER_WIDTH,
	penetrationDepth,
	type Rect,
	SCREEN_W,
	SPAWN_POINTS,
	spawnCandidates,
	WORLD_BOTTOM,
} from "./Arena.js";
import { sanitizeTilemap, worldFromTilemap } from "./Tilemap.js";

/** The base layout for one screen: ground + eight ledges/pillars. */
const BASE_PLATFORM_COUNT = 1 + 8;
const BASE_SPAWN_COUNT = 39;

/** A screen count the arena is allowed to be built as. */
const screenCount = fc.integer({ min: 1, max: MAX_SCREENS });

/** Does any solid from `a` overlap any solid from `b`? */
function overlapsAny(rect: Rect, solids: readonly Rect[]): boolean {
	return solids.some(
		(s) =>
			rect.x < s.x + s.w &&
			rect.x + rect.w > s.x &&
			rect.y < s.y + s.h &&
			rect.y + rect.h > s.y,
	);
}

describe("buildWorld", () => {
	it("builds the classic single-screen arena by default", () => {
		const w = buildWorld(1);
		expect(w.screens).toBe(1);
		expect(w.right).toBe(SCREEN_W);
		expect(w.bottom).toBe(WORLD_BOTTOM);
		expect(w.platforms).toHaveLength(BASE_PLATFORM_COUNT);
		expect(w.spawnPoints).toHaveLength(BASE_SPAWN_COUNT);
	});

	it("tiles one layout per screen, mirrored on odd screens", () => {
		const w = buildWorld(3);
		expect(w.screens).toBe(3);
		expect(w.right).toBe(3 * SCREEN_W);
		// The ground is one span across the whole width; everything else tiles.
		expect(w.platforms).toHaveLength(1 + 8 * 3);
		expect(w.spawnPoints).toHaveLength(BASE_SPAWN_COUNT * 3);

		// The ground truly spans the whole world.
		expect(w.platforms[0]).toMatchObject({ x: 0, y: 568, w: 3 * SCREEN_W });

		// Every even screen matches screen 0's pattern...
		const base = buildWorld(1);
		for (let screen = 0; screen < 3; screen += 2) {
			for (const plat of base.platforms.slice(1)) {
				expect(w.platforms).toContainEqual({
					x: screen * SCREEN_W + plat.x,
					y: plat.y,
					w: plat.w,
					h: plat.h,
				});
			}
		}

		// ...and every odd screen carries the mirror of that pattern.
		const mirrorX = (x: number, w: number) => SCREEN_W - (x + w);
		for (const plat of base.platforms.slice(1)) {
			expect(w.platforms).toContainEqual({
				x: SCREEN_W + mirrorX(plat.x, plat.w),
				y: plat.y,
				w: plat.w,
				h: plat.h,
			});
		}
	});

	/**
	 * One layout per screen, whatever the width — swept over every legal screen
	 * count rather than the handful a human would think to sample. The ground
	 * spans the whole world, and the platforms and spawn points scale with the
	 * width.
	 */
	test.prop([screenCount])("tiles exactly one layout per screen", (n) => {
		const w = buildWorld(n);
		expect(w.screens).toBe(n);
		expect(w.right).toBe(n * SCREEN_W);
		expect(w.platforms).toHaveLength(1 + 8 * n);
		expect(w.spawnPoints).toHaveLength(BASE_SPAWN_COUNT * n);
		expect(w.platforms[0]).toMatchObject({ x: 0, y: 568, w: n * SCREEN_W });
	});

	it("clamps absurd screen counts", () => {
		expect(buildWorld(0).screens).toBe(1);
		expect(buildWorld(-4).screens).toBe(1);
		expect(buildWorld(99).screens).toBe(MAX_SCREENS);
	});

	/**
	 * Every spawn on a platform, clear of pillars — the geometric invariant
	 * that keeps a respawn from depenetrating on tick one. Swept over every
	 * legal arena width.
	 */
	test.prop([screenCount])(
		"keeps every spawn on a platform, clear of pillars, at any size",
		(n) => {
			const w = buildWorld(n);
			const pillars = w.platforms.filter((p) => p.h > 2 * PLAYER_WIDTH);
			for (const s of w.spawnPoints) {
				// Inside the world, standing on a surface (the box rests on the
				// platform top, so it overlaps nothing — penetration must be zero).
				expect(s.x).toBeGreaterThanOrEqual(0);
				expect(s.x + PLAYER_WIDTH).toBeLessThanOrEqual(w.right);
				expect(penetrationDepth(s.x, s.y, w)).toBe(0);
				// A spawn inside geometry is a teleport on the first tick; a spawn
				// overlapping a pillar is that, in the loudest direction.
				const box = { x: s.x, y: s.y, w: PLAYER_WIDTH, h: 48 };
				expect(overlapsAny(box, pillars)).toBe(false);
			}
		},
	);

	test.prop([screenCount])(
		"leaves no narrow pockets a fighter could be pinned in, at any size",
		(n) => {
			expect(narrowGaps(PLAYER_WIDTH, buildWorld(n))).toEqual([]);
		},
	);

	it("applyWorld rewrites an existing instance in place", () => {
		const w = buildWorld(1);
		const identity = w;
		applyWorld(w, 2);
		expect(w).toBe(identity);
		expect(w.screens).toBe(2);
		expect(w.right).toBe(2 * SCREEN_W);
		expect(w.platforms).toHaveLength(1 + 8 * 2);
		expect(w.spawnPoints).toHaveLength(BASE_SPAWN_COUNT * 2);
	});

	it("offers every spawn a slot is distinct and non-overlapping", () => {
		// The classic one-screen layout must seat a full 32-fighter party.
		expect(SPAWN_POINTS.length).toBeGreaterThanOrEqual(MAX_PLAYERS);
		for (let i = 0; i < SPAWN_POINTS.length; i++) {
			for (let j = i + 1; j < SPAWN_POINTS.length; j++) {
				const a = SPAWN_POINTS[i] as { x: number; y: number };
				const b = SPAWN_POINTS[j] as { x: number; y: number };
				const overlap =
					Math.abs(a.x - b.x) < PLAYER_WIDTH &&
					Math.abs(a.y - b.y) < PLAYER_HEIGHT;
				expect(overlap).toBe(false);
			}
		}
	});
});

describe("spawnCandidates overflow", () => {
	it("tops up an authored map with too few declared spawns", () => {
		// Two screens of floor with one authored spawn: the overflow generator
		// has to find the rest on the floor alone.
		const map = sanitizeTilemap({
			format: "golpe-tilemap",
			version: 1,
			tileSize: 8,
			width: 200,
			height: 75,
			layers: [
				{
					name: "platforms",
					type: "platforms",
					objects: [{ x: 0, y: 568, w: 1600, h: 32 }],
				},
				{
					name: "spawns",
					type: "spawns",
					objects: [{ x: 40, y: 518, facing: 1 }],
				},
			],
		});
		expect(map).not.toBeNull();
		const world = worldFromTilemap(map as NonNullable<typeof map>);
		const candidates = spawnCandidates(world);
		expect(candidates.length).toBeGreaterThanOrEqual(MAX_PLAYERS + 1);
		const unique = new Set(candidates.map((s) => `${s.x},${s.y}`));
		expect(unique.size).toBe(candidates.length);
		for (const s of candidates) {
			expect(penetrationDepth(s.x, s.y, world)).toBe(0);
			expect(s.x).toBeGreaterThanOrEqual(0);
			expect(s.x + PLAYER_WIDTH).toBeLessThanOrEqual(world.right);
			expect(s.y + PLAYER_HEIGHT).toBeLessThanOrEqual(world.bottom);
		}
		for (let i = 0; i < candidates.length; i++) {
			for (let j = i + 1; j < candidates.length; j++) {
				const a = candidates[i] as { x: number; y: number };
				const b = candidates[j] as { x: number; y: number };
				const overlap =
					Math.abs(a.x - b.x) < PLAYER_WIDTH &&
					Math.abs(a.y - b.y) < PLAYER_HEIGHT;
				expect(overlap).toBe(false);
			}
		}
	});
});
