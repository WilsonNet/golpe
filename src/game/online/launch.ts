/**
 * The launch URL: one source of truth for how a match is asked for.
 *
 * Every way the game is started — typed URL, shared link, or the main menu —
 * ends as a query string, and this module is the only place that query string
 * is read or written. `Match` parses it at boot, the menu serialises it when
 * a player commits a choice, and the two cannot drift because they share the
 * code. This is also what keeps the URL the *authority*: what the address bar
 * says after the menu commits is exactly the link that would boot that match
 * if it were opened anywhere else.
 *
 * The params mirror the server's `JoinMsg` in intent but are deliberately not
 * the same type — the wire carries the server's decisions back, these are only
 * the requests.
 */

import type { HeroId } from "../simulation/Heroes";
import { isHeroId } from "../simulation/Heroes";
import type { MatchMode } from "../simulation/Teams";
import { parseRegion, parseServerEndpoint } from "./regions";
import { GAME_SERVER_PORT, MAX_PASSWORD_LENGTH } from "./types";

/** A match the URL can ask for. `undefined` means "not asked". */
export interface LaunchParams {
	/** Which room to join, or null to make a new one. */
	room: string | null;
	/**
	 * `?server=host[:port]` — the exact game server to dial.
	 *
	 * Client-side server selection: the raw validated value, or null for the
	 * page's own host. A region never moves a match by itself — only a server
	 * names an address — so this is what a shared cross-region link carries.
	 */
	server: string | null;
	/**
	 * `?region=sa` — the server browser's filter hint.
	 *
	 * Deliberately not an address and not a boot key: it says which region's
	 * rooms the browser shows first, never where the match runs. The menu
	 * commits a region choice as `?server=`, which is what boots.
	 */
	region: string | null;
	/** `?ai=true` — this client's fighter is brain-driven. */
	ai: boolean;
	/** The vestigial `?online=` — kept so older links keep their meaning. */
	online: boolean;
	/** `?offline=true` — the escape hatch that bypasses the server. */
	offline: boolean;
	/** `?training=true` (or `?training-room=true`) — the practice room. */
	training: boolean;
	/**
	 * `?tutorial=true` — the guided course, played *in* the practice room.
	 *
	 * A tutorial is a training room with a director in front of it: the same
	 * server dummy, the same netcode, and a lesson script that reconfigures the
	 * dummy between objectives. `Match` therefore treats it as `training` too —
	 * this flag only says who is driving. See specs/tutorial.md.
	 */
	tutorial: boolean;
	/**
	 * `?hero=lia|anands|jeffs` — the hero this client's own fighter plays.
	 *
	 * Per-client, unlike the room properties: the menu's hero select writes it
	 * into the boot URL, a shared room link does not carry it, and a joiner who
	 * clicks a bare room link plays whatever the menu last picked.
	 */
	hero: HeroId | null;
	/**
	 * `?botHero=lia|anands` — the hero every bot in a freshly created room
	 * plays. Creator-only, and a probe's flag: a room full of one hero is how
	 * the dagger is measured at sixteen fighters. Absent means random per bot.
	 */
	botHero: HeroId | null;
	/** `?bots=N` — opponents to seat. `0` is a legitimate answer: an empty room. */
	bots: number | undefined;
	/** `?fill=N` — keep the room at N fighters, bots as ballast. */
	fill: number | undefined;
	/** `?scoreLimit=N` — frags to win, rounds to win in a team match. */
	scoreLimit: number | undefined;
	/** `?timeLimit=S`, in seconds. */
	timeLimitSec: number | undefined;
	/** `?ultCharge=N` — the charge every fighter starts with, 0..100. */
	ultCharge: number | undefined;
	/**
	 * `?mode=tdm` (or `?mode=team`) / `?mode=5cp` — the ruleset. Null means the
	 * free-for-all was not asked for, which is different from asking for it by
	 * name.
	 */
	mode: MatchMode | null;
	/** `?freezeTime=S` — a team round's countdown, in seconds. */
	freezeTime: number | undefined;
	/**
	 * `?capTime=S` — the middle point's capture time in a control match, in
	 * seconds. The practice-room flag the probe shortens a round with.
	 */
	capTime: number | undefined;
	/** `?screen=N` — how many 800px screens wide the arena is, 1..8. */
	screens: number | undefined;
	/**
	 * `?map=<id>` — an authored map: a slug from the repo's `maps/` library, or
	 * `draft` for the map maker's play-test slot. Creator-only like `screen`;
	 * the client resolves it to a spec and the server builds the room from it.
	 */
	map: string | null;
	/**
	 * `?password=<text>` — the room's password.
	 *
	 * Two roles in one parameter, decided by whether the room exists yet: the
	 * creator's is the door the room is created with (and makes it unlisted),
	 * and everybody after carries the key to get in. `null` means no password
	 * was asked for.
	 */
	password: string | null;
	/**
	 * `?private=true` — an unlisted room.
	 *
	 * Creator-only, like the other room properties: it stays out of quick match
	 * and any future server listing, but the link remains the whole invitation.
	 * A passworded room is unlisted whether this is set or not.
	 */
	isPrivate: boolean;
	/**
	 * `?autoBalance=true` — opt-in team auto-balance (humans with humans, bots
	 * with bots). Creator-only at launch; togglable mid-match by any admin.
	 */
	autoBalance: boolean;
	/**
	 * `?waiting=true` — start in a waiting room instead of straight into the
	 * fight. Creator-only, like the other room properties: everyone gathers,
	 * edits their name and hero, and the host changes the rules and starts the
	 * match when the room is ready.
	 */
	waiting: boolean;
}

/**
 * The keys that select a match. Their *presence* — even a nonsensical value —
 * is the signal to boot straight into the game rather than show the menu: a
 * URL someone was sent, saved or typed with one of these is a URL with intent,
 * and every probe and diagnostic runs exactly this way. `online` is absent on
 * purpose: it is vestigial, and a bare `?online=true` is just the old spelling
 * of the bare URL, which is the menu's own page.
 *
 * `hero` is in the set, which has one consequence worth naming: a bare
 * `?hero=anands` boots straight into a match, exactly like `?ai=true` does.
 * That is the point — the menu writes `hero` alongside the rest of the launch
 * request, and a probe that wants a dagger needs no ceremony to get one.
 *
 * `region` is absent on purpose, like `online`: it is a browser filter hint,
 * not an address, so `?region=eu` alone shows the menu with EU first rather
 * than booting a match on a server nobody named. `?server=` is the key that
 * boots across regions.
 */
const LAUNCH_KEYS = [
	"room",
	"server",
	"ai",
	"offline",
	"training",
	"training-room",
	"tutorial",
	"hero",
	"bots",
	"fill",
	"scoreLimit",
	"timeLimit",
	"ultCharge",
	"mode",
	"freezeTime",
	"capTime",
	"screen",
	"map",
	"password",
	"private",
	"autoBalance",
	"waiting",
] as const;

const LAUNCH_KEY_SET = new Set<string>(LAUNCH_KEYS);

/**
 * True when the URL carries no match intent, so the root menu should show.
 *
 * The root URL *is* a match — an empty new room — but it is also the page a
 * stranger lands on, and a page that silently seats them in an empty arena
 * answers none of their questions. The rule is purely structural: any launch
 * key present means the person (or script) that built this URL knew what they
 * were asking for, so the game boots without ceremony. Nothing here reads a
 * value, so `?ai=false` boots exactly like `?ai=true` — explicit is explicit.
 */
export function isMenuShape(search: string): boolean {
	const params = new URLSearchParams(search);
	for (const key of LAUNCH_KEY_SET) {
		if (params.get(key) !== null) return false;
	}
	return true;
}

/** A positive integer URL parameter, or undefined when absent or nonsense. */
function numberParam(params: URLSearchParams, key: string): number | undefined {
	const raw = params.get(key);
	if (raw === null) return undefined;
	const n = Number.parseInt(raw, 10);
	return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Like `numberParam`, but zero is a legitimate answer. */
function countParam(params: URLSearchParams, key: string): number | undefined {
	const raw = params.get(key);
	if (raw === null) return undefined;
	const n = Number.parseInt(raw, 10);
	return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Read the launch request out of a query string. */
export function parseLaunchParams(search: string): LaunchParams {
	const params = new URLSearchParams(search);
	return {
		room: params.get("room"),
		server: parseServerParam(params.get("server")),
		region: parseRegion(params.get("region")),
		ai: params.get("ai") === "true",
		online: params.get("online") === "true",
		offline: params.get("offline") === "true",
		training:
			params.get("training") === "true" ||
			params.get("training-room") === "true",
		tutorial: params.get("tutorial") === "true",
		hero: (() => {
			const raw = params.get("hero");
			return isHeroId(raw) ? raw : null;
		})(),
		botHero: (() => {
			const raw = params.get("botHero");
			return isHeroId(raw) ? raw : null;
		})(),
		bots: countParam(params, "bots"),
		fill: numberParam(params, "fill"),
		scoreLimit: numberParam(params, "scoreLimit"),
		timeLimitSec: numberParam(params, "timeLimit"),
		ultCharge: countParam(params, "ultCharge"),
		mode: parseMode(params.get("mode")),
		freezeTime: countParam(params, "freezeTime"),
		capTime: numberParam(params, "capTime"),
		screens: numberParam(params, "screen"),
		map: parseMapParam(params.get("map")),
		password: parsePassword(params.get("password")),
		isPrivate: params.get("private") === "true",
		autoBalance: params.get("autoBalance") === "true",
		waiting: params.get("waiting") === "true",
	};
}

/** A map slug: what `maps/<id>/` may be called, and what `?map=` may name. */
const MAP_ID_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** The map a URL names, or null when it names none (or nonsense). */
function parseMapParam(raw: string | null): string | null {
	if (raw === null) return null;
	const id = raw.trim().toLowerCase();
	return MAP_ID_RE.test(id) ? id : null;
}

/**
 * The game server a URL names, or null when it names none.
 *
 * Round-trips exactly: what parses must serialise back to the same string, so
 * a validated endpoint is re-emitted in canonical `host` / `host:port` form
 * rather than echoing the raw text.
 */
function parseServerParam(raw: string | null): string | null {
	if (raw === null) return null;
	const endpoint = parseServerEndpoint(raw);
	if (!endpoint) return null;
	return endpoint.port === GAME_SERVER_PORT
		? endpoint.host
		: `${endpoint.host}:${endpoint.port}`;
}

/**
 * The password a URL carries, or null when it carries none.
 *
 * Trimmed and capped exactly as the server caps what it stores, so a shared
 * link can never ask for a password the room it meets cannot hold — the two
 * ends of the wire read the same `MAX_PASSWORD_LENGTH`.
 */
function parsePassword(raw: string | null): string | null {
	if (raw === null) return null;
	const trimmed = raw.trim();
	if (trimmed.length === 0) return null;
	return trimmed.slice(0, MAX_PASSWORD_LENGTH);
}

/**
 * The ruleset a URL asked for, or null when it did not say.
 *
 * Anything unrecognised is treated the way the server treats it — as a
 * deathmatch — but only `ffa` asked by name survives as a value: a nonsense
 * mode is a typo, not a request.
 */
function parseMode(raw: string | null): MatchMode | null {
	if (raw === "tdm" || raw === "team") return "tdm";
	if (raw === "5cp" || raw === "cp" || raw === "control") return "5cp";
	if (raw === "ffa") return "ffa";
	return null;
}

/**
 * Write a launch request back out as a query string.
 *
 * Only what was actually asked for is written: an absent optional is left
 * absent, so the URL says exactly as much as the person who built it decided.
 */
export function serializeLaunchParams(params: LaunchParams): string {
	const url = new URLSearchParams();
	if (params.room !== null) url.set("room", params.room);
	if (params.server !== null) url.set("server", params.server);
	if (params.region !== null) url.set("region", params.region);
	if (params.ai) url.set("ai", "true");
	if (params.online) url.set("online", "true");
	if (params.offline) url.set("offline", "true");
	if (params.training) url.set("training", "true");
	if (params.tutorial) url.set("tutorial", "true");
	if (params.hero !== null) url.set("hero", params.hero);
	if (params.botHero !== null) url.set("botHero", params.botHero);
	if (params.bots !== undefined) url.set("bots", String(params.bots));
	if (params.fill !== undefined) url.set("fill", String(params.fill));
	if (params.scoreLimit !== undefined)
		url.set("scoreLimit", String(params.scoreLimit));
	if (params.timeLimitSec !== undefined)
		url.set("timeLimit", String(params.timeLimitSec));
	if (params.ultCharge !== undefined)
		url.set("ultCharge", String(params.ultCharge));
	if (params.mode !== null) url.set("mode", params.mode);
	if (params.freezeTime !== undefined)
		url.set("freezeTime", String(params.freezeTime));
	if (params.capTime !== undefined) url.set("capTime", String(params.capTime));
	if (params.screens !== undefined) url.set("screen", String(params.screens));
	if (params.map !== null) url.set("map", params.map);
	if (params.password !== null) url.set("password", params.password);
	if (params.isPrivate) url.set("private", "true");
	if (params.autoBalance) url.set("autoBalance", "true");
	if (params.waiting) url.set("waiting", "true");
	return url.toString();
}
