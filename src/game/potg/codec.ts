/**
 * A clip as it travels: every frame as its difference from the one before.
 *
 * The footage is one frame per server tick, because a replay built from the
 * 20Hz broadcast could only guess at the ticks between: a swing's timer stood
 * still for three drawn frames and jumped on the fourth. Written out in full,
 * fourteen seconds of sixteen fighters at 60Hz is tens of megabytes — but from
 * one tick to the next almost nothing about a fighter changes, so only the
 * numbers that did are sent. The two directions live in one file and a test
 * round-trips them, for the reason `wire.ts` gives.
 */

import {
	POTG_WORLD_KEYS,
	type PotgClip,
	type PotgEvents,
	type PotgFrame,
	type PotgFramePlayer,
	type PotgWorld,
} from "./types.js";

/** Slots before the packed state in a fighter's row: hp, alive, hero, aim, aura. */
const HEAD = 5;

/** Below this a number is a fraction or an angle, and keeps two decimals. */
const FINE_BELOW = 10;
const FINE = 100;
/** A tenth of a pixel, a tenth of a millisecond: past what a replay can show. */
const COARSE = 10;

interface PackedFrame {
	t: number;
	/** Per fighter present: `[cast, slot, value, slot, value, ...]`. */
	p: number[][];
	/** Only the world objects that changed. */
	w?: Partial<PotgWorld>;
	e?: PotgEvents;
}

export type PackedClip = Omit<PotgClip, "frames"> & { frames: PackedFrame[] };

function round(n: number): number {
	const steps = Math.abs(n) < FINE_BELOW ? FINE : COARSE;
	return Math.round(n * steps) / steps || 0;
}

/** `JSON.stringify` replacer: nothing in a clip needs sixteen decimals. */
function rounded(_key: string, value: unknown): unknown {
	return typeof value === "number" ? round(value) : value;
}

const KEYS = [...POTG_WORLD_KEYS, "control"] as const;

const EMPTY_WORLD: PotgWorld = {
	bullets: [],
	grenades: [],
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
};

export function encodeClip(clip: PotgClip): PackedClip {
	const rows = new Map<number, number[]>();
	const world = new Map<string, string>(
		KEYS.map((k) => [k, JSON.stringify(EMPTY_WORLD[k])]),
	);

	const frames = clip.frames.map((f): PackedFrame => {
		const p = f.p.map((player) => {
			const prev = rows.get(player.c) ?? [];
			const next = [
				player.hp,
				player.a,
				player.k,
				player.m,
				player.u,
				...player.s,
			].map(round);
			const diff = [player.c];
			next.forEach((value, slot) => {
				if (prev[slot] !== value) diff.push(slot, value);
			});
			rows.set(player.c, next);
			return diff;
		});

		const changed: Record<string, unknown> = {};
		for (const key of KEYS) {
			const text = JSON.stringify(f.w[key], rounded);
			if (world.get(key) === text) continue;
			world.set(key, text);
			changed[key] = JSON.parse(text);
		}
		return {
			t: Math.round(f.t * COARSE) / COARSE,
			p,
			...(Object.keys(changed).length > 0
				? { w: changed as Partial<PotgWorld> }
				: {}),
			...(f.e ? { e: JSON.parse(JSON.stringify(f.e, rounded)) } : {}),
		};
	});
	return { ...clip, frames };
}

export function decodeClip(clip: PackedClip): PotgClip {
	const rows = new Map<number, number[]>();
	let world = EMPTY_WORLD;

	const frames = clip.frames.map((f): PotgFrame => {
		const p = f.p.map((diff): PotgFramePlayer => {
			const c = diff[0] ?? 0;
			const row = [...(rows.get(c) ?? [])];
			for (let i = 1; i + 1 < diff.length; i += 2) {
				row[diff[i] ?? 0] = diff[i + 1] ?? 0;
			}
			rows.set(c, row);
			const [hp = 0, a = 0, k = 0, m = 0, u = 0] = row;
			return {
				c,
				s: row.slice(HEAD),
				hp,
				a: a === 1 ? 1 : 0,
				k,
				m,
				u: u === 1 ? 1 : 0,
			};
		});
		if (f.w) world = { ...world, ...f.w };
		return { t: f.t, p, w: world, ...(f.e ? { e: f.e } : {}) };
	});
	return { ...clip, frames };
}
