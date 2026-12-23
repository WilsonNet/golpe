/**
 * What the room plays next: the Esc menu's page, and the podium's footer.
 *
 * One list does both of the host's jobs. While the host decides, one arena is
 * inked; while the crowd votes, every inked arena is on the ballot. The server
 * hands out the options, so an impossible pairing is never printed and there is
 * nothing here to validate.
 */

import { useEffect, useState } from "react";
import { EventBus } from "../game/EventBus";
import type {
	MatchOption,
	NextMatchRequest,
	NextMatchState,
} from "../game/online/nextMatch";
import type { RosterEntry } from "../game/online/types";
import type { MatchMode } from "../game/simulation/Teams";
import { BALLOT_MAX, BALLOT_MIN } from "../tweakables/match";
import { formatClock, useMatch } from "./useMatch";

const MODES: readonly { mode: MatchMode; label: string }[] = [
	{ mode: "ffa", label: "Deathmatch" },
	{ mode: "tdm", label: "Team deathmatch" },
	{ mode: "5cp", label: "5 control points" },
];

const modeLabel = (mode: MatchMode) =>
	MODES.find((m) => m.mode === mode)?.label ?? mode;

const matchLabel = (o: MatchOption | undefined) =>
	o ? `${modeLabel(o.mode)}, ${o.arena}` : "";

// Cached from load, like the roster: the menu mounts long after the server
// said this, and it is only said again when something changes.
let cached: NextMatchState | null = null;
let cachedRoom = "";
EventBus.on("next-match", ((state: NextMatchState) => {
	cached = state;
}) as never);
// Another room's ballot is not this one's.
EventBus.on("room-id", ((id: string) => {
	if (id !== cachedRoom) cached = null;
	cachedRoom = id;
}) as never);

export function useNextMatch(): NextMatchState | null {
	const [state, setState] = useState(() => cached);
	useEffect(
		() =>
			EventBus.on("next-match", ((next: NextMatchState) =>
				setState(next)) as never),
		[],
	);
	return state;
}

const send = (request: NextMatchRequest) =>
	EventBus.emit("next-match-request", request);

const find = (state: NextMatchState, key: string) =>
	state.options.find((o) => o.key === key);

const votesCast = (state: NextMatchState) =>
	Object.values(state.votes).reduce((sum, n) => sum + n, 0);

/** The Esc menu row's right-hand side: the answer, before opening the page. */
export function nextMatchSummary(state: NextMatchState): string {
	if (state.decide === "vote") return "Crowd votes";
	return state.pick === state.current
		? "Same again"
		: matchLabel(find(state, state.pick));
}

function Ballot({ state }: { state: NextMatchState }) {
	return (
		<div className="gd-ballot">
			{state.ballot.map((key) => {
				const option = find(state, key);
				if (!option) return null;
				const votes = state.votes[key] ?? 0;
				const share = state.voters > 0 ? votes / state.voters : 0;
				const mine = state.mine === key;
				return (
					<button
						key={key}
						type="button"
						className="gd-ballot-row"
						aria-pressed={mine}
						style={{ backgroundSize: `${Math.min(1, share) * 100}% 100%` }}
						onClick={() => send({ op: "vote", key })}
					>
						<span className="gd-ballot-name">
							{option.arena}
							<span className="gd-ballot-mode">
								{modeLabel(option.mode)}
								{key === state.current ? ", same again" : ""}
							</span>
						</span>
						{mine ? <span className="gd-ballot-mine">Your vote</span> : null}
						<span className="gd-ballot-count">{votes}</span>
					</button>
				);
			})}
		</div>
	);
}

export function NextMatchView({
	roster,
	onBack,
}: {
	roster: readonly RosterEntry[];
	onBack: () => void;
}) {
	const known = useNextMatch();
	const myId = useMatch()?.myId;
	// Nothing until the first snapshot says who this is, a twentieth of a second
	// in: a host should not see the guest's page flash past.
	const state = myId === undefined ? null : known;
	const admin = roster.find((r) => r.id === myId)?.admin ?? false;
	const voting = state?.decide === "vote";
	const full = (state?.ballot.length ?? 0) >= BALLOT_MAX;
	const fewest = (state?.ballot.length ?? 0) <= BALLOT_MIN;

	return (
		<>
			<h2 className="gd-title">Next match</h2>
			<p className="gd-sub">
				Starts when this match ends. Everybody keeps their seat, and the link
				stays the same.
			</p>

			{state && admin ? (
				<>
					<div className="gd-setting">
						<div className="gd-setting-head">
							<span>Who decides</span>
						</div>
						<div className="gd-choice gd-next-choice">
							<button
								type="button"
								aria-pressed={!voting}
								className={`gd-chip${voting ? "" : " gd-chip-on"}`}
								onClick={() => send({ op: "decide", by: "host" })}
							>
								Host picks
							</button>
							<button
								type="button"
								aria-pressed={voting}
								className={`gd-chip${voting ? " gd-chip-on" : ""}`}
								onClick={() => send({ op: "decide", by: "vote" })}
							>
								Crowd votes
							</button>
						</div>
						<p className="gd-setting-hint">
							{voting
								? `Tap arenas to put them on the ballot. ${state.ballot.length} of ${BALLOT_MAX} on it.`
								: "Tap an arena to queue it."}
						</p>
					</div>
					{MODES.map(({ mode, label }) => (
						<div className="gd-setting" key={mode}>
							<div className="gd-setting-head">
								<span>{label}</span>
							</div>
							<div className="gd-choice gd-next-choice">
								{state.options
									.filter((o) => o.mode === mode)
									.map((o) => {
										const on = voting
											? state.ballot.includes(o.key)
											: state.pick === o.key;
										return (
											<button
												key={o.key}
												type="button"
												aria-pressed={on}
												className={`gd-chip${on ? " gd-chip-on" : ""}`}
												disabled={voting && (on ? fewest : full)}
												onClick={() =>
													send({ op: voting ? "ballot" : "pick", key: o.key })
												}
											>
												{o.arena}
												{o.key === state.current ? " (now)" : ""}
											</button>
										);
									})}
							</div>
						</div>
					))}
				</>
			) : null}

			{state && voting ? (
				<div className="gd-setting">
					<div className="gd-setting-head">
						<span>Your vote</span>
						<span className="gd-team-alive">
							{votesCast(state)} of {state.voters} voted
						</span>
					</div>
					<Ballot state={state} />
					<p className="gd-setting-hint">
						Most votes wins, and a tie is drawn at random. The ballot comes up
						again after the match.
					</p>
				</div>
			) : null}

			{state && !admin && !voting ? (
				<div className="gd-setting">
					<div className="gd-setting-head">
						<span>{matchLabel(find(state, state.pick))}</span>
					</div>
					<p className="gd-setting-hint">
						The host picks the next match in this room.
					</p>
				</div>
			) : null}

			<button className="gd-btn" type="button" onClick={onBack}>
				Back
			</button>
		</>
	);
}

/** Under the podium: the ballot, or the name of what is coming. */
export function NextMatchFooter({ nextInMs }: { nextInMs: number }) {
	const state = useNextMatch();
	const clock = nextInMs > 0 ? formatClock(nextInMs) : "0:00";
	const voting = state?.decide === "vote";
	return (
		<div className="gd-next">
			<div className="gd-next-head">
				<span>
					{voting
						? "Vote for the next match"
						: state
							? `Next: ${matchLabel(find(state, state.pick))}`
							: "Next match"}
				</span>
				<span className="gd-next-clock">{clock}</span>
			</div>
			{state && voting ? <Ballot state={state} /> : null}
		</div>
	);
}
