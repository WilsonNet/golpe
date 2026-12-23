import type { ServerChannel } from "@geckos.io/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RosterMsg, RoomConfigMsg } from "../src/game/online/types.js";
import { buildWorld } from "../src/game/simulation/Arena.js";
import { tilemapFromWorld } from "../src/game/simulation/Tilemap.js";
import { GameRoom } from "./GameRoom.js";

interface Emitted {
	event: string;
	data: unknown;
	reliable: boolean;
}

type FakeChannel = ServerChannel & {
	handlers: Map<string, (data?: unknown) => void>;
	emitted: Emitted[];
	trigger: (event: string, data?: unknown) => void;
	lastRoster: () => RosterMsg | null;
	lastConfig: () => RoomConfigMsg | null;
};

function fakeChannel(id: string): FakeChannel {
	const noop = () => {};
	const handlers = new Map<string, (data?: unknown) => void>();
	const emitted: Emitted[] = [];
	let onDisconnect = noop;
	const channel = {
		id,
		userData: {},
		join: noop,
		leave: noop,
		on(event: string, callback: (data?: unknown) => void) {
			handlers.set(event, callback);
		},
		onDisconnect(callback: () => void) {
			onDisconnect = callback;
		},
		disconnect() {
			onDisconnect();
		},
		emit(event: string, data: unknown, options?: { reliable?: boolean }) {
			emitted.push({ event, data, reliable: Boolean(options?.reliable) });
		},
		raw: { emit: noop, room: { emit: noop }, broadcast: { emit: noop } },
		handlers,
		emitted,
		trigger(event: string, data?: unknown) {
			handlers.get(event)?.(data);
		},
		lastRoster() {
			for (let i = emitted.length - 1; i >= 0; i--) {
				const e = emitted[i];
				if (e?.event === "roster") return e.data as RosterMsg;
			}
			return null;
		},
		lastConfig() {
			for (let i = emitted.length - 1; i >= 0; i--) {
				const e = emitted[i];
				if (e?.event === "room-config") return e.data as RoomConfigMsg;
			}
			return null;
		},
	};
	return channel as unknown as FakeChannel;
}

function seat(room: GameRoom, id: string, name: string) {
	const channel = fakeChannel(id);
	expect(room.addPlayer(channel, name, "lia")).toBe(true);
	return channel;
}

describe("GameRoom waiting room", () => {
	beforeEach(() => {
		vi.spyOn(console, "log").mockImplementation(() => {});
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("opens in a frozen waiting phase and stays out of quick match", () => {
		const room = new GameRoom("wait-frozen", {
			waitingRoom: true,
			fillTarget: 3,
		});
		seat(room, "host", "Host");
		room.rebalanceBots(3);
		expect(room.snapshot.match.phase).toBe("waiting");
		expect(room.isOpen).toBe(false);
		expect(room.roomConfig()).toMatchObject({
			waiting: true,
			mode: "ffa",
			bots: 2,
			screens: 1,
		});
		const before = room.snapshot;
		room.tick(1000);
		room.tick(1200);
		const after = room.snapshot;
		expect(after.match.phase).toBe("waiting");
		expect(after.match.elapsedMs).toBe(0);
		expect(after.players.map((p) => p.state)).toEqual(
			before.players.map((p) => p.state),
		);
	});

	it("lets players ready up, rename and switch hero while waiting", () => {
		const room = new GameRoom("wait-identity", { waitingRoom: true });
		const host = seat(room, "host", "Host");
		const guest = seat(room, "guest", "Guest");

		host.trigger("ready", { ready: true });
		expect(
			host.lastRoster()?.players.find((p) => p.id === "host")?.ready,
		).toBe(true);
		expect(
			guest.lastRoster()?.players.find((p) => p.id === "host")?.ready,
		).toBe(true);

		host.trigger("name", { name: "Captain" });
		expect(host.lastRoster()?.players.find((p) => p.id === "host")?.name).toBe(
			"Captain",
		);
		// A name already in the room gets a numeric suffix rather than duplicating.
		guest.trigger("name", { name: "Captain" });
		const names = guest.lastRoster()?.players.map((p) => p.name) ?? [];
		expect(names).toContain("Captain");
		expect(names.some((n) => n.startsWith("Captain") && n !== "Captain")).toBe(
			true,
		);

		guest.trigger("hero", { hero: "anands" });
		const snap = room.snapshot.players.find((p) => p.id === "guest");
		expect(snap?.hero).toBe("anands");
		expect(
			guest.lastRoster()?.players.find((p) => p.id === "guest")?.hero,
		).toBe("anands");
	});

	it("lets only the host edit rules, rebuilding the arena and sides live", () => {
		const room = new GameRoom("wait-config", { waitingRoom: true });
		const host = seat(room, "host", "Host");
		const guest = seat(room, "guest", "Guest");
		room.rebalanceBots(2);

		// A guest's edit is ignored: the rules stay the room's.
		guest.trigger("room-config", { mode: "tdm", scoreLimit: 5 });
		expect(room.snapshot.match.mode).toBe("ffa");
		expect(room.snapshot.match.scoreLimit).toBe(21);

		host.trigger("room-config", {
			mode: "tdm",
			screens: 4,
			scoreLimit: 5,
			timeLimitMs: 120_000,
			freezeTimeMs: 2000,
			bots: 2,
			autoBalance: true,
		});
		const config = host.lastConfig();
		expect(config).toMatchObject({
			waiting: true,
			mode: "tdm",
			screens: 4,
			scoreLimit: 5,
			timeLimitMs: 120_000,
			freezeTimeMs: 2000,
			bots: 2,
			autoBalance: true,
		});
		expect(room.snapshot.match.mode).toBe("tdm");
		expect(room.snapshot.match.scoreLimit).toBe(5);
		expect(room.world.screens).toBe(4);
		expect(room.snapshot.match.teams?.seated).toEqual([2, 2]);
		const roster = host.lastRoster();
		const teams = new Map(roster?.players.map((p) => [p.id, p.team]));
		const humanTeams = [teams.get("host"), teams.get("guest")];
		expect(humanTeams).toContain(0);
		expect(humanTeams).toContain(1);

		// Switching to control points swaps in the five-screen line.
		host.trigger("room-config", { mode: "5cp" });
		expect(room.snapshot.match.mode).toBe("5cp");
		expect(room.world.screens).toBe(5);
		expect(room.map).toBeNull();
		expect(room.snapshot.ammoPacks.length).toBeGreaterThan(0);

		// An authored map is honoured and sets the room's width.
		const map = tilemapFromWorld(buildWorld(2));
		host.trigger("room-config", { mode: "ffa", map });
		expect(room.snapshot.match.mode).toBe("ffa");
		expect(room.map).not.toBeNull();
		expect(room.world.screens).toBe(2);
		expect(room.roomConfig().autoBalance).toBe(false);
		expect(room.snapshot.match.teams).toBeNull();

		// Classic 1-screen again, with a smaller bot count.
		host.trigger("room-config", { map: null, screens: 1, bots: 1 });
		expect(room.map).toBeNull();
		expect(room.world.screens).toBe(1);
		expect(room.botCount).toBe(1);
		expect(room.humanCount).toBe(2);
		expect(room.playerCount).toBe(3);
	});

	it("starts only when the host asks, then the match clock runs", () => {
		const room = new GameRoom("wait-start", { waitingRoom: true });
		const host = seat(room, "host", "Host");
		const guest = seat(room, "guest", "Guest");
		host.trigger("ready", { ready: true });

		guest.trigger("start-match");
		expect(room.snapshot.match.phase).toBe("waiting");

		host.trigger("start-match");
		expect(room.snapshot.match.phase).toBe("live");
		expect(host.lastConfig()?.waiting).toBe(false);
		expect(
			host.lastRoster()?.players.every((p) => p.ready === undefined),
		).toBe(true);
		expect(
			host.emitted.some((e) => e.event === "round-reset" && e.reliable),
		).toBe(true);

		room.tick(2000);
		room.tick(2500);
		expect(room.snapshot.match.elapsedMs).toBeGreaterThan(0);
	});

	it("leaves non-waiting rooms untouched by the waiting-room messages", () => {
		const room = new GameRoom("live-room");
		const host = seat(room, "host", "Host");
		expect(room.snapshot.match.phase).toBe("live");
		host.trigger("room-config", { mode: "tdm" });
		expect(room.snapshot.match.mode).toBe("ffa");
		host.trigger("name", { name: "Renamed" });
		expect(host.lastRoster()?.players[0]?.name).toBe("Host");
		host.trigger("ready", { ready: true });
		expect(host.lastRoster()?.players[0]?.ready).toBeUndefined();
		host.trigger("hero", { hero: "anands" });
		// Mid-match hero changes are queued for the next life, not applied now.
		expect(room.snapshot.players[0]?.hero).toBe("lia");
	});

	it("plays the host's edits, and goes back to them after another mode", () => {
		const room = new GameRoom("wait-next", { waitingRoom: true });
		const host = seat(room, "host", "Host");
		const restart = () =>
			(room as unknown as { restartMatch(): void }).restartMatch();
		host.trigger("room-config", {
			mode: "tdm",
			scoreLimit: 7,
			autoBalance: true,
		});
		host.trigger("start-match");
		const lobbyRules = { mode: "tdm", scoreLimit: 7, autoBalance: true };
		expect(room.roomConfig()).toMatchObject({ ...lobbyRules, waiting: false });

		// Nothing queued: the same match again, not the one the lobby opened with.
		restart();
		expect(room.roomConfig()).toMatchObject(lobbyRules);

		host.trigger("next-match", { op: "pick", key: "ffa/classic" });
		restart();
		expect(room.roomConfig()).toMatchObject({ mode: "ffa", autoBalance: false });
		expect(room.roomConfig().scoreLimit).not.toBe(7);
		expect(room.snapshot.match.teams?.freezeMs ?? 0).toBe(0);

		host.trigger("next-match", { op: "pick", key: "tdm/classic" });
		restart();
		expect(room.roomConfig()).toMatchObject(lobbyRules);
		expect(room.snapshot.match.teams?.freezeMs ?? 0).toBeGreaterThan(0);
	});
});
