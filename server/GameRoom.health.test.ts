import type { ServerChannel } from "@geckos.io/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	HERO_IDS,
	HEROES,
	type HeroId,
} from "../src/game/simulation/Heroes.js";
import { GameRoom } from "./GameRoom.js";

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

describe("a hero's own health", () => {
	beforeEach(() => {
		vi.spyOn(console, "log").mockImplementation(() => {});
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("Ibiriki has a fifth more than anybody else", () => {
		expect(HEROES.ibiriki.maxHp).toBe(HEROES.lia.maxHp * 1.2);
	});

	it.each(HERO_IDS)("%s joins whole", (hero) => {
		const player = seat(new GameRoom(`hp-${hero}`), "p", hero);
		expect(player.hp).toBe(HEROES[hero].maxHp);
	});

	it("a new life brings the new hero's health, at a respawn or a round", () => {
		const room = new GameRoom("hp-swap");
		const player = seat(room, "p", "lia");
		player.hp = 5;
		player.pendingHero = "ibiriki";
		room["respawn"](player);
		expect(player.hp).toBe(HEROES.ibiriki.maxHp);

		player.hp = 5;
		player.pendingHero = "lia";
		room["resetPlayers"](false);
		expect(player.hp).toBe(HEROES.lia.maxHp);

		player.hp = 5;
		room["resetPlayers"](false);
		expect(player.hp).toBe(HEROES.lia.maxHp);
	});

	it("bloodlust smells the share of health, not the points", () => {
		const room = new GameRoom("hp-prey");
		const hunter = seat(room, "hunter", "ibiriki");
		const prey = seat(room, "prey", "ibiriki");
		prey.state = { ...prey.state, x: hunter.state.x + 40, y: hunter.state.y };
		prey.hp = HEROES.ibiriki.maxHp * 0.3;
		room["updateBloodlust"]();
		expect(hunter.state.bloodlust).toBe(1);
	});
});
