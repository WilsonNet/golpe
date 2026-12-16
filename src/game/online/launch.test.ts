/**
 * The launch URL must be lossless in both directions: whatever the menu
 * serialises must parse back to the same request, and whatever a hand-written
 * link asks for must be read exactly as `Match` used to read it. A parse that
 * silently drops a field would ship a menu that commits a match the player did
 * not configure.
 *
 * The parser's edge cases stay as examples — `?ai=false`, `?bots=garbage` and
 * the `team`/`training-room` spellings are deliberate behaviours worth pinning.
 * The *round trip* is a property: any well-formed request serialises and parses
 * back to itself, swept over generated params by fast-check.
 */

import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { HERO_IDS } from "../simulation/Heroes";
import {
	isMenuShape,
	type LaunchParams,
	parseLaunchParams,
	serializeLaunchParams,
} from "./launch";

/** The empty request: nothing asked for. */
const NOTHING: LaunchParams = {
	room: null,
	server: null,
	region: null,
	ai: false,
	online: false,
	offline: false,
	hero: null,
	botHero: null,
	training: false,
	tutorial: false,
	bots: undefined,
	fill: undefined,
	scoreLimit: undefined,
	timeLimitSec: undefined,
	ultCharge: undefined,
	mode: null,
	freezeTime: undefined,
	capTime: undefined,
	screens: undefined,
	map: null,
	password: null,
	isPrivate: false,
	autoBalance: false,
	waiting: false,
};

/** A room id — the kind of string the menu and shared links actually produce. */
const roomArb = fc.oneof(
	fc.constant(null),
	fc.string({ minLength: 1, maxLength: 64 }),
);

/** A hero id, or null when not asked for. */
const heroArb = fc.oneof(fc.constant(null), fc.constantFrom(...HERO_IDS));

/** A `?server=` value in canonical form: a host, or a host with a port. */
const serverArb = fc.oneof(
	fc.constant(null),
	fc.domain().map((host) => host.toLowerCase()),
	fc
		.tuple(
			fc.domain().map((host) => host.toLowerCase()),
			fc.integer({ min: 1, max: 65535 }).filter((port) => port !== 9208),
		)
		.map(([host, port]) => `${host}:${port}`),
);

/** A `?region=` value, or null when not asked for. */
const regionArb = fc.oneof(
	fc.constant(null),
	fc.constantFrom("sa", "us-east", "eu", "local"),
);

/** `?mode=` — `null` (deathmatch by default) or an explicit name. */
const modeArb = fc.oneof(
	fc.constant(null),
	fc.constantFrom("ffa" as const, "tdm" as const, "5cp" as const),
);

/**
 * A password the round trip can carry: printable, no surrounding whitespace
 * (the parser trims, deliberately), and within the server's cap. URL encoding
 * survives any of these characters, so the trip tests the parser, not the
 * encoder.
 */
const passwordArb = fc.oneof(
	fc.constant(null),
	fc
		.array(
			fc.integer({ min: 0x21, max: 0x7e }).map((c) => String.fromCharCode(c)),
			{ minLength: 1, maxLength: 64 },
		)
		.map((cs) => cs.join("")),
);

/**
 * A well-formed `LaunchParams`: every field at a value the serialiser can write
 * and the parser can read back exactly. The counts that allow zero (`bots`,
 * `ultCharge`, `freezeTime`) come from non-negative integers; the positive
 * counts (`fill`, `scoreLimit`, `timeLimit`, `screen`) from positive ones.
 */
/**
 * An optional numeric field — `undefined` when not asked, which is what the
 * serialiser's `!== undefined` guard keys on. (`fc.option` yields `null`, so
 * it is mapped to `undefined` to match the type.)
 */
const optNum = (a: fc.Arbitrary<number>) =>
	fc.option(a).map((v) => v ?? undefined);

const validParams: fc.Arbitrary<LaunchParams> = fc.record({
	room: roomArb,
	server: serverArb,
	region: regionArb,
	ai: fc.boolean(),
	online: fc.boolean(),
	offline: fc.boolean(),
	training: fc.boolean(),
	tutorial: fc.boolean(),
	hero: heroArb,
	botHero: heroArb,
	bots: optNum(fc.nat({ max: 32 })),
	fill: optNum(fc.integer({ min: 1, max: 32 })),
	scoreLimit: optNum(fc.integer({ min: 1, max: 999 })),
	timeLimitSec: optNum(fc.integer({ min: 1, max: 3600 })),
	ultCharge: optNum(fc.nat({ max: 100 })),
	mode: modeArb,
	freezeTime: optNum(fc.nat({ max: 60 })),
	capTime: optNum(fc.integer({ min: 1, max: 30 })),
	screens: optNum(fc.integer({ min: 1, max: 8 })),
	map: fc.option(fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,47}$/), {
		nil: null,
	}),
	password: passwordArb,
	isPrivate: fc.boolean(),
	autoBalance: fc.boolean(),
	waiting: fc.boolean(),
});

describe("parseLaunchParams", () => {
	it("reads nothing from an empty search", () => {
		expect(parseLaunchParams("")).toEqual(NOTHING);
	});

	it("reads every field from a full link", () => {
		const parsed = parseLaunchParams(
			"?room=abc-123&server=sa.golpe.gg&region=sa&ai=true&online=true&offline=true&training=true&tutorial=true&hero=anands&botHero=lia&bots=3&fill=8&scoreLimit=9&timeLimit=120&ultCharge=50&mode=tdm&freezeTime=2&capTime=5&screen=4&map=castle-keep&password=hunter2&private=true&autoBalance=true&waiting=true",
		);
		expect(parsed).toEqual({
			room: "abc-123",
			server: "sa.golpe.gg",
			region: "sa",
			ai: true,
			online: true,
			offline: true,
			training: true,
			tutorial: true,
			hero: "anands",
			botHero: "lia",
			bots: 3,
			fill: 8,
			scoreLimit: 9,
			timeLimitSec: 120,
			ultCharge: 50,
			mode: "tdm",
			freezeTime: 2,
			capTime: 5,
			screens: 4,
			map: "castle-keep",
			password: "hunter2",
			isPrivate: true,
			autoBalance: true,
			waiting: true,
		});
	});

	it("accepts both spellings of the training room", () => {
		expect(parseLaunchParams("?training-room=true").training).toBe(true);
	});

	it("reads the tutorial as its own request, not as the practice room", () => {
		// The tutorial is *played* in a training room, but the URL keeps them
		// apart: `Match` is what decides one implies the other, and a link that
		// said `training=true` would boot the scriptable dummy's menu instead of
		// the course.
		const parsed = parseLaunchParams("?tutorial=true");
		expect(parsed.tutorial).toBe(true);
		expect(parsed.training).toBe(false);
	});

	it("accepts `team` as the team mode, like Match always did", () => {
		expect(parseLaunchParams("?mode=team").mode).toBe("tdm");
	});

	it("accepts the control-point spellings", () => {
		expect(parseLaunchParams("?mode=5cp").mode).toBe("5cp");
		expect(parseLaunchParams("?mode=cp").mode).toBe("5cp");
		expect(parseLaunchParams("?mode=control").mode).toBe("5cp");
	});

	it("treats a false flag as absent", () => {
		expect(parseLaunchParams("?ai=false").ai).toBe(false);
		expect(parseLaunchParams("?training=false").training).toBe(false);
	});

	it("keeps zero as a legitimate answer for the counts that allow it", () => {
		// `bots=0` is an empty room and `freezeTime=0` is "start fighting" — the
		// two values the positive-integer parser must not eat.
		expect(parseLaunchParams("?bots=0").bots).toBe(0);
		expect(parseLaunchParams("?ultCharge=0").ultCharge).toBe(0);
		expect(parseLaunchParams("?freezeTime=0").freezeTime).toBe(0);
		expect(parseLaunchParams("?bots=garbage").bots).toBeUndefined();
	});

	it("reads a full 32-fighter party request", () => {
		expect(parseLaunchParams("?bots=31").bots).toBe(31);
		expect(parseLaunchParams("?fill=32").fill).toBe(32);
	});

	it("drops nonsense from the positive-integer fields", () => {
		expect(parseLaunchParams("?scoreLimit=abc").scoreLimit).toBeUndefined();
		expect(parseLaunchParams("?timeLimit=-5").timeLimitSec).toBeUndefined();
		expect(parseLaunchParams("?fill=0").fill).toBeUndefined();
		expect(parseLaunchParams("?screen=0").screens).toBeUndefined();
	});

	it("reads a blank password as no password at all", () => {
		expect(parseLaunchParams("?password=").password).toBeNull();
		expect(parseLaunchParams("?password=%20%20").password).toBeNull();
	});

	it("trims and caps the password exactly as the server does", () => {
		expect(parseLaunchParams("?password=%20%20abc%20%20").password).toBe("abc");
		const long = "a".repeat(200);
		expect(parseLaunchParams(`?password=${long}`).password).toBe(
			"a".repeat(64),
		);
	});

	it("treats a false private, autoBalance or waiting flag as absent", () => {
		expect(parseLaunchParams("?private=false").isPrivate).toBe(false);
		expect(parseLaunchParams("?private=true").isPrivate).toBe(true);
		expect(parseLaunchParams("?autoBalance=false").autoBalance).toBe(false);
		expect(parseLaunchParams("?autoBalance=true").autoBalance).toBe(true);
		expect(parseLaunchParams("?waiting=false").waiting).toBe(false);
		expect(parseLaunchParams("?waiting=true").waiting).toBe(true);
	});

	it("reads the addressed server, canonically", () => {
		expect(parseLaunchParams("?server=sa.golpe.gg").server).toBe("sa.golpe.gg");
		expect(parseLaunchParams("?server=sa.golpe.gg%3A9209").server).toBe(
			"sa.golpe.gg:9209",
		);
		// The default port is not an address worth writing down.
		expect(parseLaunchParams("?server=sa.golpe.gg%3A9208").server).toBe(
			"sa.golpe.gg",
		);
		expect(parseLaunchParams("?server=http://x").server).toBeNull();
	});

	it("reads the region as a hint, never as a boot", () => {
		expect(parseLaunchParams("?region=eu").region).toBe("eu");
		expect(parseLaunchParams("?region=eu").server).toBeNull();
		expect(isMenuShape("?region=eu")).toBe(true);
	});
});

describe("isMenuShape", () => {
	it("shows the menu for the bare URL", () => {
		expect(isMenuShape("")).toBe(true);
	});

	it("shows the menu for the vestigial online flag alone", () => {
		expect(isMenuShape("?online=true")).toBe(true);
		expect(isMenuShape("?online=false")).toBe(true);
	});

	it("shows the menu for irrelevant parameters", () => {
		expect(isMenuShape("?utm_source=link")).toBe(true);
	});

	it("boots when any launch key is present, whatever its value", () => {
		// Mirrors `LAUNCH_KEYS`; `botHero` is deliberately absent there (it only
		// means anything beside a match request).
		for (const key of [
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
			"password",
			"private",
			"autoBalance",
			"waiting",
		]) {
			expect(isMenuShape(`?${key}=x`), key).toBe(false);
		}
		expect(isMenuShape("?ai=false")).toBe(false);
		expect(isMenuShape("?bots=0")).toBe(false);
	});
});

describe("serialize → parse round trip", () => {
	test.prop([validParams])("keeps every field stable", (request) => {
		// A menu that serialises a request and a boot that parses it must agree
		// on every field — a lossy trip here ships a match the player did not
		// configure. fast-check sweeps the whole field space and shrinks a
		// failure to the smallest request that loses data.
		expect(parseLaunchParams(serializeLaunchParams(request))).toEqual(request);
	});

	it("writes only what was asked for", () => {
		expect(serializeLaunchParams(NOTHING)).toBe("");
		expect(
			serializeLaunchParams({
				...NOTHING,
				bots: 1,
				mode: "tdm",
				freezeTime: 4,
				screens: 3,
			}),
		).toBe("bots=1&mode=tdm&freezeTime=4&screen=3");
	});

	it("does not round-trip an explicit ffa into a boot-shaped link", () => {
		const request = { ...NOTHING, mode: "ffa" as const };
		const serialised = serializeLaunchParams(request);
		expect(serialised).toBe("mode=ffa");
		expect(isMenuShape(serialised)).toBe(false);
		expect(parseLaunchParams(serialised).mode).toBe("ffa");
	});
});
