#!/usr/bin/env node
/**
 * Was the trap that rooted you ever on screen?
 *
 * Being able to see a trap is the whole of its counterplay, and nothing in the
 * simulation can tell whether it was: a root is just as correct when the mine
 * was invisible. This plays a room full of trappers and smokers, and for every
 * root on every fighter asks how long the trap stood there in plain sight first,
 * and whether the jaws were then drawn on the fighter they caught.
 *
 *   tsx scripts/trap-probe.ts [--seconds=50] [--bots=10] [--shot=path.png]
 */
import { randomUUID } from "node:crypto";
import { launchBrowser } from "./browser";

const BASE_URL = process.env.GOLPE_URL ?? "http://localhost:8084";
const arg = (name: string, fallback: string) =>
	process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1] ??
	fallback;

/** Less than this in plain sight is a trap nobody could have reacted to. */
const FAIR_WARNING_MS = 250;
/** A rooted fighter in plain view this long without the jaws on them. */
const CLAMP_GRACE_MS = 150;
/** Fewer roots than this and the run proved nothing. */
const MIN_ROOTS = 8;

interface Root {
	sightMs: number;
	flightMs: number;
	smothered: boolean;
}

async function main() {
	const seconds = Number(arg("seconds", "50"));
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 720 },
		});
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));
		// tsx names inner functions through a helper the page does not have.
		await page.addInitScript("globalThis.__name = (f) => f");
		await page.goto(
			`${BASE_URL}/?ai=true&hero=anands&mute=1&bots=${arg("bots", "10")}&screens=3&scoreLimit=99&room=${randomUUID()}`,
		);
		await page.waitForFunction(
			() => (window.__trapDebug?.().fighters.length ?? 0) > 2,
			{ timeout: 20000 },
		);
		const { roots: judged, barestMs } = await page.evaluate(
			(ms) =>
				new Promise<{ roots: (Root | null)[]; barestMs: number }>((done) => {
					const bareMs = new Map<string, number>();
					let barestMs = 0;
					const seen = new Map<
						number,
						{
							x: number;
							y: number;
							sightMs: number;
							flightMs: number;
							lastAt: number;
							smothered: boolean;
							armed: boolean;
						}
					>();
					const pending: { at: number; x: number; y: number }[] = [];
					const settleMs = 350;
					const wasRooted = new Map<string, boolean>();
					const out: (Root | null)[] = [];
					const start = performance.now();
					let last = start;
					const step = () => {
						const now = performance.now();
						const dt = now - last;
						last = now;
						const d = window.__trapDebug!();
						const note = (id: number, x: number, y: number) => {
							const t = seen.get(id) ?? {
								x,
								y,
								sightMs: 0,
								flightMs: 0,
								lastAt: now,
								smothered: false,
								armed: false,
							};
							Object.assign(t, { x, y, lastAt: now });
							seen.set(id, t);
							return t;
						};
						for (const f of d.flights) note(f.id, f.x, f.y).flightMs += dt;
						for (const t of d.traps) {
							const n = note(t.id, t.x, t.y);
							n.smothered = t.smothered;
							// Within a snapshot of armed: it may spring before the next one.
							n.armed = t.armMs < 100;
							if (!t.smothered) n.sightMs += dt;
						}
						for (const f of d.fighters) {
							const rooted = f.rootMs > 0;
							const bare =
								rooted && !f.hidden && !d.clamps.some((c) => c.id === f.id);
							bareMs.set(f.id, bare ? (bareMs.get(f.id) ?? 0) + dt : 0);
							barestMs = Math.max(barestMs, bareMs.get(f.id) ?? 0);
							if (rooted && wasRooted.get(f.id) === false) {
								pending.push({ at: now, x: f.x, y: f.y });
							}
							wasRooted.set(f.id, rooted);
						}
						// Judged a moment later: a mine is single-use, so the one that did
						// it is the armed one that *left* as the root landed — not the
						// nearest, which may be a second canister just coming down.
						while (pending[0] && now - pending[0].at > settleMs) {
							const root = pending.shift()!;
							const mines = [...seen.values()]
								.filter((t) => t.armed && t.lastAt > root.at - 200)
								.map((t) => ({
									t,
									d: Math.hypot(t.x - root.x, t.y - root.y),
									left: t.lastAt < root.at + settleMs - 50,
								}))
								.sort((a, b) => a.d - b.d);
							// Still standing is an answer too: a fighter predicted onto the
							// trigger's very edge, whose root the server then took back.
							const hit = (
								mines.find((c) => c.left && c.d < 300) ??
								mines.find((c) => c.d < 60)
							)?.t;
							out.push(
								hit
									? {
											sightMs: Math.round(hit.sightMs),
											flightMs: Math.round(hit.flightMs),
											smothered: hit.smothered,
										}
									: null,
							);
						}
						if (now - start < ms) requestAnimationFrame(step);
						else done({ roots: out, barestMs });
					};
					requestAnimationFrame(step);
				}),
			seconds * 1000,
		);
		const shot = arg("shot", "");
		if (shot) await page.screenshot({ path: shot });

		const roots = judged.filter((r) => r !== null);
		const unexplained = judged.length - roots.length;
		const unseen = roots.filter((r) => r.sightMs < FAIR_WARNING_MS);
		const sorted = roots.map((r) => r.sightMs).sort((a, b) => a - b);
		const faults = [
			roots.length < MIN_ROOTS && `only ${roots.length} roots: proved nothing`,
			unseen.length > 0 &&
				`${unseen.length} of ${roots.length} roots came from a trap seen for under ${FAIR_WARNING_MS}ms`,
			unexplained > 0 && `${unexplained} roots with no mine near them`,
			barestMs > CLAMP_GRACE_MS &&
				`a rooted fighter stood ${Math.round(barestMs)}ms with no jaws on them`,
			errors.length > 0 && `page errors: ${errors[0]}`,
		].filter(Boolean);
		console.log(
			JSON.stringify(
				{
					verdict: faults.length > 0 ? `FAIL: ${faults.join("; ")}` : "PASS",
					roots: roots.length,
					unexplained,
					barestMs: Math.round(barestMs),
					unseen: unseen.length,
					neverDrawn: roots.filter((r) => r.sightMs === 0).length,
					underSmoke: roots.filter((r) => r.smothered).length,
					medianSightMs: sorted[sorted.length >> 1] ?? 0,
					shortest: unseen.slice(0, 12),
				},
				null,
				2,
			),
		);
		if (faults.length > 0) process.exitCode = 1;
	} finally {
		await browser.close();
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
