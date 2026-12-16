import type { ServerChannel } from "@geckos.io/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PLAYERS } from "../src/tweakables/match.js";
import { unpackState } from "../src/game/online/wire.js";
import { GameRoom } from "./GameRoom.js";

type FakeChannel = ServerChannel & { disconnect: () => void };

function fakeChannel(id: string): FakeChannel {
	const noop = () => {};
	let onDisconnect = noop;
	return {
		id,
		userData: {},
		join: noop,
		leave: noop,
		on: noop,
		onDisconnect(callback: () => void) {
			onDisconnect = callback;
		},
		disconnect() {
			onDisconnect();
		},
		emit: noop,
		raw: { emit: noop, room: { emit: noop }, broadcast: { emit: noop } },
	} as unknown as FakeChannel;
}

function positions(room: GameRoom): { x: number; y: number }[] {
	return room.snapshot.players.map((p) => {
		const state = unpackState(p.state);
		return { x: state.x, y: state.y };
	});
}

function expectDistinctNonOverlapping(points: { x: number; y: number }[]) {
	expect(new Set(points.map((p) => `${p.x},${p.y}`)).size).toBe(points.length);
	for (let i = 0; i < points.length; i++) {
		for (let j = i + 1; j < points.length; j++) {
			const a = points[i] as { x: number; y: number };
			const b = points[j] as { x: number; y: number };
			expect(Math.abs(a.x - b.x) < 32 && Math.abs(a.y - b.y) < 48).toBe(
				false,
			);
		}
	}
}

describe("GameRoom capacity", () => {
	beforeEach(() => {
		vi.spyOn(console, "log").mockImplementation(() => {});
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("fills a room to 32 with one human and bots, and refuses a 33rd bot", () => {
		const room = new GameRoom("capacity-bots", { fillTarget: 99 });
		expect(room.fillTarget).toBe(MAX_PLAYERS);
		room.addPlayer(fakeChannel("human-1"), "Human", "lia");
		room.rebalanceBots(MAX_PLAYERS);
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expect(room.humanCount).toBe(1);
		expect(room.botCount).toBe(MAX_PLAYERS - 1);
		expect(room.isFull).toBe(true);
		expect(room.snapshot.players).toHaveLength(MAX_PLAYERS);
		expect(room.addBot()).toBe(false);
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expectDistinctNonOverlapping(positions(room));
		// Bots are ballast: a full room with one human still has a free human seat.
		expect(room.isOpen).toBe(true);
	});

	it("seats 32 humans and rejects the 33rd with a full room", () => {
		const room = new GameRoom("capacity-humans");
		for (let i = 0; i < MAX_PLAYERS; i++) {
			expect(room.addPlayer(fakeChannel(`human-${i}`), `Human${i}`)).toBe(
				true,
			);
		}
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expect(room.humanCount).toBe(MAX_PLAYERS);
		expect(room.isFull).toBe(true);
		expect(room.addPlayer(fakeChannel("human-33"), "TooMany")).toBe(false);
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expectDistinctNonOverlapping(positions(room));
	});

	it("clamps fillTarget and bot rebalancing at the shared cap", () => {
		const room = new GameRoom("capacity-clamp", { fillTarget: MAX_PLAYERS + 40 });
		room.addPlayer(fakeChannel("human-1"), "Human");
		expect(room.rebalanceBots(MAX_PLAYERS + 40)).toBe(MAX_PLAYERS - 1);
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expect(room.fillTarget).toBe(MAX_PLAYERS);
	});

	it("refills the bot seat when a human leaves a fill room", () => {
		const room = new GameRoom("capacity-refill", { fillTarget: MAX_PLAYERS });
		const first = fakeChannel("human-1");
		const second = fakeChannel("human-2");
		room.addPlayer(first, "One");
		room.addPlayer(second, "Two");
		room.rebalanceBots(MAX_PLAYERS);
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expect(room.humanCount).toBe(2);
		first.disconnect();
		expect(room.humanCount).toBe(1);
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expect(room.botCount).toBe(MAX_PLAYERS - 1);
	});

	it("splits a full 32-fighter team room 16/16 with distinct side spawns", () => {
		const room = new GameRoom("capacity-tdm", {
			mode: "tdm",
			screens: 3,
		});
		for (let i = 0; i < MAX_PLAYERS; i++) expect(room.addBot()).toBe(true);
		expect(room.playerCount).toBe(MAX_PLAYERS);
		expect(room.snapshot.match.teams?.seated).toEqual([16, 16]);
		const all = positions(room);
		expectDistinctNonOverlapping(all);
		const team0 = room.snapshot.players
			.filter((p) => p.team === 0)
			.map((p) => unpackState(p.state));
		const team1 = room.snapshot.players
			.filter((p) => p.team === 1)
			.map((p) => unpackState(p.state));
		expect(team0).toHaveLength(16);
		expect(team1).toHaveLength(16);
		expect(team0.every((s) => s.x < 800)).toBe(true);
		expect(team1.every((s) => s.x >= 1600)).toBe(true);
	});
});
