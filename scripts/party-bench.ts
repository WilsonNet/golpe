/**
 * Server-side room benchmark: simulation, bot AI, snapshot composition and the
 * per-client serialization path, without a browser or WebRTC in the way.
 *
 * A fake `ServerChannel` mimics Geckos' wire cost: an ordinary `emit` does
 * `JSON.stringify({ [event]: data })` per channel, while `raw.emit` receives a
 * string already serialized once for the room. That is the difference between
 * a 32-human room serializing the snapshot 32 times per 50ms and once.
 *
 *   pnpm exec tsx scripts/party-bench.ts
 *   pnpm exec tsx scripts/party-bench.ts --fighters=16
 *   pnpm exec tsx scripts/party-bench.ts --fighters=32 --ticks=1200
 *
 * Deterministic: Math.random is pinned to an LCG and timestamps are virtual, so
 * before/after measurements compare the same fights.
 */
import type { ServerChannel } from "@geckos.io/server";
import { GameRoom } from "../server/GameRoom";

function arg(name: string, fallback: string): string {
	const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
	return hit ? (hit.split("=")[1] ?? fallback) : fallback;
}

const FIGHTERS = Number(arg("fighters", "32"));
const TICKS = Number(arg("ticks", "600"));
const WARMUP_TICKS = Number(arg("warmup", "60"));
const SPEED = 1000 / 60;

interface Sink {
	/** Characters sent to clients, before transport overhead. */
	wireChars: number;
	/** Characters produced by per-channel `JSON.stringify`. */
	serializeChars: number;
	serializeCalls: number;
	/** Length of every state message emitted to a client. */
	states: number[];
}

function trackedChannel(id: string, sink: Sink): ServerChannel {
	const channel = {
		id,
		userData: {},
		join() {},
		leave() {},
		on() {},
		onDisconnect() {},
		emit(event: string, data: unknown) {
			const text = JSON.stringify({ [event]: data });
			sink.wireChars += text.length;
			sink.serializeChars += text.length;
			sink.serializeCalls++;
			if (event === "state") sink.states.push(text.length);
		},
		raw: {
			emit(raw: string) {
				if (typeof raw !== "string") return;
				sink.wireChars += raw.length;
				if (raw.startsWith('{"state":')) sink.states.push(raw.length);
			},
		},
	};
	return channel as unknown as ServerChannel;
}

function lcg(seed = 0x12345678) {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function round(n: number): number {
	return Math.round(n * 1000) / 1000;
}

function runRoom(kind: "bots" | "humans", fighters: number) {
	const room = new GameRoom(`bench-${kind}-${fighters}`, {
		botHero: "lia",
		fillTarget: kind === "bots" ? fighters : 0,
	});
	const sink: Sink = {
		wireChars: 0,
		serializeChars: 0,
		serializeCalls: 0,
		states: [],
	};
	const channels = kind === "bots" ? 1 : fighters;
	if (kind === "bots") {
		room.addPlayer(trackedChannel("bench-human", sink), "Bench", "lia");
		room.rebalanceBots(fighters);
	} else {
		for (let i = 0; i < fighters; i++) {
			room.addPlayer(
				trackedChannel(`bench-human-${i}`, sink),
				`Bench${i}`,
				"lia",
			);
		}
	}
	let now = 1000;
	const advance = (n: number) => {
		for (let i = 0; i < n; i++) {
			now += SPEED;
			room.tick(now);
		}
	};
	advance(WARMUP_TICKS);
	sink.wireChars = 0;
	sink.serializeChars = 0;
	sink.serializeCalls = 0;
	sink.states.length = 0;
	const cpu0 = process.cpuUsage();
	const wall0 = performance.now();
	advance(TICKS);
	const wallMs = performance.now() - wall0;
	const cpu = process.cpuUsage(cpu0);
	const durationSec = (TICKS * SPEED) / 1000;
	const avgState =
		sink.states.length > 0
			? sink.states.reduce((a, b) => a + b, 0) / sink.states.length
			: 0;
	return {
		kind,
		fighters,
		ticks: TICKS,
		avgTickMs: round(wallMs / TICKS),
		cpuMsPerTick: round((cpu.user + cpu.system) / 1000 / TICKS),
		avgSnapshotBytes: Math.round(avgState),
		stateMessagesPerSec: round(sink.states.length / durationSec),
		wireMBps: round(sink.wireChars / 1024 / 1024 / durationSec),
		serializeMBps: round(sink.serializeChars / 1024 / 1024 / durationSec),
		serializeCallsPerSec: round(sink.serializeCalls / durationSec),
		channels,
	};
}

Math.random = lcg();
const savedLog = console.log;
console.log = () => {};
const results = [runRoom("bots", FIGHTERS), runRoom("humans", FIGHTERS)];
console.log = savedLog;
console.log(JSON.stringify(results, null, 2));
