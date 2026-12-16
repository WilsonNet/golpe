import type { Page } from "playwright";
import type { RosterEntry, RoomConfigMsg } from "../src/game/online/types";
import type { MatchStateSnapshot } from "../src/types/global";
import { launchBrowser } from "./browser";

/**
 * Online feedback-loop probe for the opt-in waiting room:
 * - Host a match has a "Waiting room" checkbox, off by default; ticking it
 *   commits `?waiting=true` and boots into the lobby instead of the fight.
 * - The lobby shows every player, lets everyone rename, pick a hero and mark
 *   themselves ready; the server de-duplicates names.
 * - Only the host edits the rules; every change reaches every client — mode,
 *   map, arena width, bots, limits, freezetime, ult charge — and the arena
 *   rebuilds to match.
 * - A waiting room stays out of `/rooms`; the host starts the match, the lobby
 *   disappears on both clients, the match clock runs and input moves fighters.
 *
 *   tsx scripts/waiting-room-probe.ts
 */

const BASE = process.env.GOLPE_URL ?? "http://localhost:8084";
const ROOMS_URL = process.env.GOLPE_SERVER
	? `${process.env.GOLPE_SERVER.replace(/\/$/, "")}/rooms`
	: `http://${new URL(BASE).hostname}:9208/rooms`;

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
	console.log(`${ok ? "OK  " : "FAIL"} ${label.padEnd(52)} ${detail}`);
	if (!ok) failures++;
}

async function makeContext(
	browser: Awaited<ReturnType<typeof launchBrowser>>,
	name: string,
	viewport = { width: 1280, height: 900 },
) {
	const ctx = await browser.newContext({ viewport });
	await ctx.addInitScript((stored: string) => {
		localStorage.setItem("golpe.tutorialPromptDismissed", "1");
		localStorage.setItem("golpe.playerName", stored);
	}, name);
	return ctx;
}

interface ProbeState {
	match: MatchStateSnapshot | null;
	roster: RosterEntry[];
}

async function readState(page: Page): Promise<ProbeState> {
	return page.evaluate(() => ({
		match: window.__matchState?.() ?? null,
		roster: window.__rosterState?.() ?? [],
	}));
}

async function waitFor(
	page: Page,
	pred: (s: ProbeState) => boolean,
	timeoutMs = 12000,
): Promise<ProbeState> {
	const deadline = Date.now() + timeoutMs;
	let last = await readState(page);
	while (Date.now() < deadline) {
		last = await readState(page);
		if (pred(last)) return last;
		await page.waitForTimeout(100);
	}
	return last;
}

function configOf(s: ProbeState): RoomConfigMsg | null {
	return s.match?.config ?? null;
}

const browser = await launchBrowser();
const errors: string[] = [];

try {
	// --- 1. Host a match: opt-in checkbox and commit -------------------------
	const hostCtx = await makeContext(browser, "WaitHost");
	const host = await hostCtx.newPage();
	host.on("pageerror", (e) => errors.push(`host: ${e.message}`));
	await host.goto(`${BASE}/?mute=1`);
	await host.waitForSelector(".gd-menu-page", { timeout: 10000 });
	await host
		.locator(".gd-play-item-compact", { hasText: "Host a match" })
		.click();
	await host.waitForSelector("#gd-waiting-room", { timeout: 5000 });
	check(
		"Host form offers an opt-in Waiting room toggle",
		(await host.locator("#gd-waiting-room").count()) === 1 &&
			!(await host.locator("#gd-waiting-room").isChecked()),
	);
	const beforeSummary = (await host.textContent(".gd-summary")) ?? "";
	check(
		"waiting room is off by default in the summary",
		!beforeSummary.includes("waiting room"),
		beforeSummary.trim(),
	);
	await host.check("#gd-waiting-room");
	const withWaiting = (await host.textContent(".gd-summary")) ?? "";
	check(
		"ticking waiting room shows in the summary",
		withWaiting.includes("waiting room"),
		withWaiting.trim(),
	);
	await host.getByRole("button", { name: "Create match" }).click();
	await host.waitForSelector(".gm-wait-page", { timeout: 20000 });
	const hostUrl = new URL(host.url());
	const hostParams = hostUrl.searchParams;
	check(
		"host commit puts waiting=true and room in the URL",
		hostParams.get("waiting") === "true" &&
			hostParams.get("room") !== null,
		host.url(),
	);
	const roomId = hostParams.get("room") ?? "";
	const hostInitial = await waitFor(
		host,
		(s) =>
			s.match?.phase === "waiting" &&
			s.match.config?.waiting === true &&
			s.roster.filter((r) => !r.bot).length === 1,
	);
	check(
		"host boots into the waiting room, not the fight",
		hostInitial.match?.phase === "waiting" &&
			hostInitial.match.config?.waiting === true &&
			hostInitial.match.config?.mode === "ffa",
	);
	check(
		"host sees the start slab, name field, hero picker and rules",
		(await host.locator(".gm-wait-start").count()) === 1 &&
			(await host.locator("#gm-wait-name").count()) === 1 &&
			(await host.locator(".gm-wait-heroes .gd-hero-chip").count()) === 4 &&
			(await host.locator("#gd-bots").count()) === 1,
	);
	check(
		"host card starts with the host seated and not ready",
		(await host.locator(".gm-wait-player").count()) === 1 &&
			hostInitial.roster[0]?.name === "WaitHost" &&
			hostInitial.roster[0]?.ready === false,
	);

	// A waiting room is gathered by link, never served to quick match.
	const roomsWhileWaiting = await fetch(ROOMS_URL)
		.then((r) => r.json())
		.then((d: { rooms?: { id?: string }[] }) => d.rooms ?? []);
	check(
		"waiting room stays out of /rooms",
		!roomsWhileWaiting.some((r) => r.id === roomId),
		`rooms=${roomsWhileWaiting.length}`,
	);

	// --- 2. Guest joins by the invite link -----------------------------------
	const inviteLink = await host.locator("#gm-wait-link").inputValue();
	check(
		"invite link points at the room",
		inviteLink.includes(`room=${roomId}`),
		inviteLink,
	);
	const guestCtx = await makeContext(browser, "WaitGuest");
	const guest = await guestCtx.newPage();
	guest.on("pageerror", (e) => errors.push(`guest: ${e.message}`));
	await guest.goto(inviteLink);
	await guest.waitForSelector(".gm-wait-page", { timeout: 20000 });
	const both = await waitFor(
		host,
		(s) => s.roster.filter((r) => !r.bot).length === 2,
	);
	const guestState = await waitFor(
		guest,
		(s) => s.roster.filter((r) => !r.bot).length === 2,
	);
	check(
		"both clients see every player in the lobby",
		both.roster.map((r) => r.name).join(",") === "WaitHost,WaitGuest" &&
			guestState.roster.map((r) => r.name).join(",") === "WaitHost,WaitGuest",
		`host=${both.roster.map((r) => r.name).join(",")} guest=${guestState.roster.map((r) => r.name).join(",")}`,
	);
	check(
		"guest sees the read-only rules and no edit controls",
		(await guest.locator("#gd-bots").count()) === 0 &&
			(await guest.locator(".gm-wait-start").count()) === 0 &&
			(await guest.locator(".gm-wait-summary").count()) === 1 &&
			(
				(await guest.textContent(".gm-wait-waiting")) ?? ""
			).includes("Waiting for the host"),
	);

	// --- 3. Everyone can ready up --------------------------------------------
	await guest.locator(".gm-wait-ready").click();
	await waitFor(
		host,
		(s) => s.roster.find((r) => r.name === "WaitGuest")?.ready === true,
	);
	const readyHost = await waitFor(
		host,
		(s) => s.roster.find((r) => r.name === "WaitGuest")?.ready === true,
	);
	check(
		"guest ready reaches the host's card",
		readyHost.roster.find((r) => r.name === "WaitGuest")?.ready === true &&
			(await host.locator(".gm-wait-tag-ready").count()) === 1 &&
			(await host.locator(".gm-wait-sec-head").first().textContent())?.includes(
				"1 of 2 ready",
			) === true,
	);
	await guest.locator(".gm-wait-ready").click();
	const unready = await waitFor(
		host,
		(s) => s.roster.find((r) => r.name === "WaitGuest")?.ready === false,
	);
	check(
		"ready can be taken back",
		unready.roster.find((r) => r.name === "WaitGuest")?.ready === false,
	);
	await guest.locator(".gm-wait-ready").click();
	await waitFor(
		host,
		(s) => s.roster.find((r) => r.name === "WaitGuest")?.ready === true,
	);

	// --- 4. Everyone can change their name (and clashes are resolved) --------
	await guest.fill("#gm-wait-name", "GuestRenamed");
	await guest.getByRole("button", { name: "Save name" }).click();
	const renamed = await waitFor(
		host,
		(s) => s.roster.some((r) => r.name === "GuestRenamed"),
	);
	check(
		"guest rename shows on the host's card",
		renamed.roster.some((r) => r.name === "GuestRenamed"),
	);
	const guestRenamed = await waitFor(
		guest,
		(s) => s.roster.some((r) => r.id === s.match?.myId && r.name === "GuestRenamed"),
	);
	check(
		"guest's own roster and browser name update too",
		guestRenamed.roster.some(
			(r) => r.id === guestRenamed.match?.myId && r.name === "GuestRenamed",
		) &&
			(await guest.evaluate(() => localStorage.getItem("golpe.playerName"))) ===
				"GuestRenamed",
	);
	await guest.waitForFunction(
		() =>
			(document.querySelector(".gm-wait-name-note")?.textContent ?? "").includes(
				"Name saved",
			),
		{ timeout: 5000 },
	);
	await guest.fill("#gm-wait-name", "WaitHost");
	await guest.getByRole("button", { name: "Save name" }).click();
	const deduped = await waitFor(
		guest,
		(s) =>
			s.roster.filter((r) => !r.bot).some((r) => r.name === "WaitHost2"),
	);
	const guestName =
		deduped.roster.find((r) => !r.bot && r.name !== "WaitHost")?.name ?? "";
	check(
		"a taken name comes back with a numeric suffix",
		guestName === "WaitHost2" &&
			(await guest.locator(".gm-wait-name-note").textContent())?.includes(
				"taken",
			) === true,
		`name=${guestName}`,
	);
	await guest.fill("#gm-wait-name", "GuestRenamed");
	await guest.getByRole("button", { name: "Save name" }).click();
	await waitFor(
		host,
		(s) => s.roster.some((r) => r.name === "GuestRenamed"),
	);

	// --- 5. Everyone can pick a hero -----------------------------------------
	await guest
		.locator(".gm-wait-heroes .gd-hero-chip", { hasText: "Anands" })
		.click();
	const heroPicked = await waitFor(
		host,
		(s) => s.roster.find((r) => r.name === "GuestRenamed")?.hero === "anands",
	);
	await guest.waitForFunction(
		() =>
			document
				.querySelector(".gm-wait-heroes .gd-hero-chip-on .gd-hero-chip-name")
				?.textContent?.includes("Anands") === true,
		{ timeout: 5000 },
	);
	check(
		"guest hero pick reaches the host's card",
		heroPicked.roster.find((r) => r.name === "GuestRenamed")?.hero ===
			"anands" &&
			(await readState(guest)).roster.find((r) => r.name === "GuestRenamed")
				?.hero === "anands",
	);
	await host
		.locator(".gm-wait-settings .gd-chip", { hasText: "Team deathmatch" })
		.click();
	const tdmHost = await waitFor(
		host,
		(s) =>
			configOf(s)?.mode === "tdm" &&
			configOf(s)?.scoreLimit === 15 &&
			configOf(s)?.screens === 3,
	);
	const tdmGuest = await waitFor(
		guest,
		(s) =>
			configOf(s)?.mode === "tdm" &&
			configOf(s)?.scoreLimit === 15 &&
			configOf(s)?.screens === 3,
	);
	check(
		"host mode change reaches guest with team rules",
		tdmHost.match?.mode === "tdm" &&
			tdmGuest.match?.mode === "tdm" &&
			tdmGuest.match?.config?.scoreLimit === 15 &&
			tdmGuest.match?.config?.screens === 3,
	);
	check(
		"the waiting roster gains sides after switching to TDM",
		(
			(await guest.textContent(".gm-wait-roster")) ?? ""
		).includes("AZURE") &&
			((await guest.textContent(".gm-wait-roster")) ?? "").includes(
				"EMBER",
			) &&
			tdmHost.roster.every((r) => r.team === 0 || r.team === 1),
	);
	check(
		"guest settings ticket describes the new rules",
		((await guest.textContent(".gm-wait-summary")) ?? "").includes(
			"Team deathmatch",
		) &&
			((await guest.textContent(".gm-wait-summary")) ?? "").includes(
				"3 screens",
			),
	);

	// --- 6. Host keeps changing rules; guest edits are ignored --------------
	await guest.evaluate(() => window.__sendRoomConfig?.({ mode: "5cp" }));
	await guest.waitForTimeout(350);
	check(
		"a guest cannot change the rules",
		(await readState(guest)).match?.config?.mode === "tdm",
	);
	await host
		.locator(".gm-wait-settings .gd-field:has(#gd-score-limit) .gd-stepper-btn")
		.last()
		.click();
	const scoreGuest = await waitFor(
		guest,
		(s) => configOf(s)?.scoreLimit === 16,
	);
	check(
		"host score edit reaches guest",
		scoreGuest.match?.config?.scoreLimit === 16 &&
			((await guest.textContent(".gm-wait-summary")) ?? "").includes(
				"16 rounds",
			),
	);
	await host
		.locator(".gm-wait-settings .gd-chip", { hasText: "Meadow Run" })
		.click();
	const mapGuest = await waitFor(
		guest,
		(s) =>
			configOf(s)?.map?.meta?.name === "Meadow Run" &&
			configOf(s)?.screens === 3,
	);
	check(
		"host map edit reaches guest and rebuilds the arena",
		mapGuest.match?.config?.map?.meta?.name === "Meadow Run" &&
			mapGuest.match?.worldScreens === 3 &&
			((await guest.textContent(".gm-wait-summary")) ?? "").includes(
				"Meadow Run",
			),
		`map=${mapGuest.match?.config?.map?.meta?.name} screens=${mapGuest.match?.worldScreens}`,
	);
	await host
		.locator(".gm-wait-settings .gd-chip", { hasText: "Deathmatch" })
		.first()
		.click();
	await waitFor(guest, (s) => configOf(s)?.mode === "ffa");
	await host
		.locator(".gm-wait-settings .gd-chip", { hasText: "Frostpeak" })
		.click();
	const frost = await waitFor(
		guest,
		(s) =>
			configOf(s)?.map?.meta?.name === "Frostpeak" &&
			configOf(s)?.screens === 1,
	);
	check(
		"host can switch mode and map again, rebuilding live",
		frost.match?.config?.mode === "ffa" &&
			frost.match?.worldScreens === 1 &&
			((await guest.textContent(".gm-wait-summary")) ?? "").includes(
				"Frostpeak",
			),
		`screens=${frost.match?.worldScreens}`,
	);
	await host
		.locator(".gm-wait-settings .gd-field:has(#gd-bots) .gd-stepper-btn")
		.last()
		.click();
	const withBot = await waitFor(
		guest,
		(s) =>
			configOf(s)?.bots === 1 &&
			s.roster.filter((r) => r.bot).length === 1,
	);
	check(
		"host bot edit seats a bot for everyone",
		configOf(withBot)?.bots === 1 &&
			((await guest.textContent(".gm-wait-roster")) ?? "").includes("BOT ·"),
	);
	await host
		.locator(".gm-wait-settings .gd-field:has(#gd-bots) .gd-stepper-btn")
		.first()
		.click();
	await waitFor(guest, (s) => configOf(s)?.bots === 0);
	// Final match: Team deathmatch on Classic, no freezetime, 5 ult charge.
	await host
		.locator(".gm-wait-settings .gd-chip", { hasText: "Team deathmatch" })
		.click();
	await waitFor(guest, (s) => configOf(s)?.mode === "tdm");
	await host
		.locator(".gm-wait-settings .gd-chip", { hasText: "Classic" })
		.click();
	await waitFor(
		guest,
		(s) => configOf(s)?.map === null && configOf(s)?.screens === 3,
	);
	await host.locator(".gm-wait-settings .gd-advanced-toggle").click();
	await host.waitForSelector("#gd-freeze-time", { timeout: 5000 });
	for (let i = 0; i < 4; i++) {
		await host
			.locator(".gm-wait-settings .gd-field:has(#gd-freeze-time) .gd-stepper-btn")
			.first()
			.click();
		await host.waitForTimeout(60);
	}
	const advanced = await waitFor(
		guest,
		(s) => configOf(s)?.freezeTimeMs === 0,
	);
	await host
		.locator(".gm-wait-settings .gd-field:has(#gd-ult-charge) .gd-stepper-btn")
		.last()
		.click();
	const ult = await waitFor(guest, (s) => configOf(s)?.startUltCharge === 5);
	check(
		"host advanced settings reach guest",
		advanced.match?.config?.freezeTimeMs === 0 &&
			ult.match?.config?.startUltCharge === 5,
		`freeze=${advanced.match?.config?.freezeTimeMs} ult=${ult.match?.config?.startUltCharge}`,
	);

	// --- 7. Host starts the match; both clients go live ----------------------
	check(
		"guest has no way to start the match",
		(await guest.locator(".gm-wait-start").count()) === 0,
	);
	await host.locator(".gm-wait-start").click();
	await host.waitForSelector(".gm-wait-page", { state: "detached", timeout: 15000 });
	await guest.waitForSelector(".gm-wait-page", { state: "detached", timeout: 15000 });
	const liveHost = await waitFor(
		host,
		(s) => s.match?.phase === "live" && s.match.elapsedMs > 150,
	);
	const liveGuest = await waitFor(
		guest,
		(s) => s.match?.phase === "live" && s.match.elapsedMs > 150,
	);
	check(
		"both clients go live when the host starts",
		liveHost.match?.phase === "live" &&
			liveGuest.match?.phase === "live" &&
			liveHost.match?.config?.waiting === false &&
			liveGuest.match?.config?.waiting === false,
		`host=${liveHost.match?.elapsedMs}ms guest=${liveGuest.match?.elapsedMs}ms`,
	);
	check(
		"the match keeps the host's last rules",
		liveGuest.match?.mode === "tdm" &&
			// Choosing Team deathmatch resets the form's rounds-to-win to its default 15.
			liveGuest.match?.config?.scoreLimit === 15 &&
			liveGuest.match?.config?.freezeTimeMs === 0 &&
			liveGuest.match?.config?.startUltCharge === 5 &&
			liveGuest.match?.config?.bots === 0,
		JSON.stringify(liveGuest.match?.config),
	);
	const beforeX = await host.evaluate(() => window.__gameState?.().playerPhys.x ?? 0);
	await host.keyboard.down("KeyD");
	await host.waitForTimeout(350);
	await host.keyboard.up("KeyD");
	const afterX = await host.evaluate(() => window.__gameState?.().playerPhys.x ?? 0);
	check(
		"input drives the local fighter once the match is live",
		afterX > beforeX + 1,
		`x ${beforeX.toFixed(1)} -> ${afterX.toFixed(1)}`,
	);
	check(
		"live roster drops the lobby's ready flags",
		liveHost.roster.filter((r) => !r.bot).length === 2 &&
			liveHost.roster.every((r) => r.ready === undefined),
	);
	check("no page errors in either client", errors.length === 0, errors.join(" | "));

	await hostCtx.close();
	await guestCtx.close();
} finally {
	await browser.close();
}

console.log(
	failures === 0 ? "WAITING ROOM PROBE PASS" : `WAITING ROOM PROBE FAIL (${failures})`,
);
process.exit(failures === 0 ? 0 : 1);
