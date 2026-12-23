import { describe, expect, it } from "vitest";
import { parseNextMatchRequest } from "../src/game/online/nextMatch.js";
import { mapScreens } from "../src/game/simulation/Tilemap.js";
import { BALLOT_MAX, BALLOT_MIN } from "../src/tweakables/match.js";
import { mapLibrary } from "./MapLibrary.js";
import { currentMatch, NextMatch, playableMatches } from "./NextMatch.js";

const library = mapLibrary();
const options = playableMatches(library, null, 1);
const ffa = options[0];
if (!ffa) throw new Error("no options");
const make = () => new NextMatch(options, ffa);
const vote = (key: string) => ({ op: "vote", key }) as const;

describe("playableMatches", () => {
	it("reads the repository's maps", () => {
		expect(library.map((m) => m.id)).toContain("frostpeak");
	});

	it("never offers a team match on a map under the team floor", () => {
		const tdm = options.filter((o) => o.mode === "tdm");
		expect(tdm.every((o) => o.screens >= 3)).toBe(true);
		expect(tdm.some((o) => o.map !== null)).toBe(true);
	});

	it("offers the room's own map only when the library lacks it", () => {
		const known = library[0]?.spec;
		if (!known) throw new Error("empty library");
		expect(playableMatches(library, known, 1)).toHaveLength(options.length);
		const own = { ...known, meta: { id: "mine", name: "Mine" } };
		const withOwn = playableMatches(library, own, 1);
		expect(currentMatch(withOwn, "ffa", own)?.arena).toBe("Mine");
		expect(currentMatch(withOwn, "ffa", own)?.screens).toBe(mapScreens(own));
	});
});

describe("NextMatch", () => {
	it("plays the same match again until told otherwise", () => {
		expect(make().settle()).toBe(ffa);
	});

	it("takes a pick from an admin and from nobody else", () => {
		const next = make();
		expect(next.handle({ op: "pick", key: "5cp/line" }, "a", false)).toBe(
			false,
		);
		expect(next.handle({ op: "pick", key: "5cp/line" }, "a", true)).toBe(true);
		expect(next.settle().mode).toBe("5cp");
		// ...and that match is now the one "same again" means.
		expect(next.settle().mode).toBe("5cp");
	});

	it("ignores votes until the crowd is asked, then the most votes win", () => {
		const next = make();
		expect(next.handle(vote("5cp/line"), "a", false)).toBe(false);
		next.handle({ op: "decide", by: "vote" }, "host", true);
		next.handle(vote("ffa/classic"), "a", false);
		next.handle(vote("5cp/line"), "b", false);
		next.handle(vote("5cp/line"), "a", false); // changed their mind
		expect(next.stateFor("a", 2).votes).toEqual({ "5cp/line": 2 });
		expect(next.settle().key).toBe("5cp/line");
		expect(next.stateFor("a", 2).votes).toEqual({});
	});

	it("breaks a tie among the tied, and repeats the match on no votes", () => {
		const next = make();
		next.handle({ op: "decide", by: "vote" }, "host", true);
		expect(next.settle()).toBe(ffa);
		next.handle(vote("ffa/classic"), "a", false);
		next.handle(vote("5cp/line"), "b", false);
		expect(next.settle(() => 0.99).key).toBe("5cp/line");
	});

	it("forgets the vote of somebody who left, or for a removed row", () => {
		const next = make();
		next.handle({ op: "decide", by: "vote" }, "host", true);
		next.handle(vote("5cp/line"), "a", false);
		next.handle(vote("5cp/line"), "b", false);
		next.drop("a");
		expect(next.stateFor("b", 1).votes).toEqual({ "5cp/line": 1 });
		next.handle({ op: "ballot", key: "5cp/line" }, "host", true);
		expect(next.stateFor("b", 1).mine).toBeNull();
	});

	it("keeps the ballot between its floor and its ceiling", () => {
		const next = make();
		for (const o of options) {
			if (!next.stateFor("", 0).ballot.includes(o.key))
				next.handle({ op: "ballot", key: o.key }, "host", true);
		}
		expect(next.stateFor("", 0).ballot.length).toBeLessThanOrEqual(BALLOT_MAX);
		for (const o of options) {
			if (next.stateFor("", 0).ballot.includes(o.key))
				next.handle({ op: "ballot", key: o.key }, "host", true);
		}
		expect(next.stateFor("", 0).ballot).toHaveLength(BALLOT_MIN);
	});
});

describe("parseNextMatchRequest", () => {
	it("rejects anything that is not a request", () => {
		for (const bad of [null, 3, {}, { op: "decide", by: "me" }, { op: "pick" }])
			expect(parseNextMatchRequest(bad)).toBeNull();
	});
});
