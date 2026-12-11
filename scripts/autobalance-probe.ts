import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright";
import type { RosterEntry } from "../src/game/online/types";
import { launchBrowser } from "./browser";

/**
 * Online feedback-loop probe for opt-in auto team balance:
 * - Pre-game Host form: hidden in Deathmatch, unchecked by default in TDM/5CP,
 *   writes `?autoBalance=true` when opted in.
 * - Pre-game `?autoBalance=true`: 2 humans + 2 bots settle to 1H+1B per team.
 * - Mid-game Esc -> Teams & Bots: non-admin cannot toggle; creator or promoted
 *   admin can toggle ON/OFF, rebalancing stacked 2H vs 2B into 1H+1B per team,
 *   disabling manual team chips, and hiding per-side bot buttons while ON.
 *
 *   tsx scripts/autobalance-probe.ts
 */

const BASE = process.env.GOLPE_URL ?? "http://localhost:8084";
const SHOTS_DIR = ".playwright-mcp";
fs.mkdirSync(SHOTS_DIR, { recursive: true });

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
	console.log(`${ok ? "OK  " : "FAIL"} ${label.padEnd(48)} ${detail}`);
	if (!ok) failures++;
}

async function assertServerUp() {
	const res = await fetch("http://localhost:9208/.wrtc/v2/connections", {
		method: "POST",
	}).catch(() => null);
	if (!res) {
		throw new Error(
			"game server unreachable on :9208 — start it with `pnpm run dev:herdr`",
		);
	}
}

async function authedContext(
	browser: Awaited<ReturnType<typeof launchBrowser>>,
	name: string,
) {
	const ctx = await browser.newContext({
		viewport: { width: 1280, height: 840 },
	});
	await ctx.addInitScript((n: string) => {
		localStorage.setItem("golpe.tutorialPromptDismissed", "1");
		localStorage.setItem("golpe.playerName", n);
	}, name);
	return ctx;
}

async function waitForRoster(
	page: Page,
	pred: (roster: RosterEntry[], autoBalance: boolean) => boolean,
	timeoutMs = 15000,
): Promise<{ roster: RosterEntry[]; autoBalance: boolean }> {
	const deadline = Date.now() + timeoutMs;
	let last: { roster: RosterEntry[]; autoBalance: boolean } = {
		roster: [],
		autoBalance: false,
	};
	while (Date.now() < deadline) {
		last = await page.evaluate(() => ({
			roster: window.__rosterState?.() ?? [],
			autoBalance: window.__matchState?.()?.teams?.autoBalance ?? false,
		}));
		if (pred(last.roster, last.autoBalance)) return last;
		await page.waitForTimeout(100);
	}
	return last;
}

function teamBreakdown(roster: RosterEntry[]) {
	const h0 = roster.filter((r) => !r.bot && r.team === 0).length;
	const b0 = roster.filter((r) => r.bot && r.team === 0).length;
	const h1 = roster.filter((r) => !r.bot && r.team === 1).length;
	const b1 = roster.filter((r) => r.bot && r.team === 1).length;
	return { h0, b0, h1, b1 };
}

await assertServerUp();
const browser = await launchBrowser();

try {
	// --- 1. Host form UI & URL commit ----------------------------------------
	{
		const ctx = await authedContext(browser, "HostProbe");
		const page = await ctx.newPage();
		await page.goto(`${BASE}/?mute=1`);
		await page.waitForSelector(".gd-menu-page", { timeout: 10000 });
		await page.getByRole("button", { name: /Host a match/i }).click();
		await page.waitForSelector("#gd-bots", { timeout: 5000 });

		check(
			"Deathmatch hides Auto-balance checkbox",
			(await page.locator("#gd-autobalance").count()) === 0,
		);

		await page.getByRole("button", { name: "5 Control Points" }).click();
		check(
			"5CP shows Auto-balance unchecked by default",
			(await page.locator("#gd-autobalance").count()) === 1 &&
				!(await page.locator("#gd-autobalance").isChecked()),
		);

		await page.getByRole("button", { name: "Team deathmatch" }).click();
		const cb = page.locator("#gd-autobalance");
		check(
			"TDM shows Auto-balance unchecked by default",
			(await cb.count()) === 1 && !(await cb.isChecked()),
		);

		await cb.check();
		const summaryText =
			(await page
				.locator(".gd-summary")
				.textContent()
				.catch(() => "")) ?? "";
		check(
			"summary reflects auto-balance when checked",
			summaryText.includes("auto-balance"),
			summaryText,
		);

		await page.screenshot({
			path: path.join(SHOTS_DIR, "autobalance-host.png"),
			fullPage: true,
		});

		await page
			.getByRole("button", { name: /Start|Host|Create|Play/i })
			.last()
			.click();
		await page.waitForURL(/autoBalance=true/, { timeout: 10000 });
		const committed = new URL(page.url()).searchParams;
		check(
			"Host commit puts mode=tdm and autoBalance=true in URL",
			committed.get("mode") === "tdm" &&
				committed.get("autoBalance") === "true",
			page.url(),
		);
		await ctx.close();
	}

	// --- 2. Pre-game ?autoBalance=true: 2 humans + 2 bots -> 1H+1B per team --
	{
		const room = `ab-pre-${Date.now().toString(36)}`;
		const ctx1 = await authedContext(browser, "PreAlpha");
		const ctx2 = await authedContext(browser, "PreBeta");
		const p1 = await ctx1.newPage();
		const p2 = await ctx2.newPage();

		await p1.goto(
			`${BASE}/?room=${room}&mode=tdm&autoBalance=true&fill=4&freezeTime=0&private=true&mute=1`,
		);
		await waitForRoster(
			p1,
			(r, ab) => ab && r.length === 4 && r.filter((x) => !x.bot).length === 1,
		);

		await p2.goto(`${BASE}/?room=${room}&mute=1`);
		const state = await waitForRoster(
			p1,
			(r, ab) => ab && r.length === 4 && r.filter((x) => !x.bot).length === 2,
		);
		const b = teamBreakdown(state.roster);
		check(
			"pre-game auto-balance splits 2H+2B to 1H+1B per side",
			state.autoBalance && b.h0 === 1 && b.b0 === 1 && b.h1 === 1 && b.b1 === 1,
			JSON.stringify(b),
		);
		await ctx1.close();
		await ctx2.close();
	}

	// --- 3. Mid-game admin toggle & permissions + Esc RoomView UI ------------
	{
		const room = `ab-mid-${Date.now().toString(36)}`;
		const ctxHost = await authedContext(browser, "AdminHost");
		const ctxGuest = await authedContext(browser, "GuestAdmin");
		const pHost = await ctxHost.newPage();
		const pGuest = await ctxGuest.newPage();

		await pHost.goto(
			`${BASE}/?room=${room}&mode=tdm&fill=4&freezeTime=0&private=true&mute=1`,
		);
		await waitForRoster(
			pHost,
			(r) => r.length === 4 && r.filter((x) => !x.bot).length === 1,
		);

		await pGuest.goto(`${BASE}/?room=${room}&mute=1`);
		const joined = await waitForRoster(
			pHost,
			(r) => r.length === 4 && r.filter((x) => !x.bot).length === 2,
		);
		check("mid-game room defaults to autoBalance=false", !joined.autoBalance);

		// Stack both humans on AZURE (0) and put both bots on EMBER (1).
		await pHost.evaluate(() => window.__sendTeam?.(0));
		await pGuest.evaluate(() => window.__sendTeam?.(0));
		await waitForRoster(
			pHost,
			(r) => r.filter((x) => !x.bot && x.team === 0).length === 2,
		);
		// Ensure bots are both on EMBER (1).
		const preBots = await waitForRoster(pHost, (r) => r.length === 4);
		const botsOn0 = preBots.roster.filter((x) => x.bot && x.team === 0).length;
		for (let i = 0; i < botsOn0; i++) {
			await pHost.evaluate(() => window.__sendBotRemove?.(0));
			await pHost.evaluate(() => window.__sendBotAdd?.(1));
		}
		const stacked = await waitForRoster(pHost, (r) => {
			const b = teamBreakdown(r);
			return b.h0 === 2 && b.b0 === 0 && b.h1 === 0 && b.b1 === 2;
		});
		const sb = teamBreakdown(stacked.roster);
		check(
			"stacked 2H on AZURE vs 2B on EMBER before toggle",
			sb.h0 === 2 && sb.b0 === 0 && sb.h1 === 0 && sb.b1 === 2,
			JSON.stringify(sb),
		);

		// Non-admin check: checkbox disabled & wire message ignored.
		await pGuest.keyboard.press("Escape");
		await pGuest.getByRole("button", { name: "Teams & Bots" }).click();
		await pGuest.waitForSelector("#gd-room-autobalance", { timeout: 5000 });
		check(
			"non-admin sees disabled Auto-balance checkbox",
			await pGuest.locator("#gd-room-autobalance").isDisabled(),
		);
		await pGuest.evaluate(() => window.__sendAutoBalance?.(true));
		await pGuest.waitForTimeout(300);
		const afterNonAdmin = await waitForRoster(pHost, () => true);
		check(
			"server ignores non-admin auto-balance toggle",
			!afterNonAdmin.autoBalance,
		);

		// Screenshot host's RoomView while autoBalance is OFF.
		await pHost.keyboard.press("Escape");
		await pHost.getByRole("button", { name: "Teams & Bots" }).click();
		await pHost.waitForSelector("#gd-room-autobalance", { timeout: 5000 });
		await pHost.screenshot({
			path: path.join(SHOTS_DIR, "autobalance-room-off.png"),
		});
		await pHost.keyboard.press("Escape");

		// Creator promotes GuestAdmin -> GuestAdmin toggles via checkbox click.
		const guestId = stacked.roster.find((r) => !r.bot && !r.creator)?.id ?? "";
		check("found guest id to promote", guestId !== "", guestId);
		await pHost.evaluate((id) => window.__sendAdmin?.(id, true), guestId);
		await waitForRoster(pGuest, (r) =>
			Boolean(r.find((x) => x.id === guestId)?.admin),
		);

		const guestCheckbox = pGuest.locator("#gd-room-autobalance");
		check(
			"promoted admin sees enabled Auto-balance checkbox",
			!(await guestCheckbox.isDisabled()),
		);
		await guestCheckbox.check();

		const rebalanced = await waitForRoster(pHost, (r, ab) => {
			if (!ab) return false;
			const b = teamBreakdown(r);
			return b.h0 === 1 && b.b0 === 1 && b.h1 === 1 && b.b1 === 1;
		});
		const rb = teamBreakdown(rebalanced.roster);
		check(
			"admin toggle ON rebalances 2H vs 2B to 1H+1B per side",
			rebalanced.autoBalance &&
				rb.h0 === 1 &&
				rb.b0 === 1 &&
				rb.h1 === 1 &&
				rb.b1 === 1,
			JSON.stringify(rb),
		);

		await pGuest.waitForSelector("#gd-room-autobalance:checked", {
			timeout: 5000,
		});
		check(
			"manual team chips disabled while auto-balance is ON",
			(await pGuest
				.getByRole("button", { name: "AZURE", exact: true })
				.isDisabled()) &&
				(await pGuest
					.getByRole("button", { name: "EMBER", exact: true })
					.isDisabled()),
		);
		check(
			"per-side bot buttons hidden while auto-balance is ON",
			(await pGuest.getByRole("button", { name: "+ AZURE" }).count()) === 0 &&
				(await pGuest.getByRole("button", { name: "+ EMBER" }).count()) === 0,
		);

		await pGuest.screenshot({
			path: path.join(SHOTS_DIR, "autobalance-room-on.png"),
		});

		// Toggle back OFF as promoted admin.
		await guestCheckbox.uncheck();
		const turnedOff = await waitForRoster(pHost, (_r, ab) => !ab);
		check("admin can toggle auto-balance back OFF", !turnedOff.autoBalance);
		await pGuest.waitForFunction(() => {
			const cb = document.querySelector<HTMLInputElement>(
				"#gd-room-autobalance",
			);
			return cb !== null && !cb.checked;
		});
		check(
			"manual team chips & per-side bot buttons return when OFF",
			!(await pGuest
				.getByRole("button", { name: "AZURE", exact: true })
				.isDisabled()) &&
				(await pGuest.getByRole("button", { name: "+ AZURE" }).count()) === 1,
		);

		await ctxHost.close();
		await ctxGuest.close();
	}
} finally {
	await browser.close();
}

if (failures > 0) {
	console.error(`\nFAIL: ${failures} auto-balance check(s) failed`);
	process.exit(1);
}
console.log("\nPASS: all auto-balance checks passed");
