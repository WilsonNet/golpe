import type { ServerChannel } from "@geckos.io/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HeroId } from "../src/game/simulation/Heroes.js";
import { GameRoom } from "./GameRoom.js";
import {
	BLOSSOM_DURATION_MS,
	createPlayerState,
	type MeleeMove,
	MOVES,
} from "./physics.js";

function seat(room: GameRoom, id: string, hero: HeroId) {
	const noop = () => {};
	const channel = {
		id,
		userData: {},
		join: noop,
		leave: noop,
		on: noop,
		onDisconnect: noop,
		emit: noop,
		raw: { emit: noop, room: { emit: noop }, broadcast: { emit: noop } },
	} as unknown as ServerChannel;
	expect(room.addPlayer(channel, id, hero)).toBe(true);
	const player = room["players"].get(id);
	if (!player) throw new Error(`${id} was not seated`);
	return player;
}

/** One live swing against a Jeffs in mid-storm, judged by the server. */
function swingAtStorm(hero: HeroId, move: MeleeMove) {
	const room = new GameRoom(`deny-${move}`);
	const attacker = seat(room, "attacker", hero);
	const jeffs = seat(room, "jeffs", "jeffs");
	attacker.alive = true;
	jeffs.alive = true;
	attacker.state = createPlayerState(400, 480);
	attacker.state.facing = 1;
	attacker.state.meleeAction = move;
	attacker.state.meleeTimer = MOVES[move].startupMs + 1;
	jeffs.state = createPlayerState(430, 480);
	jeffs.state.facing = -1;
	jeffs.state.blossomTimer = BLOSSOM_DURATION_MS;
	const before = jeffs.hp;
	room["resolveMeleeHits"]();
	return { attacker, jeffs, landed: jeffs.hp < before, room };
}

describe("denying a Death Blossom with the blade", () => {
	beforeEach(() => {
		vi.spyOn(console, "log").mockImplementation(() => {});
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it.each([
		["anands", "shoryuken"],
		["lia", "uppercut"],
		["lia", "slash3"],
	] as const)("%s's %s ends the storm and is credited", (hero, move) => {
		const { attacker, jeffs, landed, room } = swingAtStorm(hero, move);
		expect(landed).toBe(true);
		expect(jeffs.state.blossomTimer).toBe(0);
		expect(attacker.denies).toBe(1);
		expect(room["denies"]).toHaveLength(1);
	});

	it("an ordinary cut lands, and denies nothing", () => {
		const { attacker, jeffs, landed } = swingAtStorm("lia", "slash");
		expect(landed).toBe(true);
		expect(jeffs.state.blossomTimer).toBe(BLOSSOM_DURATION_MS);
		expect(attacker.denies).toBe(0);
	});
});
