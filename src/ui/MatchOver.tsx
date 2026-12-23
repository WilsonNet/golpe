/**
 * The winner screen.
 *
 * Built from `match-over`, which the server sends once with the full standings
 * attached. The live scoreboard could rebuild the same ranking from the last
 * snapshot — and deliberately is not asked to: this is the one screen a player
 * will stare at, and it should not depend on a client having kept up with the
 * final datagram of a match.
 *
 * The podium sets first, second and third apart from the field. Second and third
 * are the places people argue about, so their names are set well above the rest
 * of the table rather than being three more rows in it.
 */

import type { CSSProperties } from "react";
import { mvpOf, rankScores } from "../game/simulation/Deathmatch";
import { TEAM_NAMES } from "../game/simulation/Teams";
import { teamCss } from "../game/teamPalette";
import { HUD_CSS } from "./hudStyles";
import { MENU_CSS } from "./menuStyles";
import { NextMatchFooter } from "./NextMatch";
import { useEndgameCeremony } from "./PlayOfTheGame";
import { ScoreTable } from "./Scoreboard";
import { useMatch, useMatchOver } from "./useMatch";

const PLACE_LABEL = ["", "1ST", "2ND", "3RD"];

/** Left to right on screen, so the winner stands between the other two. */
const PODIUM_SLOTS = [
	{ slot: "left", place: 2 },
	{ slot: "centre", place: 1 },
	{ slot: "right", place: 3 },
] as const;

/**
 * The name's length, for the stylesheet.
 *
 * Names run to sixteen characters and one that wraps mid-word reads as
 * `HomelyHamste r`. CSS knows how wide the card is and React knows how long the
 * string is, so the size is worked out from both. Shrinking beats truncating:
 * the one screen a player remembers should not cut their name off.
 */
const nameLength = (name: string) =>
	({ "--name-length": name.length }) as CSSProperties;

export function MatchOver() {
	const over = useMatchOver();
	const match = useMatch();
	// Play of the Game runs first. Both announcements arrive in the same breath —
	// the reel is sent immediately before the standings — so without this the
	// podium would be up over the replay of how it was won, which makes both of
	// them pointless. The podium is not cancelled, only deferred: `useMatchOver`
	// is still holding the result when the ceremony ends.
	const ceremony = useEndgameCeremony();
	if (!over || ceremony) return null;

	// Ranked here as well as on the server. Same function, so the answer is the
	// same — and the podium does not depend on the order the standings arrived in.
	const standings = rankScores(over.standings);
	const podium = standings.slice(0, 3);
	const myId = match?.myId ?? "";
	const winner = podium[0];
	const nextIn = match?.status.nextMatchInMs ?? 0;
	// A team match was won by a side. The MVP still gets the middle of the podium
	// — somebody carried it and that is worth showing — but the headline is the
	// side, because that is what everybody in the room was actually playing for.
	// The named MVP is `mvpOf`, not the podium's top row: the side's most
	// valuable fighter can be the support with the denies, not the cleanest
	// fragger.
	const team = over.winnerTeam ?? null;
	const teamScores = over.teamScores ?? null;
	const mvp = mvpOf(standings) ?? podium[0];

	return (
		<div className="gd-veil gm-skin">
			<style>{HUD_CSS}</style>
			<style>{MENU_CSS}</style>
			<div className="gd-card gd-menu-card gd-podium-card">
				{teamScores ? (
					<>
						<h2 className="gd-title">
							{team === null ? (
								"Draw"
							) : (
								<>
									<span
										className="gd-team-swatch"
										style={{ background: teamCss(team) }}
									/>
									{TEAM_NAMES[team]} win
								</>
							)}
						</h2>
						<div className="gd-team-final">
							{TEAM_NAMES.map(
								(name, i) => `${name} ${teamScores[i] ?? 0}`,
							).join("  ·  ")}
							{over.reason === "time" ? "  ·  time" : ""}
						</div>
						<p className="gd-sub">
							{mvp ? `MVP: ${mvp.name}, ${mvp.kills} frags.` : ""}
						</p>
					</>
				) : (
					<>
						<h2 className="gd-title">
							{winner ? `${winner.name} wins` : "Match over"}
						</h2>
						<p className="gd-sub">
							{over.reason === "score"
								? `Reached the frag limit with ${winner?.kills ?? 0}.`
								: "Time. Highest score takes it."}
						</p>
					</>
				)}

				<div className="gd-podium">
					{/* Second, first, third — so the winner stands in the middle. The
					    slot, not the array index, is the key: a match can end with fewer
					    than three fighters, and an empty slot keeps the winner centred
					    instead of sliding it left. */}
					{PODIUM_SLOTS.map(({ slot, place }) => {
						const entry = podium[place - 1];
						if (!entry) {
							return (
								<div key={slot} className="gd-place" style={{ opacity: 0 }} />
							);
						}
						return (
							<div key={slot} className={`gd-place gd-place-${entry.place}`}>
								<div className="gd-place-rank">
									{PLACE_LABEL[entry.place] ?? `#${entry.place}`}
									{entry.id === myId ? " · YOU" : ""}
								</div>
								<div className="gd-place-name" style={nameLength(entry.name)}>
									{entry.name}
								</div>
								<div className="gd-place-frags">
									{entry.kills} frags · {entry.deaths} deaths
								</div>
							</div>
						);
					})}
				</div>

				<NextMatchFooter nextInMs={nextIn} />

				{standings.length > 3 ? (
					<>
						<p className="gd-rest-head">The rest of the field</p>
						<ScoreTable standings={standings} myId={myId} from={4} />
					</>
				) : null}
			</div>
		</div>
	);
}
