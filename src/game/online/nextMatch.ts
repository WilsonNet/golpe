/**
 * What a room plays next, as both sides talk about it.
 *
 * The server owns the decision (`server/NextMatch.ts`); this module is the
 * shared vocabulary: the messages, and the one parser a request goes through.
 * A pick is a **key** the server handed out, never a mode plus a map — so a
 * client can only ever name a match the room is able to play.
 */

import type { MatchMode } from "../simulation/Teams.js";

/** One playable match: a ruleset on an arena. */
export interface MatchOption {
	key: string;
	mode: MatchMode;
	/** The arena's name, as the player reads it. */
	arena: string;
	screens: number;
}

/** Who settles the next match: the host and their admins, or a vote. */
export type NextMatchDecider = "host" | "vote";

/** Sent reliably, per client (`mine` differs), whenever anything in it moves. */
export interface NextMatchState {
	decide: NextMatchDecider;
	/** The match being played now. */
	current: string;
	/** What the host queued. Only binding while `decide` is `"host"`. */
	pick: string;
	/** Every match this room can play. */
	options: MatchOption[];
	/** Keys on the ballot, in the order they are printed. */
	ballot: string[];
	/** Votes per ballot key. Keys nobody voted for are absent. */
	votes: Record<string, number>;
	/** This client's own vote. */
	mine: string | null;
	/** Humans in the room: how many votes there could be. */
	voters: number;
}

export type NextMatchRequest =
	| { op: "decide"; by: NextMatchDecider }
	| { op: "pick"; key: string }
	| { op: "ballot"; key: string }
	| { op: "vote"; key: string };

/** A client's request, rebuilt field by field, or null when it is not one. */
export function parseNextMatchRequest(raw: unknown): NextMatchRequest | null {
	const msg = raw as { op?: unknown; by?: unknown; key?: unknown } | null;
	if (msg?.op === "decide") {
		return msg.by === "host" || msg.by === "vote"
			? { op: "decide", by: msg.by }
			: null;
	}
	if (typeof msg?.key !== "string") return null;
	if (msg.op === "pick" || msg.op === "ballot" || msg.op === "vote") {
		return { op: msg.op, key: msg.key };
	}
	return null;
}
