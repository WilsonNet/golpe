#!/usr/bin/env node
/**
 * Is every baked effect really there, on every display scale?
 *
 * Effects are drawn in code and baked at the display's pixel ratio. At 4/3 a
 * rounding slip erased some of them, silently: no error, a sprite with the right
 * alpha and tint, and nothing on screen. Whole-number scales never showed it. So
 * this boots the game at the scales people run (Windows and Linux display
 * scaling, browser zoom, phones) and counts the ink in every texture.
 *
 *   tsx scripts/scale-probe.ts
 */
import { randomUUID } from "node:crypto";
import type { Browser } from "playwright";
import { launchBrowser } from "./browser";

const BASE_URL = process.env.GOLPE_URL ?? "http://localhost:8084";
const SCALES = [
	0.5,
	2 / 3,
	0.75,
	0.8,
	0.9,
	1,
	1.1,
	1.2,
	1.25,
	4 / 3,
	1.5,
	5 / 3,
	1.75,
	2,
	2.25,
	2.4,
	2.625,
	2.75,
	3,
	3.5,
];
/** Pages at once: enough to be quick, few enough to leave the GPU alone. */
const LANES = 4;
/** Fewer textures than this and the bake never ran: a pass would be empty. */
const MIN_TEXTURES = 20;

async function blankAt(browser: Browser, scale: number): Promise<boolean> {
	const page = await browser.newPage({
		viewport: { width: 800, height: 600 },
		deviceScaleFactor: scale,
	});
	try {
		await page.goto(`${BASE_URL}/?training=true&mute=1&room=${randomUUID()}`);
		await page.waitForFunction(() => !!window.__bakedInk, undefined, {
			timeout: 30000,
		});
		const { ratio, ink } = await page.evaluate(() => ({
			ratio: window.devicePixelRatio,
			ink: window.__bakedInk!(),
		}));
		const names = Object.keys(ink);
		const blank = names.filter((name) => ink[name] === 0);
		const ok = blank.length === 0 && names.length >= MIN_TEXTURES;
		console.log(
			`${ok ? "OK  " : "FAIL"} ${ratio.toFixed(3)}x  ${names.length} textures, ${blank.length} blank ${blank.join(" ")}`,
		);
		return ok;
	} finally {
		await page.close();
	}
}

const browser = await launchBrowser();
const queue = [...SCALES];
let failed = 0;
try {
	await Promise.all(
		Array.from({ length: LANES }, async () => {
			for (let s = queue.shift(); s !== undefined; s = queue.shift()) {
				if (!(await blankAt(browser, s))) failed++;
			}
		}),
	);
} finally {
	await browser.close();
}
console.log(
	failed ? `SCALE PROBE FAILED at ${failed} scales` : "SCALE PROBE PASS",
);
if (failed) process.exitCode = 1;
