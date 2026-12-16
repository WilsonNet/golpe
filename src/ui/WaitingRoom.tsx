/**
 * The waiting room: a riso fight bill pinned up until the host starts the bout.
 *
 * Opt-in from Host a match (`?waiting=true`). The room gathers on stock paper
 * instead of dropping everyone straight into the arena: the card lists every
 * fighter (humans and bots) with the hero they brought and whether they are
 * ready; each player edits their own name and hero; the host can keep editing
 * the room's rules — mode, arena, bots, limits — with every change visible to
 * the whole room; and the host starts the match with one Sunflower slab when
 * the room looks right.
 *
 * Same world and controls as the root menu (`.gm-page`, `MENU_CSS`): one
 * family, three inks, ruled lines instead of cards, one main-event slab.
 */

import { useEffect, useRef, useState } from "react";
import { EventBus } from "../game/EventBus";
import { storeHero } from "../game/heroPref";
import { LIBRARY, resolveMap } from "../game/maps/library";
import { roomLink } from "../game/online/room";
import type {
	RoomConfigMsg,
	RoomConfigPatch,
	RosterEntry,
} from "../game/online/types";
import { MAX_PLAYERS } from "../game/online/types";
import { MAX_NAME, readStoredName } from "../game/playerName";
import { HERO_IDS, HEROES } from "../game/simulation/Heroes";
import { TEAM_NAMES } from "../game/simulation/Teams";
import {
	DEFAULT_HOST_RULES,
	HostRulesFields,
	type HostRules,
	rulesSummary,
} from "./HostRules";
import { HUD_CSS } from "./hudStyles";
import { MENU_CSS } from "./menuStyles";
import { portraitUrl } from "./portrait";
import { RisoInks } from "./RisoInks";
import { copyText, useRoomId, useRoomConfig, useRoster } from "./useMatch";
import { useWaitingMatch, type MatchView } from "./useMatch";
import { Wordmark } from "./Wordmark";

/** The waiting room's rules, derived from the server's config and the roster. */
function rulesFromConfig(config: RoomConfigMsg, bots: number): HostRules {
	return {
		mode: config.mode,
		screens: config.screens,
		map: config.map ? (config.map.meta?.id ?? null) : null,
		bots,
		scoreLimit: config.scoreLimit,
		timeLimitSec: Math.round(config.timeLimitMs / 1000),
		freezeTime: Math.round(config.freezeTimeMs / 1000),
		ultCharge: config.startUltCharge,
		autoBalance: config.autoBalance,
	};
}

/** The SVG check on a ready tag. Drawn, not an emoji. */
function ReadyMark() {
	return (
		<svg className="gm-wait-check" viewBox="0 0 16 16" aria-hidden="true">
			<path d="M2.5 8.5l3.4 3.5 7.6-8" />
		</svg>
	);
}

export function WaitingRoom({ onExitToMenu }: { onExitToMenu: () => void }) {
	const match = useWaitingMatch();
	const [lost, setLost] = useState(false);

	useEffect(() => {
		const offLost = EventBus.on("connection-lost", (() => setLost(true)) as never);
		const offReset = EventBus.on("match-reset", (() => setLost(false)) as never);
		return () => {
			offLost();
			offReset();
		};
	}, []);

	useEffect(() => {
		if (!match || lost) return;
		EventBus.emit("input-suspended", true);
		return () => EventBus.emit("input-suspended", false);
	}, [match, lost]);

	if (!match || lost) return null;
	return <WaitingRoomSheet match={match} onExitToMenu={onExitToMenu} />;
}

function WaitingRoomSheet({
	match,
	onExitToMenu,
}: {
	match: MatchView;
	onExitToMenu: () => void;
}) {
	const roster = useRoster();
	const config = useRoomConfig();
	const roomId = useRoomId();
	const linkRef = useRef<HTMLInputElement>(null);

	const myId = match.myId;
	const me = roster.find((r) => r.id === myId) ?? null;
	const humans = roster.filter((r) => !r.bot);
	const bots = roster.filter((r) => r.bot);
	const readyCount = humans.filter((r) => r.ready === true).length;
	const isHost = me?.admin === true;
	const isCreator = me?.creator === true;
	const isReady = me?.ready === true;
	const myHero = me?.hero ?? match.hero;

	const [rules, setRules] = useState<HostRules>(() =>
		config
			? rulesFromConfig(config, bots.length)
			: {
					...DEFAULT_HOST_RULES,
					mode: match.status.mode,
					scoreLimit: match.status.scoreLimit,
					timeLimitSec: Math.round(match.status.timeLimitMs / 1000),
				},
	);
	// The server's answer is the truth: every config echo (or bot count change)
	// snaps the controls back to what the whole room actually has.
	// biome-ignore lint/correctness/useExhaustiveDependencies(bots.length): a join can replace a bot, and that changes the bot stepper.
	useEffect(() => {
		if (!config) return;
		setRules(rulesFromConfig(config, bots.length));
	}, [config, bots.length]);

	const [copied, setCopied] = useState("");
	const [confirmLeave, setConfirmLeave] = useState(false);
	const [nameDraft, setNameDraft] = useState(
		() => me?.name ?? readStoredName() ?? "",
	);
	const [nameNote, setNameNote] = useState("");
	const [pendingRename, setPendingRename] = useState<string | null>(null);
	const previousName = useRef(me?.name ?? "");

	// The server is the authority on names (it de-duplicates them). When its
	// roster answers with a new name, mirror it into the field and say what
	// happened — a name that collided comes back with a number on it.
	useEffect(() => {
		const current = me?.name;
		if (!current || current === previousName.current) return;
		previousName.current = current;
		// Adopt the server's spelling unless the player is already typing the
		// next name — their draft is newer than the echo.
		setNameDraft((draft) => {
			if (
				pendingRename !== null &&
				draft.trim().slice(0, MAX_NAME) !== pendingRename
			) {
				return draft;
			}
			return current;
		});
		if (pendingRename !== null) {
			setNameNote(
				current === pendingRename
					? "Name saved."
					: `That name was taken — you are ${current} now.`,
			);
			setPendingRename(null);
		}
	}, [me?.name, pendingRename]);

	const copyInvite = async () => {
		if (!roomId) return;
		const ok = await copyText(roomLink(roomId), linkRef.current);
		setCopied(
			ok
				? "Link copied to the clipboard."
				: "Clipboard blocked — select the link and copy it.",
		);
	};

	const submitName = (e: React.FormEvent) => {
		e.preventDefault();
		const clean = nameDraft.trim().slice(0, MAX_NAME);
		if (clean.length === 0) {
			setNameNote("Pick a name first.");
			return;
		}
		if (clean === me?.name) {
			setNameNote("That is already your name.");
			return;
		}
		setPendingRename(clean);
		setNameNote("");
		EventBus.emit("room-rename", clean);
	};

	const pickHero = (hero: (typeof HERO_IDS)[number]) => {
		if (hero === myHero) return;
		storeHero(hero);
		EventBus.emit("hero-select", hero);
	};

	const toggleReady = () => {
		EventBus.emit("waiting-ready", !isReady);
	};

	/**
	 * Host edits are immediate and additive: turn the changed fields into the
	 * smallest wire patch, update the form optimistically, and let the server's
	 * echo settle everyone on the same rules.
	 */
	const changeRules = (patch: Partial<HostRules>) => {
		if (!isHost || !config) return;
		setRules((current) => ({ ...current, ...patch }));
		const wire: RoomConfigPatch = {};
		if (patch.mode !== undefined) wire.mode = patch.mode;
		if (patch.screens !== undefined) wire.screens = patch.screens;
		if (patch.map !== undefined) {
			wire.map = patch.map === null ? null : resolveMap(patch.map);
		}
		if (patch.bots !== undefined) wire.bots = patch.bots;
		if (patch.scoreLimit !== undefined) wire.scoreLimit = patch.scoreLimit;
		if (patch.timeLimitSec !== undefined) {
			wire.timeLimitMs = patch.timeLimitSec * 1000;
		}
		if (patch.freezeTime !== undefined) {
			wire.freezeTimeMs = patch.freezeTime * 1000;
		}
		if (patch.ultCharge !== undefined) wire.startUltCharge = patch.ultCharge;
		if (patch.autoBalance !== undefined) wire.autoBalance = patch.autoBalance;
		EventBus.emit("room-config-change", wire);
	};

	const mapName = rules.map
		? (LIBRARY.find((m) => m.id === rules.map)?.spec.meta?.name ??
			config?.map?.meta?.name ??
			null)
		: null;
	const summary = rulesSummary({
		rules,
		mapName,
		isPrivate: config?.private ?? false,
		passworded: config?.passworded ?? false,
		bots: rules.bots,
		screens:
			rules.mode === "5cp"
				? undefined
				: config && config.mode === rules.mode
					? config.screens
					: rules.screens,
	});

	const inviteLink = roomId ? roomLink(roomId) : "";
	const totalFighters = humans.length + bots.length;
	const humansReadyText = `${readyCount} of ${humans.length} ready`;

	// Host first, then the rest of the humans in join order, bots last.
	const ordered: RosterEntry[] = [
		...humans.filter((r) => r.creator),
		...humans.filter((r) => !r.creator),
		...bots,
	];

	const heroName = (hero: string | undefined) =>
		HEROES[(hero ?? "lia") as keyof typeof HEROES]?.name ?? "Fighter";
	const sideLabel = (entry: RosterEntry): string | null => {
		if (!config || config.mode === "ffa") return null;
		if (entry.team !== 0 && entry.team !== 1) return null;
		return TEAM_NAMES[entry.team];
	};

	return (
		<div className="gd-menu-page gm-page gm-wait-page">
			<style>{HUD_CSS}</style>
			<style>{MENU_CSS}</style>
			<div className="gm-grain" aria-hidden="true" />
			<RisoInks />
			<div className="gd-card gm-bill gm-wait-bill">
				<span className="gm-reg gm-reg-tl" aria-hidden="true" />
				<span className="gm-reg gm-reg-tr" aria-hidden="true" />
				<span className="gm-reg gm-reg-bl" aria-hidden="true" />
				<span className="gm-reg gm-reg-br" aria-hidden="true" />

				<header className="gd-menu-head gm-wait-head">
					<h1 className="gd-logo-title">
						<Wordmark className="gd-logo" />
					</h1>
					<div className="gm-wait-heading">
						<h2 className="gm-wait-title">Waiting room</h2>
						<p className="gd-sub">
							{totalFighters} {totalFighters === 1 ? "fighter" : "fighters"} in
							the room. Nobody fights until the host starts the match.
						</p>
					</div>
				</header>

				<div className="gm-wait-invite">
					<label className="gm-wait-invite-label" htmlFor="gm-wait-link">
						Invite friends
					</label>
					<div className="gm-wait-invite-row">
						<input
							ref={linkRef}
							id="gm-wait-link"
							className="gd-input gm-wait-link"
							value={inviteLink}
							readOnly
							onFocus={(e) => e.target.select()}
						/>
						<button
							className="gd-btn gm-wait-copy"
							type="button"
							onClick={() => void copyInvite()}
						>
							Copy invite link
						</button>
					</div>
					<p className="gm-wait-copy-note" role="status" aria-live="polite">
						{copied}
					</p>
				</div>

				<div className="gm-wait-grid">
					<section
						className="gm-wait-panel gm-wait-roster-panel"
						aria-labelledby="gm-wait-card-title"
					>
						<div className="gm-wait-sec-head">
							<h3 id="gm-wait-card-title">The card</h3>
							<span>
								{humans.length} {humans.length === 1 ? "player" : "players"}
								{bots.length > 0
									? ` · ${bots.length} ${bots.length === 1 ? "bot" : "bots"}`
									: ""}{" "}
								· {humansReadyText}
							</span>
						</div>
						{humans.length < 2 ? (
							<p className="gm-wait-hint">
								Send the invite link above — everyone who opens it lands here
								until you start.
							</p>
						) : null}
						<ol className="gm-wait-roster">
							{ordered.map((p) => {
								const hero = p.hero ?? "lia";
								const side = sideLabel(p);
								return (
									<li
										key={p.id}
										className={`gm-wait-player${p.id === myId ? " gm-wait-player-you" : ""}${p.bot ? " gm-wait-player-bot" : ""}`}
									>
										<img
											className={`gm-wait-face gm-chip-face-${hero}`}
											src={portraitUrl(hero)}
											width={256}
											height={384}
											alt=""
										/>
										<div className="gm-wait-player-main">
											<span className="gm-wait-player-name">{p.name}</span>
											<span className="gm-wait-player-meta">
												{heroName(p.hero)}
												{side ? ` · ${side}` : ""}
												{p.bot ? " · bot" : ""}
											</span>
										</div>
										<span className="gm-wait-tags">
											{p.creator ? (
												<span className="gm-wait-tag gm-wait-tag-host">
													HOST
												</span>
											) : p.admin ? (
												<span className="gm-wait-tag">ADMIN</span>
											) : null}
											{p.id === myId ? (
												<span className="gm-wait-tag">YOU</span>
											) : null}
											{p.bot ? (
												<span className="gm-wait-tag">BOT</span>
											) : p.ready ? (
												<span className="gm-wait-tag gm-wait-tag-ready">
													<ReadyMark /> READY
												</span>
											) : (
												<span className="gm-wait-tag gm-wait-tag-idle">
													NOT READY
												</span>
											)}
										</span>
									</li>
								);
							})}
						</ol>
						<p className="gm-wait-hint gm-wait-hint-foot">
							{isHost
								? "You are the host: change the rules on the right and start when the room is ready."
								: "The host can change the rules and start the match. Mark yourself ready when you are set."}
						</p>
					</section>

					<div className="gm-wait-side">
						<section
							className="gm-wait-panel gm-wait-you"
							aria-labelledby="gm-wait-you-title"
						>
							<div className="gm-wait-sec-head">
								<h3 id="gm-wait-you-title">Your fighter</h3>
								<span>
									{isCreator ? "Host" : isHost ? "Admin" : "Guest"} ·{" "}
									{heroName(myHero)}
								</span>
							</div>
							<form className="gm-wait-name" onSubmit={submitName}>
								<label className="gm-wait-label" htmlFor="gm-wait-name">
									Fighting as
								</label>
								<div className="gm-wait-name-row">
									<input
										id="gm-wait-name"
										className="gd-input gm-wait-name-input"
										value={nameDraft}
										maxLength={MAX_NAME}
										placeholder="your name"
										autoComplete="off"
										spellCheck={false}
										onChange={(e) => {
											setNameDraft(e.target.value);
											setNameNote("");
										}}
									/>
									<button
										className="gd-btn gm-wait-save"
										type="submit"
										disabled={
											nameDraft.trim().slice(0, MAX_NAME) ===
											(me?.name ?? "").slice(0, MAX_NAME)
										}
									>
										Save name
									</button>
								</div>
								<p className="gm-wait-name-note" role="status" aria-live="polite">
									{nameNote}
								</p>
							</form>
							<fieldset className="gm-wait-heroes" aria-label="Choose your fighter">
								<legend className="gm-wait-label">Hero</legend>
								<div className="gd-hero-pick">
									{HERO_IDS.map((id) => (
										<button
											key={id}
											type="button"
											className={`gd-hero-chip${myHero === id ? " gd-hero-chip-on" : ""}`}
											aria-pressed={myHero === id}
											onClick={() => pickHero(id)}
										>
											<img
												className={`gm-chip-face gm-chip-face-${id}`}
												src={portraitUrl(id)}
												width={256}
												height={384}
												alt=""
											/>
											<span className="gd-hero-chip-name">
												{HEROES[id].name}
											</span>
										</button>
									))}
								</div>
							</fieldset>
							<button
								type="button"
								className={`gm-wait-ready${isReady ? " gm-wait-ready-on" : ""}${isHost ? " gm-wait-ready-host" : ""}`}
								aria-pressed={isReady}
								onClick={toggleReady}
							>
								<strong>
									{isReady ? (
										<>
											<ReadyMark /> Ready
										</>
									) : (
										"I'm ready"
									)}
								</strong>
								<span>
									{isReady
										? "Tap to take it back."
										: isHost
											? "Show the room you are set too."
											: "Tell the host you are set for the fight."}
								</span>
							</button>
						</section>

						<section
							className="gm-wait-panel gm-wait-settings"
							aria-labelledby="gm-wait-settings-title"
						>
							<div className="gm-wait-sec-head">
								<h3 id="gm-wait-settings-title">Match settings</h3>
								<span>
									{isHost ? "live edits" : "set by the host"}
								</span>
							</div>
							{isHost && config ? (
								<>
									<p className="gm-wait-hint">
										Change anything and everyone sees it immediately.
									</p>
									<HostRulesFields
										rules={rules}
										onChange={changeRules}
										botsLabel="Bots"
										botsMax={Math.max(0, MAX_PLAYERS - humans.length)}
									/>
								</>
							) : (
								<p className="gm-wait-hint">
									Only the host can change the rules. They update here as
									soon as the host edits them.
								</p>
							)}
							<p className="gd-summary gm-wait-summary">{summary}</p>
						</section>

						<div className="gm-wait-actions">
							{isHost ? (
								<button
									type="button"
									className="gm-wait-start"
									onClick={() => EventBus.emit("start-match")}
								>
									<strong>Start match</strong>
									<span>
										{totalFighters}{" "}
										{totalFighters === 1 ? "fighter" : "fighters"} ·{" "}
										{readyCount === humans.length
											? "everyone is ready"
											: `${humansReadyText} — start when you are set`}
									</span>
								</button>
							) : (
								<div className="gm-wait-waiting" role="status">
									<strong>Waiting for the host</strong>
									<span>
										{humansReadyText}. The match starts when the host says
										go.
									</span>
								</div>
							)}
							<div className="gm-wait-leave">
								{confirmLeave ? (
									<>
										<p className="gm-wait-leave-ask">
											Leave the waiting room? Your seat is freed for someone
											else.
										</p>
										<div className="gm-wait-leave-actions">
											<button
												type="button"
												className="gd-btn gm-wait-leave-yes"
												onClick={onExitToMenu}
											>
												Leave room
											</button>
											<button
												type="button"
												className="gd-btn"
												onClick={() => setConfirmLeave(false)}
											>
												Stay
											</button>
										</div>
									</>
								) : (
									<button
										type="button"
										className="gm-wait-leave-link"
										onClick={() => setConfirmLeave(true)}
									>
										Leave room
									</button>
								)}
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}
