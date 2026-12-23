import { mkdirSync } from "node:fs";
import type { Page } from "playwright";
import { launchBrowser } from "./browser";

/**
 * A room changes what it plays with the same people still in it.
 *
 * Two rooms at once, so the wait is one ceremony rather than two: one changes
 * map by a crowd vote (to Frostpeak), the other changes mode by the host's pick
 * (to team deathmatch on Meadow Run). In both, the clients must keep their ids
 * and end up in the server's geometry, measured the only way that cannot lie:
 * each one's own position against where the other sees them.
 *
 * Run with the dev servers up (pnpm run dev:herdr). About a minute, nearly all
 * of it the ceremony, which is played in full.
 */

const BASE = process.env.GOLPE_URL ?? "http://localhost:8084";
const SHOTS = process.env.SHOTS ?? "test-results/next-match";
const MATCH_SECONDS = 12;
/** Longer than the ceremony plus the match before it. */
const CYCLE_TIMEOUT_MS = 90_000;
/** Two idle fighters, seen from both ends: anything past this is a wall. */
const AGREE_PX = 4;

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
	console.log(`${ok ? "OK  " : "FAIL"} ${label.padEnd(52)} ${detail}`);
	if (!ok) failures++;
}

mkdirSync(SHOTS, { recursive: true });
const browser = await launchBrowser();
const run = Date.now().toString(36);

async function join(room: string, name: string, query = "", phone = false) {
	const context = await browser.newContext(
		phone
			? { viewport: { width: 390, height: 844 }, hasTouch: true }
			: { viewport: { width: 1280, height: 800 } },
	);
	const page = await context.newPage();
	page.on("pageerror", (e) =>
		check(`${name}: no page error`, false, e.message),
	);
	await page.goto(`${BASE}/?room=${room}&mute=1${query}`);
	await page.waitForFunction(() => window.__setPlayerName !== undefined);
	await page.evaluate((n) => window.__setPlayerName?.(n), name);
	await page.waitForFunction(() => window.__matchState?.().connected);
	await page.waitForTimeout(800);
	return page;
}

const state = (page: Page) =>
	page.evaluate(() => {
		const m = window.__matchState?.();
		const g = window.__gameState?.();
		return {
			id: m?.myId ?? "",
			mode: m?.mode ?? "",
			phase: m?.phase ?? "",
			team: m?.myTeam ?? null,
			fighters: m?.fighterCount ?? 0,
			screens: g?.worldScreens ?? 0,
			x: g?.playerPhys?.x ?? 0,
			y: g?.playerPhys?.y ?? 0,
		};
	});

type Seat = Awaited<ReturnType<typeof state>>;

const phase = (page: Page, want: string) =>
	page.waitForFunction((p) => window.__matchState?.().phase === p, want, {
		timeout: CYCLE_TIMEOUT_MS,
	});

async function openNext(page: Page) {
	await page.keyboard.press("Escape");
	await page.locator(".gd-menu-card").waitFor();
	await page.getByRole("button", { name: /^Next match/ }).click();
	await page.locator(".gd-setting").first().waitFor();
}

const shot = (page: Page, name: string) =>
	page.screenshot({ path: `${SHOTS}/${name}.png` });

async function settled(
	label: string,
	[host, guest]: readonly [Page, Page],
	before: readonly [Seat, Seat],
	mode: string,
	screens: number,
) {
	const [a, b] = [await state(host), await state(guest)];
	check(
		`${label}: everybody kept their seat`,
		a.id === before[0].id && b.id === before[1].id && a.fighters === 2,
		`fighters=${a.fighters}`,
	);
	check(
		`${label}: both play ${mode} on ${screens} screens`,
		[a, b].every((s) => s.mode === mode && s.screens === screens),
		JSON.stringify([a.mode, a.screens, b.mode, b.screens]),
	);
	for (const [me, other, who] of [
		[a, host, "guest sees host"],
		[b, guest, "host sees guest"],
	] as const) {
		const seen = await (other === host ? guest : host).evaluate(
			() => window.__gameState?.().remote,
		);
		const gap = seen ? Math.hypot(seen.x - me.x, seen.y - me.y) : Infinity;
		check(`${label}: ${who} where they stand`, gap <= AGREE_PX, `${gap}px`);
	}
	const url = new URL(host.url());
	return { a, b, url };
}

async function voteRoom() {
	const room = `next-vote-${run}`;
	const host = await join(room, "Hostess", `&timeLimit=${MATCH_SECONDS}`);
	const guest = await join(room, "Guest", "", true);
	const before = [await state(host), await state(guest)] as const;

	// --- the menu stays short, and the settings are one door down
	await host.keyboard.press("Escape");
	await host.locator(".gd-menu-card").waitFor();
	const rows = await host.locator(".gd-menu-list > .gd-btn").count();
	check("the Esc menu got shorter", rows <= 8, `rows=${rows}`);
	await shot(host, "esc");
	await host.getByRole("button", { name: "Settings", exact: true }).click();
	check(
		"Settings holds Controls, Graphics and Sound",
		(await host.locator(".gd-menu-sublist > .gd-btn").allInnerTexts())
			.length === 3,
	);
	await shot(host, "settings");
	await host.keyboard.press("Escape");

	// --- a crowd vote
	await openNext(guest);
	check(
		"a guest cannot choose",
		(await guest.getByRole("button", { name: "Crowd votes" }).count()) === 0,
	);
	await openNext(host);
	await shot(host, "host-picks");
	await host.getByRole("button", { name: "Crowd votes" }).click();
	await host.locator(".gd-ballot").waitFor();
	await host.getByRole("button", { name: "Frostpeak", exact: true }).click();
	await host.locator(".gd-ballot-row", { hasText: "Frostpeak" }).click();
	await host.waitForTimeout(500);
	await shot(host, "crowd-votes");
	await guest.locator(".gd-ballot").waitFor();
	await shot(guest, "guest-ballot");
	await host.keyboard.press("Escape");
	await guest.keyboard.press("Escape");

	await phase(host, "over");
	await host.locator(".gd-podium-card .gd-ballot").waitFor({ timeout: 45_000 });
	await guest
		.locator(".gd-podium-card .gd-ballot-row", { hasText: "Frostpeak" })
		.click();
	await host.waitForTimeout(500);
	check(
		"the podium counts both votes",
		(await host
			.locator(".gd-ballot-row", { hasText: "Frostpeak" })
			.locator(".gd-ballot-count")
			.innerText()) === "2",
	);
	await shot(host, "podium-vote");
	await shot(guest, "podium-vote-phone");
	await phase(host, "live");
	await host.waitForTimeout(1500);

	const voted = await settled("vote", [host, guest], before, "ffa", 1);
	check(
		"vote: the address bar follows",
		voted.url.searchParams.get("map") === "frostpeak",
		voted.url.search,
	);
	await shot(host, "frostpeak");
}

async function pickRoom() {
	const room = `next-pick-${run}`;
	const host = await join(room, "Hostess", `&timeLimit=${MATCH_SECONDS}`);
	const guest = await join(room, "Guest");
	const before = [await state(host), await state(guest)] as const;
	// --- the host's pick, into a team mode
	await openNext(host);
	await host.getByRole("button", { name: "Meadow Run" }).last().click();
	await host.waitForTimeout(300);
	await host.keyboard.press("Escape");
	await phase(host, "over");
	await host.locator(".gd-podium-card").waitFor({ timeout: 45_000 });
	check(
		"the podium names the pick",
		(await host.locator(".gd-next-head").innerText()).includes(
			"Team deathmatch, Meadow Run",
		),
	);
	await shot(host, "podium-pick");
	await phase(host, "live");
	await host.waitForTimeout(1500);
	const picked = await settled("pick", [host, guest], before, "tdm", 3);
	check(
		"pick: the two sides are dealt",
		picked.a.team !== null &&
			picked.b.team !== null &&
			picked.a.team !== picked.b.team,
		`${picked.a.team} v ${picked.b.team}`,
	);
	await shot(host, "meadow-tdm");
}

await Promise.all([voteRoom(), pickRoom()]);
await browser.close();
console.log(failures === 0 ? "\nPASS" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
