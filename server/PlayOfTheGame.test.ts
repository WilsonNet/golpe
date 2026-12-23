import { describe, expect, it } from "vitest";
import type { GameSnapshot } from "../src/game/online/types.js";
import { packState } from "../src/game/online/wire.js";
import { POTG_TAIL_MS } from "../src/game/potg/scoring.js";
import type { HeroId } from "../src/game/simulation/Heroes.js";
import { createPlayerState } from "../src/game/simulation/Physics.js";
import { PotgRecorder } from "./PlayOfTheGame.js";

const TICK = 1000 / 60;
const actor = { id: "a", name: "A" };

/** The parts of a snapshot the recorder reads. */
function snapshot(hero: HeroId, melee: object[] = []): GameSnapshot {
	return {
		players: [
			{
				id: "a",
				hp: 100,
				alive: true,
				hero,
				ult: 0,
				aim: 0.25,
				input: null,
				state: packState(createPlayerState(100, 300)),
			},
		],
		match: { teams: null },
		cinematic: null,
		axes: [],
		denies: [],
		explosions: [],
		rooted: [],
		blockedBullets: [],
		axeHits: [],
		ammoPickups: [],
		kills: [],
		melee,
	} as unknown as GameSnapshot;
}

function recorder() {
	const potg = new PotgRecorder(
		() => ({ roomId: "r", hz: 60, screens: 1 }),
		() => null,
	);
	let t = 0;
	return {
		potg,
		now: () => t,
		film(ms: number, snap: GameSnapshot) {
			for (const end = t + ms; t < end; ) {
				t += TICK;
				potg.tick(t);
				potg.capture(t, snap, (id) => ({
					id,
					name: "A",
					team: null,
					bot: false,
				}));
			}
		},
	};
}

describe("PotgRecorder", () => {
	it("records the hero of the moment, not the hero of the end", () => {
		const r = recorder();
		r.film(3000, snapshot("jeffs"));
		r.potg.note(r.now(), "kill", actor);
		r.film(1000, snapshot("jeffs"));
		r.film(3000, snapshot("lia"));
		r.potg.finish();
		const heroes = r.potg.clip?.frames.map((f) => f.p[0]?.k) ?? [];
		expect(new Set(heroes.slice(0, 200))).toEqual(new Set([2]));
		expect(heroes.at(-1)).toBe(0);
	});

	it("films the tail of the blow that ends the match", () => {
		const r = recorder();
		r.film(3000, snapshot("lia"));
		r.potg.note(r.now(), "kill", actor);
		expect(r.potg.finish()?.hasClip).toBe(true);
		const short = r.potg.clip?.durationMs ?? 0;
		r.film(5000, snapshot("lia"));
		const full = r.potg.clip?.durationMs ?? 0;
		expect(full - short).toBeGreaterThan(POTG_TAIL_MS - 2 * TICK);
		expect(full - short).toBeLessThan(POTG_TAIL_MS + 2 * TICK);
	});

	it("films an event once, however many ticks its snapshot repeats it", () => {
		const r = recorder();
		r.film(1000, snapshot("lia"));
		r.film(50, snapshot("lia", [{ attackerId: "a" }]));
		r.potg.note(r.now(), "kill", actor);
		r.film(3000, snapshot("lia"));
		r.potg.finish();
		const hits = r.potg.clip?.frames.flatMap((f) => f.e?.melee ?? []);
		expect(hits).toHaveLength(1);
	});

	it("beats on frags, never on the damage that led to them", () => {
		const r = recorder();
		r.film(2000, snapshot("lia"));
		r.potg.note(r.now(), "damageDealt", actor, undefined, 100);
		r.film(500, snapshot("lia"));
		r.potg.note(r.now(), "kill", actor);
		r.film(3000, snapshot("lia"));
		r.potg.finish();
		expect(r.potg.clip?.beats.map((b) => b.kind)).toEqual(["kill"]);
	});
});
