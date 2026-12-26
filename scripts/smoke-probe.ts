#!/usr/bin/env node
/**
 * The smoke grenade's cloud, measured where it was broken: **the owner's own
 * smoke**.
 *
 * A cloud the player cannot see hides exactly as well as one they can, so the
 * simulation is blind to this bug. The first build drew an owner's cloud as dark
 * grey at 30% alpha over the Waterfront's dark platforms — a player threw cover
 * and saw nothing. The fix is presentation, and this probe is the gate:
 *
 *   1. the canister is in flight before it blooms (the throw is drawn),
 *   2. the bloom produces one cloud with six puffs,
 *   3. **the owner's cloud is drawn readable** — a pale tint at a real weight,
 *      with the concealment-radius ring on, while the enemy's cloud is the dark
 *      full-strength wall with no ring,
 *   4. the cloud conceals the fighter standing in it (owner self-ghost, enemy
 *      hidden from the viewer),
 *   5. the cloud expires on its 6.5s clock,
 *   6. **the owner's cloud shows in pixels on every map's backdrop**: the same
 *      frame with and without the smoke, compared (`__smokeSnapshot`).
 *
 *   tsx scripts/smoke-probe.ts
 */
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import type { Browser, Page } from "playwright";
import { SMOKE_RADIUS } from "../src/tweakables/items";
import { gameServerUrl, launchBrowser } from "./browser";

const BASE_URL = process.env.GOLPE_URL ?? "http://localhost:8084";
const SMOKE_DURATION_MS = 6500;

interface SmokeDebug {
	flights: {
		id: number;
		x: number;
		y: number;
		visible: boolean;
		alpha: number;
	}[];
	clouds: {
		id: number;
		x: number;
		y: number;
		friendly: boolean;
		ring: { visible: boolean; alpha: number; radius: number } | null;
		puffs: {
			alpha: number;
			visible: boolean;
			tint: number;
			texture: number;
		}[];
	}[];
	fighters: {
		id: string;
		hidden: boolean;
		x: number;
		y: number;
		team: number | null;
	}[];
}

let failed = false;
const check = (ok: boolean, label: string, detail = "") => {
	console.log(`${ok ? "OK  " : "FAIL"} ${label.padEnd(60)} ${detail}`);
	if (!ok) failed = true;
};

async function assertServerUp() {
	const res = await fetch(`${gameServerUrl()}/health`).catch(() => null);
	if (!res) {
		throw new Error(
			`game server unreachable on ${gameServerUrl()} — start it with \`pnpm run dev:herdr\``,
		);
	}
}

const smoke = (page: Page): Promise<SmokeDebug> =>
	page.evaluate(() =>
		(window as unknown as { __smokeDebug: () => SmokeDebug }).__smokeDebug(),
	);

async function waitFor<T>(
	page: Page,
	read: (d: SmokeDebug) => T | null,
	timeoutMs: number,
): Promise<T | null> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const hit = read(await smoke(page));
		if (hit !== null && hit !== undefined) return hit;
		await page.waitForTimeout(40);
	}
	return null;
}

/** Relative luminance of a 0xRRGGBB tint, 0..255 — enough to rank light vs dark. */
function tintLuma(tint: number): number {
	const r = (tint >> 16) & 0xff;
	const g = (tint >> 8) & 0xff;
	const b = tint & 0xff;
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

async function throwItem(page: Page) {
	await page.evaluate(async () => {
		const state = window.__training!.state();
		// Aim at the dummy's centre, from the player's centre — a flat throw.
		const angle = Math.atan2(
			state.dummy.y + 24 - (state.local.y + 24),
			state.dummy.x - state.local.x,
		);
		await window.__training!.input({ item: true }, 80, angle);
	});
}

/**
 * Every backdrop a cloud is thrown in front of. Alpha and tint cannot say
 * whether a pale haze shows: over a bright sky the same numbers draw nothing.
 */
const BACKDROPS = ["classic", "castle-keep", "frostpeak", "meadow-run"];
/**
 * Display scales, spread over the maps. 4/3 is a real one (a 1080p panel at
 * 133%), and the one where the puff's texture was blank: whole numbers and
 * halves divide exactly and can never show a rounding bug.
 */
const DISPLAY_SCALES = [4 / 3, 1, 1.1, 2];
const SHOTS = ".playwright-mcp/smoke";
/** ΔE 20 is a clear colour step on a line; a see-through haze is held to less. */
const MIN_RIM_P25 = 20;
const MIN_HAZE_MEDIAN = 10;
const MIN_WALL_MEDIAN = 25;

/** Throw a smoke on one map and measure the owner's cloud in pixels. */
async function checkBackdrop(browser: Browser, map: string, scale: number) {
	const page = await browser.newPage({
		viewport: { width: 1280, height: 720 },
		deviceScaleFactor: scale,
	});
	// A real room, not the training one: training ignores `map` and would
	// measure the classic arena four times.
	const arena = map === "classic" ? "screen=1" : `map=${map}`;
	await page.goto(
		`${BASE_URL}/?online=true&private=true&hero=jeffs&mute=1&${arena}&room=${randomUUID()}`,
	);
	await page.waitForFunction(() => !!window.__smokeSnapshot, {
		timeout: 20000,
	});
	await page.evaluate(() => window.__setPlayerName?.("Smoke"));
	await page.waitForFunction(() => window.__gameState?.().itemCharges === 2, {
		timeout: 20000,
	});
	await page.waitForTimeout(1200);
	const theme = await page.evaluate(() => window.__skyboxDebug?.()?.variant);
	// Straight up, so it blooms over the fighter and stays on screen.
	await page.mouse.move(640, 60);
	await page.keyboard.down("KeyF");
	await page.waitForTimeout(120);
	await page.keyboard.up("KeyF");
	await waitFor(page, (d) => d.clouds[0] ?? null, 2500);
	// Past the bloom's burst: the standing cloud is what is measured.
	await page.waitForTimeout(1800);
	const snap = await page.evaluate(() => window.__smokeSnapshot!());
	const c = snap?.contrast;
	if (snap)
		await writeFile(
			`${SHOTS}/${map}.png`,
			Buffer.from(snap.image.split(",")[1] ?? "", "base64"),
		);
	check(
		!!c && !!snap?.friendly && c.rimP25 >= MIN_RIM_P25,
		`${map} @${scale.toFixed(2)}x (${theme}): the owner's footprint line stands out`,
		c ? `ΔE p25 ${c.rimP25.toFixed(1)} median ${c.rim.toFixed(1)}` : "none",
	);
	check(
		!!c && c.haze >= MIN_HAZE_MEDIAN,
		`${map} @${scale.toFixed(2)}x (${theme}): the owner's haze is on screen`,
		c ? `ΔE median ${c.haze.toFixed(1)} p25 ${c.hazeP25.toFixed(1)}` : "none",
	);
	await page.close();
}

async function main() {
	await assertServerUp();
	const room = randomUUID();
	const browser = await launchBrowser();
	try {
		const page = await browser.newPage({
			viewport: { width: 1280, height: 720 },
		});
		const errors: string[] = [];
		page.on("pageerror", (e) => errors.push(e.message));

		await page.goto(
			`${BASE_URL}/?training=true&hero=jeffs&mute=1&room=${room}`,
		);
		await page.waitForFunction(() => !!window.__training, { timeout: 20000 });
		const seated = await page.evaluate(() => window.__training!.ready(20000));
		if (!seated) throw new Error("the training room never seated a dummy");
		await page.evaluate(() => window.__training!.set({ behaviour: "idle" }));
		await page.evaluate(() => window.__training!.reset());
		await page.waitForTimeout(300);

		// ---- the owner's cloud --------------------------------------------

		const chargesBefore = await page.evaluate(
			() => window.__gameState!().itemCharges,
		);
		check(
			chargesBefore === 2,
			"Jeffs starts with two smoke canisters",
			`${chargesBefore}`,
		);

		await throwItem(page);
		const flight = await waitFor(
			page,
			(d) => (d.flights.length > 0 ? d.flights[0] : null),
			1200,
		);
		check(!!flight, "the canister is drawn in flight");
		check(
			!!flight && flight.visible && flight.alpha > 0.9,
			"the canister sprite is visible",
			flight ? `alpha ${flight.alpha}` : "none",
		);

		const chargesAfter = await page.evaluate(
			() => window.__gameState!().itemCharges,
		);
		check(
			chargesAfter === 1,
			"the throw spends one of the two charges",
			`${chargesAfter}`,
		);

		const own = await waitFor(
			page,
			(d) => d.clouds.find((c) => c.friendly) ?? null,
			2500,
		);
		check(!!own, "the canister blooms into a cloud");
		if (own) {
			check(
				own.puffs.length === 6,
				"the cloud is six puff layers",
				`${own.puffs.length}`,
			);
			const record = own.puffs[0];
			const drawn = own.puffs.filter((p) => p.visible && p.alpha > 0.01).length;
			check(drawn === 6, "every puff is drawn", `${drawn}/6`);
			// The bug: the owner's haze sat at 0.3 dark grey and disappeared.
			check(
				!!record && record.alpha >= 0.5,
				"the owner's haze is at a readable weight",
				record ? `alpha ${record.alpha.toFixed(2)}` : "none",
			);
			check(
				!!record && tintLuma(record.tint) >= 180,
				"the owner's cloud is pale smoke, not a dimmer wall",
				record ? `tint #${record.tint.toString(16)}` : "none",
			);
			check(
				!!own.ring?.visible && own.ring.alpha > 0.1,
				"the owner's footprint ring is on",
				own.ring ? `alpha ${own.ring.alpha.toFixed(2)}` : "no ring",
			);
			check(
				// The bounds include half the line's 5px casing.
				!!own.ring && Math.abs(own.ring.radius - SMOKE_RADIUS) <= 3,
				"the ring is the concealment radius",
				`${own.ring?.radius} vs ${SMOKE_RADIUS}`,
			);
		}

		const selfHidden = await waitFor(
			page,
			(d) => (d.fighters.find((f) => f.id === "local")?.hidden ? true : null),
			1000,
		);
		check(!!selfHidden, "the owner's ghost fires inside their own cloud");

		// The cloud lives its 6.5s and then is gone — no permanent floor fog.
		const expired = await waitFor(
			page,
			(d) => (d.clouds.length === 0 ? true : null),
			SMOKE_DURATION_MS + 2500,
		);
		check(!!expired, "the cloud expires on its own clock");

		// ---- the enemy's cloud --------------------------------------------

		await page.evaluate(() =>
			window.__training!.set({
				hero: "jeffs",
				behaviour: "script",
				facing: "foe",
				// The dummy throws toward the player, then walks left into the
				// cloud it just made — a fighter standing in its *own* smoke is
				// the one the viewer must lose.
				spawn: { player: { x: 320, y: 480 }, dummy: { x: 460, y: 480 } },
				script: {
					beats: [
						{ ms: 80, hold: { item: true } },
						{ ms: 2600, hold: { moveLeft: true } },
					],
					loop: false,
				},
			}),
		);
		await page.evaluate(() => window.__training!.reset());
		const hostile = await waitFor(
			page,
			(d) => d.clouds.find((c) => !c.friendly) ?? null,
			3500,
		);
		check(!!hostile, "the dummy's smoke blooms too");
		if (hostile && own) {
			const friendlyPuff = own.puffs[0];
			const hostilePuff = hostile.puffs[0];
			check(
				!!hostilePuff && hostilePuff.alpha >= 0.95,
				"the enemy's cloud is a full-strength wall",
				hostilePuff ? `alpha ${hostilePuff.alpha.toFixed(2)}` : "none",
			);
			check(
				!!friendlyPuff &&
					!!hostilePuff &&
					tintLuma(friendlyPuff.tint) > tintLuma(hostilePuff.tint),
				"the owner's cloud is lighter than the enemy's",
				`${friendlyPuff ? tintLuma(friendlyPuff.tint).toFixed(0) : "?"} vs ${
					hostilePuff ? tintLuma(hostilePuff.tint).toFixed(0) : "?"
				}`,
			);
			check(
				!hostile.ring?.visible,
				"the enemy's cloud draws no footprint ring",
				hostile.ring ? `${hostile.ring.visible}` : "none",
			);
		}
		await page.waitForTimeout(500);
		const wall = await page.evaluate(() => window.__smokeSnapshot!());
		check(
			!!wall && !wall.friendly && (wall.contrast?.haze ?? 0) >= MIN_WALL_MEDIAN,
			"the enemy's wall is heavy on screen",
			`ΔE median ${wall?.contrast?.haze.toFixed(1) ?? "none"}`,
		);
		const dummyHidden = await waitFor(
			page,
			(d) =>
				d.fighters.some((f) => f.id !== "local" && f.hidden) ? true : null,
			1500,
		);
		check(!!dummyHidden, "the enemy inside their own smoke is hidden from us");

		check(
			errors.length === 0,
			"no page errors",
			errors.slice(0, 2).join(" | "),
		);

		await page.close();
		await mkdir(SHOTS, { recursive: true });
		await Promise.all(
			BACKDROPS.map((map, i) =>
				checkBackdrop(browser, map, DISPLAY_SCALES[i] ?? 1),
			),
		);
	} finally {
		await browser.close();
	}

	if (failed) {
		console.error("\nSMOKE PROBE FAILED");
		process.exit(1);
	}
	console.log("\nSMOKE PROBE PASS");
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
