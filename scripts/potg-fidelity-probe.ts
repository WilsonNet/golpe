#!/usr/bin/env node
/**
 * Is the Play of the Game loyal to the match?
 *
 * `potg-probe.ts` proves the *ceremony* runs: the card, the camera, the podium.
 * It passed for months on a replay that drew every fighter as the hero they had
 * since become, with no sparks, on footage that stepped at 20Hz. This one asks
 * the other question — whether what was drawn is what happened — by comparing
 * the drawn frames (`__potgState().trace`) with the clip the server recorded:
 *
 *   - every fighter was drawn as the hero they played **in the footage**, while
 *     the subject changes hero on every life and again before the reel;
 *   - every recorded hit, blast, block and pickup fired its effect exactly once;
 *   - the world objects in the clip (smoke, traps, axes, storms…) were drawn;
 *   - a swing's progress and the camera advance with the footage instead of
 *     standing still for three frames and jumping on the fourth.
 *
 *   tsx scripts/potg-fidelity-probe.ts
 *   tsx scripts/potg-fidelity-probe.ts --heroes=ibiriki,jeffs --ultCharge=100
 *   tsx scripts/potg-fidelity-probe.ts --shots=/some/dir
 */
import { randomUUID } from "node:crypto";
import { unpackState } from "../src/game/online/wire";
import { decodeClip, type PackedClip } from "../src/game/potg/codec";
import type { PotgClip } from "../src/game/potg/types";
import type { PotgSnapshot, PotgTraceRow } from "../src/types/global";
import { launchBrowser, probeQuery } from "./browser";

const BASE_URL = process.env.GOLPE_URL ?? "http://localhost:8084";
const SERVER_URL = process.env.GOLPE_SERVER_URL ?? "http://localhost:9208";

function arg(name: string, fallback: string): string {
	const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
	return hit ? (hit.split("=")[1] ?? fallback) : fallback;
}

const FIGHTERS = Number(arg("fighters", "6"));
const SCORE_LIMIT = Number(arg("scoreLimit", "6"));
const ULT_CHARGE = arg("ultCharge", "");
const HEROES = arg("heroes", "lia,anands,jeffs,ibiriki").split(",");
const SHOTS = arg("shots", "");

/**
 * Full-speed frames inside one swing, and how many of them drew no progress.
 *
 * `real` are the holds the match itself had: a plunge parks its move for the
 * whole dive, a dead fighter keeps the one they died in. Read off the footage,
 * so only a hold the *replay* invented counts against it.
 */
function swingHold(trace: PotgTraceRow[], clip: PotgClip | null) {
	const lead = clip?.cast.findIndex((c) => c.id === clip.protagonist.id);
	const recordedAt = (ms: number) => {
		const frame = clip?.frames.filter((f) => f.t <= ms).at(-1);
		const row = frame?.p.find((p) => p.c === lead);
		return row ? unpackState(row.s).meleeTimer : -1;
	};
	const out = {
		moving: 0,
		held: 0,
		real: 0,
		moves: {} as Record<string, number>,
	};
	for (let i = 1; i < trace.length; i++) {
		const a = trace[i - 1] as PotgTraceRow;
		const b = trace[i] as PotgTraceRow;
		if (b.move === "none" || a.move !== b.move) continue;
		// Slower than a tick a frame is allowed to hold: there is nothing new to
		// draw. The full-speed roll is where a hold is a stutter.
		if (b.rate < 0.95 || b.clipMs - a.clipMs < 14) continue;
		out.moving++;
		if (a.moveMs !== b.moveMs) continue;
		if (recordedAt(a.clipMs) === recordedAt(b.clipMs)) out.real++;
		else out.held++;
		out.moves[b.move] = (out.moves[b.move] ?? 0) + 1;
	}
	return out;
}

/**
 * How unevenly the camera moves in the roll: the mean change of its speed
 * between neighbouring frames, over its mean speed. A glide is well under 1.
 *
 * Speed, not distance: a frame the machine took twice as long over covers twice
 * the ground, and that is a slow machine rather than a shivering camera.
 */
function cameraJudder(trace: PotgTraceRow[]) {
	const speeds: number[] = [];
	for (let i = 1; i < trace.length; i++) {
		const a = trace[i - 1] as PotgTraceRow;
		const b = trace[i] as PotgTraceRow;
		const ms = (b.clipMs - a.clipMs) / b.rate;
		if (a.phase !== "roll" || b.phase !== "roll" || !(ms > 1)) continue;
		speeds.push((b.camX - a.camX) / ms);
	}
	let change = 0;
	let speed = 0;
	speeds.forEach((v, i) => {
		speed += Math.abs(v);
		if (i > 0) change += Math.abs(v - (speeds[i - 1] ?? 0));
	});
	return speed > 0 ? change / speed : 0;
}

/** The hardest changes of camera speed, with what the fighter did there. */
function worstPans(trace: PotgTraceRow[]) {
	const rows: object[] = [];
	for (let i = 2; i < trace.length; i++) {
		const [a, b, c] = trace.slice(i - 2, i + 1) as [
			PotgTraceRow,
			PotgTraceRow,
			PotgTraceRow,
		];
		if (a.phase !== "roll" || c.phase !== "roll") continue;
		const before =
			(b.camX - a.camX) / Math.max(1, (b.clipMs - a.clipMs) / b.rate);
		const after =
			(c.camX - b.camX) / Math.max(1, (c.clipMs - b.clipMs) / c.rate);
		rows.push({
			atMs: Math.round(c.clipMs),
			pxPerMs: Number(Math.abs(after - before).toFixed(2)),
			fighterMovedPx: Math.round(c.x - b.x),
			frameMs: Math.round((c.clipMs - b.clipMs) / c.rate),
			rate: Number(c.rate.toFixed(2)),
		});
	}
	return rows
		.sort(
			(a, b) =>
				(b as { pxPerMs: number }).pxPerMs - (a as { pxPerMs: number }).pxPerMs,
		)
		.slice(0, 5);
}

async function main() {
	const browser = await launchBrowser();
	const page = await (await browser.newContext()).newPage();
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	// Every kill card the ceremony puts up, as the DOM saw it: "id" is the row.
	await page.addInitScript(() => {
		const cards: string[] = [];
		Object.assign(window, { __killCards: cards });
		new MutationObserver((records) => {
			for (const node of records.flatMap((r) => [...r.addedNodes])) {
				if (!(node instanceof HTMLElement)) continue;
				if (!node.closest(".vdh-hud-ceremony")) continue;
				const rows = node.matches(".vdh-kill-row")
					? [node]
					: [...node.querySelectorAll<HTMLElement>(".vdh-kill-row")];
				if (!window.__potgState?.().active) continue;
				for (const row of rows) cards.push(row.innerText.replace(/\s+/g, " "));
			}
		}).observe(document, { childList: true, subtree: true });
	});
	const room = randomUUID();
	await page.goto(
		`${BASE_URL}/?ai=true&room=${room}&bots=${FIGHTERS - 1}&mute=1&hero=${HEROES[0]}${probeQuery()}` +
			`&scoreLimit=${SCORE_LIMIT}&timeLimit=150` +
			(ULT_CHARGE ? `&ultCharge=${ULT_CHARGE}` : ""),
	);
	await page.waitForFunction(() => typeof window.__potgState === "function");

	// A new hero every few seconds: each lands on the subject's next life, so
	// the footage and the present disagree about who they are.
	let turn = 0;
	const deadline = Date.now() + 200_000;
	let last: PotgSnapshot | null = null;
	let shot = 0;
	let seen = false;
	while (Date.now() < deadline) {
		const next = HEROES[++turn % HEROES.length] as string;
		await page.evaluate((h) => window.__sendHero?.(h as never), next);
		for (let i = 0; i < 25; i++) {
			const s = await page.evaluate(() => window.__potgState?.() ?? null);
			if (s?.active) {
				seen = true;
				last = s;
				if (SHOTS && s.phase === "roll" && i % 3 === 0) {
					await page.screenshot({ path: `${SHOTS}/roll-${shot++}.png` });
				}
			}
			if (seen && !s?.active) break;
			await page.waitForTimeout(120);
		}
		const live = await page.evaluate(() => window.__potgState?.() ?? null);
		if (seen && !live?.active) break;
	}

	const cards = await page.evaluate(
		() => (window as unknown as { __killCards: string[] }).__killCards,
	);
	const failures: string[] = [];
	const res = await fetch(`${SERVER_URL}/potg/${room}`).catch(() => null);
	const packed: PackedClip | null = res?.ok ? await res.json() : null;
	const clip = packed && decodeClip(packed);
	if (!last) failures.push("no replay ran");
	if (!clip) failures.push("no clip over HTTP");
	const trace = last?.trace ?? [];
	const hold = swingHold(trace, clip);
	const judder = cameraJudder(trace);
	const holdPct = hold.moving > 0 ? hold.held / hold.moving : 0;
	if (hold.moving > 10 && holdPct > 0.1) {
		failures.push(
			`swings stood still on ${Math.round(holdPct * 100)}% of full-speed frames`,
		);
	}
	if (judder > 0.6) failures.push(`camera judder ${judder.toFixed(2)}`);
	const fidelity = last?.fidelity;
	if (!fidelity) failures.push("the clip records no hero and no effects");
	else {
		if (fidelity.wrongHero > 0) {
			failures.push(`${fidelity.wrongHero} fighters drawn as the wrong hero`);
		}
		if (fidelity.fired !== fidelity.recorded) {
			failures.push(
				`${fidelity.fired} effects fired for ${fidelity.recorded} recorded`,
			);
		}
		if (fidelity.recorded === 0) failures.push("a play with no effects in it");
	}
	const shownTo = trace.at(-1)?.clipMs ?? 0;
	const frags = (clip?.frames.slice(1) ?? [])
		.filter((f) => f.t <= shownTo)
		.flatMap((f) => f.e?.kills ?? []).length;
	if (cards.length !== frags) {
		failures.push(`${cards.length} kill cards for ${frags} frags in the reel`);
	}
	if (errors.length > 0) failures.push(`page errors: ${errors[0]}`);

	console.log(
		JSON.stringify(
			{
				verdict:
					failures.length === 0 ? "PASS" : `FAIL: ${failures.join("; ")}`,
				headline: last?.announced?.headline,
				clip: clip && {
					hz: clip.hz,
					frames: clip.frames.length,
					durationMs: clip.durationMs,
					kb: Math.round(JSON.stringify(packed).length / 1024),
					wireKb: Math.round(
						Number(res?.headers.get("content-length") ?? 0) / 1024,
					),
				},
				frames: trace.length,
				swing: hold,
				cameraJudder: Number(judder.toFixed(2)),
				worstPans: worstPans(trace),
				fidelity,
				frags,
				cards,
			},
			null,
			2,
		),
	);
	await browser.close();
	if (failures.length > 0) process.exit(1);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
