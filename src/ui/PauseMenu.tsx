/**
 * The Esc menu.
 *
 * **It does not pause anything.** The server is authoritative and fifteen other
 * fighters are still swinging; a client that stopped simulating would be a client
 * that rubber-bands back into a fight it stopped watching. What it does is take
 * the *keyboard* away from the game — `input-suspended` on the EventBus — so
 * choosing a key for block does not walk the fighter into a wall while the player
 * is choosing it.
 *
 * The controls dialog behind it lives in `ControlsDialog`, shared with the main
 * menu so a player can rebind before their first match rather than during it.
 */

import {
	type KeyboardEvent as ReactKeyboardEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { EventBus } from "../game/EventBus";
import { readStoredHero, storeHero } from "../game/heroPref";
import { roomLink } from "../game/online/room";
import { MAX_PLAYERS } from "../game/online/types";
import type { HeroId } from "../game/simulation/Heroes";
import { TEAM_NAMES, type TeamId } from "../game/simulation/Teams";
import { teamCss } from "../game/teamPalette";
import { ControlsDialog } from "./ControlsDialog";
import { GraphicsSettings } from "./GraphicsSettings";
import { HeroSelect } from "./HeroSelect";
import { HUD_CSS } from "./hudStyles";
import { MoveList } from "./MoveList";
import { MENU_CSS } from "./menuStyles";
import { NextMatchView, nextMatchSummary, useNextMatch } from "./NextMatch";
import { SoundMixer } from "./SoundMixer";
import {
	copyText,
	useLocalHero,
	useMatch,
	useRoomId,
	useRoster,
} from "./useMatch";

type View =
	| "menu"
	| "controls"
	| "graphics"
	| "heroes"
	| "room"
	| "moves"
	| "next"
	| "settings"
	| "sound";

export function PauseMenu({
	onExitToMenu,
	tutorial = false,
}: {
	/** Leave the match and return to the root menu. */
	onExitToMenu: () => void;
	/** The guided course owns the kit: changing hero mid-course would break it. */
	tutorial?: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [view, setView] = useState<View>("menu");
	const [confirmExit, setConfirmExit] = useState(false);
	// The name prompt is a modal of its own. Opening this one over it would put
	// two dialogs on screen and take the keyboard away from the field the player
	// is typing into.
	const naming = useRef(false);
	const openRef = useRef(false);
	openRef.current = open;
	const cardRef = useRef<HTMLDivElement>(null);
	// The kit in the match, not the stored preference: an invite can carry
	// `?hero=` and the Esc menu must describe the fighter actually playing.
	// `local-hero` is event-driven, so this does not subscribe the closed menu to
	// the 20Hz snapshot stream just to draw one name.
	const [storedHero] = useState(() => readStoredHero());
	const liveHero = useLocalHero(storedHero);
	const roster = useRoster();
	const wasOpen = useRef(false);

	// A dialog that does not take focus leaves a keyboard player tabbing into the
	// game behind it — or, because Tab is the scoreboard key, nowhere at all.
	useEffect(() => {
		if (open) {
			wasOpen.current = true;
			const first = cardRef.current?.querySelector<HTMLElement>("button");
			first?.focus();
			return;
		}
		if (!wasOpen.current) return;
		wasOpen.current = false;
		// Hand the keyboard back to the deck's own Menu pill, which is the
		// affordance that opened this on a phone.
		document.querySelector<HTMLElement>('[data-deck="menu"]')?.focus();
	}, [open]);

	/**
	 * Keep Tab inside the card.
	 *
	 * The deck is made `inert` by `TouchControls` while input is suspended, but
	 * the page behind the veil is not. A dialog that lets focus escape is a
	 * dialog a keyboard player cannot finish using.
	 */
	const trapFocus = (e: ReactKeyboardEvent<HTMLDivElement>) => {
		if (e.key !== "Tab") return;
		const card = cardRef.current;
		if (!card) return;
		const nodes = [
			...card.querySelectorAll<HTMLElement>(
				'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
			),
		].filter((el) => el.offsetParent !== null);
		if (nodes.length === 0) return;
		const first = nodes[0];
		const last = nodes[nodes.length - 1];
		if (!first || !last) return;
		if (e.shiftKey && document.activeElement === first) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first.focus();
		}
	};

	useEffect(() => {
		const offNeed = EventBus.on("need-player-name", (() => {
			naming.current = true;
		}) as never);
		const offName = EventBus.on("player-name", (() => {
			naming.current = false;
		}) as never);
		return () => {
			offNeed();
			offName();
		};
	}, []);

	// Escape toggles the menu — except while the controls dialog is capturing a
	// button, where its own capture-phase listener takes the event first.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.code !== "Escape") return;
			if (naming.current) return;
			// The waiting room is its own pre-match screen with its own leave
			// control; Escape does not open an Esc menu on top of it.
			if (document.querySelector(".gm-wait-page")) return;
			e.preventDefault();
			setOpen(!openRef.current);
		};
		window.addEventListener("keydown", onKey);
		// A phone has no Escape key. The on-screen deck's menu button fires this
		// instead of synthesising a keystroke, because a synthetic keydown would
		// also have to be kept out of the rebind capture and out of the canvas.
		const offToggle = EventBus.on("menu-toggle", (() => {
			if (naming.current) return;
			if (document.querySelector(".gm-wait-page")) return;
			setOpen(!openRef.current);
		}) as never);
		return () => {
			window.removeEventListener("keydown", onKey);
			offToggle();
		};
	}, []);

	// The game learns about the menu here and only here.
	useEffect(() => {
		EventBus.emit("input-suspended", open);
		if (!open) {
			setView("menu");
			setConfirmExit(false);
		}
	}, [open]);

	// Release the keyboard if this component ever goes away with the menu up.
	useEffect(() => () => EventBus.emit("input-suspended", false), []);

	if (!open) return null;

	return (
		<div className="gd-veil gd-menu-veil gm-skin">
			<style>{HUD_CSS}</style>
			<style>{MENU_CSS}</style>
			<div
				ref={cardRef}
				className="gd-card gd-menu-card"
				role="dialog"
				aria-modal="true"
				aria-label="Menu"
				onKeyDown={trapFocus}
			>
				{view === "menu" ? (
					<MainMenuView
						onResume={() => setOpen(false)}
						onHeroes={() => setView("heroes")}
						onMoves={() => setView("moves")}
						onSettings={() => setView("settings")}
						onNext={() => setView("next")}
						onRoom={() => setView("room")}
						onExit={onExitToMenu}
						confirmExit={confirmExit}
						setConfirmExit={setConfirmExit}
						tutorial={tutorial}
					/>
				) : view === "moves" ? (
					<MoveList hero={liveHero} onClose={() => setView("menu")} />
				) : view === "next" ? (
					<NextMatchView roster={roster} onBack={() => setView("menu")} />
				) : view === "settings" ? (
					<>
						<h2 className="gd-title">Settings</h2>
						<div className="gd-menu-list gd-menu-sublist">
							<button
								className="gd-btn"
								type="button"
								onClick={() => setView("controls")}
							>
								Controls
							</button>
							<button
								className="gd-btn"
								type="button"
								onClick={() => setView("graphics")}
							>
								Graphics
							</button>
							<button
								className="gd-btn"
								type="button"
								onClick={() => setView("sound")}
							>
								Sound
							</button>
						</div>
						<button
							className="gd-btn"
							type="button"
							onClick={() => setView("menu")}
						>
							Back
						</button>
					</>
				) : view === "sound" ? (
					<>
						<h2 className="gd-title">Sound</h2>
						<p className="gd-sub">
							Set the mix now — it applies immediately and is remembered.
						</p>
						<SoundMixer />
						<button
							className="gd-btn"
							type="button"
							onClick={() => setView("settings")}
						>
							Back
						</button>
					</>
				) : view === "graphics" ? (
					<>
						<h2 className="gd-title">Graphics</h2>
						<p className="gd-sub">
							Visual comfort. Sky and platform choices apply immediately in a
							match.
						</p>
						<GraphicsSettings onClose={() => setView("settings")} />
					</>
				) : view === "heroes" ? (
					<>
						<h2 className="gd-title">Heroes</h2>
						<p className="gd-sub">
							Changing hero applies on the server's next snapshot — the ultimate
							meter resets with it.
						</p>
						<HeroSelect
							current={liveHero}
							onPick={(hero: HeroId) => {
								storeHero(hero);
								// The match hears the change and asks the server; the
								// echo comes home in the next snapshot's `hero` field.
								EventBus.emit("hero-select", hero);
								setView("menu");
							}}
						/>
						<button
							className="gd-btn"
							type="button"
							onClick={() => setView("menu")}
						>
							Back
						</button>
					</>
				) : view === "room" ? (
					<RoomView onBack={() => setView("menu")} />
				) : (
					<>
						<h2 className="gd-title">Controls</h2>
						<ControlsDialog onClose={() => setView("settings")} />
					</>
				)}
			</div>
		</div>
	);
}

function MainMenuView({
	onResume,
	onHeroes,
	onMoves,
	onSettings,
	onNext,
	onRoom,
	onExit,
	confirmExit,
	setConfirmExit,
	tutorial,
}: {
	onResume: () => void;
	onHeroes: () => void;
	onMoves: () => void;
	onSettings: () => void;
	onNext: () => void;
	onRoom: () => void;
	onExit: () => void;
	confirmExit: boolean;
	setConfirmExit: (v: boolean) => void;
	tutorial: boolean;
}) {
	const match = useMatch();
	const isTdm = match !== null && match.status.mode !== "ffa";
	const roomId = useRoomId();
	const [inviteNote, setInviteNote] = useState("");
	// Null in the rooms that have no next match: practice, the course, offline.
	const next = useNextMatch();

	const copyInvite = async () => {
		const ok = await copyText(roomLink(roomId));
		setInviteNote(
			ok
				? "Invite link copied to the clipboard."
				: "Clipboard blocked — copy the room link from the address bar.",
		);
	};

	return (
		<>
			<h2 className="gd-title">Menu</h2>
			<p className="gd-sub">
				The match keeps running — the server is the judge, and stepping away
				from the keyboard does not stop the fight.
			</p>
			<div className="gd-menu-list">
				<button className="gd-btn" type="button" onClick={onResume}>
					Resume
				</button>
				{roomId ? (
					<button
						className="gd-btn"
						type="button"
						onClick={() => void copyInvite()}
					>
						Copy invite link
					</button>
				) : null}
				{inviteNote ? (
					<p className="gd-share-note" role="status" aria-live="polite">
						{inviteNote}
					</p>
				) : null}
				{/* The course teaches the kit the player started with; a hero
				    change mid-course swaps the server's weapon under a director
				    that is still asking for the old one's moves. */}
				{tutorial ? null : (
					<button className="gd-btn" type="button" onClick={onHeroes}>
						Heroes
					</button>
				)}
				<button className="gd-btn" type="button" onClick={onMoves}>
					Moves
				</button>
				<button className="gd-btn" type="button" onClick={onRoom}>
					{isTdm ? "Teams & Bots" : "Room & Bots"}
				</button>
				{next ? (
					<button
						className="gd-btn gd-btn-valued"
						type="button"
						onClick={onNext}
					>
						Next match
						<span className="gd-btn-value">{nextMatchSummary(next)}</span>
					</button>
				) : null}
				<button className="gd-btn" type="button" onClick={onSettings}>
					Settings
				</button>
				{confirmExit ? (
					<>
						<p className="gd-sub gd-exit-note">
							Your fighter leaves the room — the match keeps running for
							everyone else.
						</p>
						<button
							className="gd-btn gd-exit-yes"
							type="button"
							onClick={onExit}
						>
							Exit to menu
						</button>
						<button
							className="gd-btn"
							type="button"
							onClick={() => setConfirmExit(false)}
						>
							Stay
						</button>
					</>
				) : (
					<button
						className="gd-btn"
						type="button"
						onClick={() => setConfirmExit(true)}
					>
						Exit to menu
					</button>
				)}
			</div>
		</>
	);
}

function RoomView({ onBack }: { onBack: () => void }) {
	const match = useMatch();
	const roster = useRoster();
	const myId = match?.myId ?? "";
	const me = roster.find((r) => r.id === myId) ?? null;
	const isTdm = match !== null && match.status.mode !== "ffa";
	const myTeam: TeamId | null = (me?.team as TeamId | null) ?? null;
	const isAdmin = me?.admin ?? false;
	const isCreator = me?.creator ?? false;
	const serverAutoBalance = match?.status.teams?.autoBalance ?? false;
	// The checkbox answers the click immediately; the server's snapshot settles
	// it a moment later. Without this the roster broadcast that lands first
	// re-rendered the controlled box back to unchecked for a beat.
	const [pendingAutoBalance, setPendingAutoBalance] = useState<boolean | null>(
		null,
	);
	useEffect(() => {
		if (pendingAutoBalance === null) return;
		if (serverAutoBalance === pendingAutoBalance) setPendingAutoBalance(null);
	}, [serverAutoBalance, pendingAutoBalance]);
	const autoBalance = pendingAutoBalance ?? serverAutoBalance;

	const humans = roster.filter((r) => !r.bot);
	const bots = roster.filter((r) => r.bot);
	const azureCount = roster.filter((r) => r.team === 0).length;
	const emberCount = roster.filter((r) => r.team === 1).length;
	const azureBots = roster.filter((r) => r.bot && r.team === 0).length;
	const emberBots = roster.filter((r) => r.bot && r.team === 1).length;

	if (!match) {
		return (
			<>
				<h2 className="gd-title">{isTdm ? "Teams & Bots" : "Room"}</h2>
				<p className="gd-sub">
					Connecting — room info will appear on the next roster.
				</p>
				<button className="gd-btn" type="button" onClick={onBack}>
					Back
				</button>
			</>
		);
	}

	return (
		<>
			<h2 className="gd-title">{isTdm ? "Teams & Bots" : "Room & Bots"}</h2>
			<p className="gd-sub">
				{isTdm
					? "Switch sides, add bots for a Player vs Bots match, and delegate who can manage them."
					: "Add or remove bots without leaving the match. The host can delegate."}
			</p>

			{isTdm ? (
				<div className="gd-setting">
					<div className="gd-setting-head">
						<span>
							Your team —{" "}
							<span style={{ color: teamCss(myTeam), fontWeight: 700 }}>
								{myTeam === 0
									? TEAM_NAMES[0]
									: myTeam === 1
										? TEAM_NAMES[1]
										: "—"}
							</span>
							{isCreator ? <span className="gd-tag"> HOST</span> : null}
							{isAdmin && !isCreator ? (
								<span className="gd-tag"> ADMIN</span>
							) : null}
						</span>
						<span className="gd-team-alive">
							{azureCount} {TEAM_NAMES[0]} · {emberCount} {TEAM_NAMES[1]}
						</span>
					</div>
					<div className="gd-choice" style={{ marginTop: 10 }}>
						<button
							type="button"
							className={`gd-chip${myTeam === 0 ? " gd-chip-on" : ""}`}
							disabled={autoBalance}
							title={
								autoBalance
									? "Turn off auto-balance to switch sides"
									: undefined
							}
							style={
								myTeam === 0 && !autoBalance
									? { borderColor: teamCss(0), color: teamCss(0) }
									: undefined
							}
							onClick={() => EventBus.emit("team-select", 0)}
						>
							{TEAM_NAMES[0]}
						</button>
						<button
							type="button"
							className={`gd-chip${myTeam === 1 ? " gd-chip-on" : ""}`}
							disabled={autoBalance}
							title={
								autoBalance
									? "Turn off auto-balance to switch sides"
									: undefined
							}
							style={
								myTeam === 1 && !autoBalance
									? { borderColor: teamCss(1), color: teamCss(1) }
									: undefined
							}
							onClick={() => EventBus.emit("team-select", 1)}
						>
							{TEAM_NAMES[1]}
						</button>
					</div>
					<div className="gd-autobalance-row">
						<label className="gd-field-label" htmlFor="gd-room-autobalance">
							<input
								id="gd-room-autobalance"
								type="checkbox"
								checked={autoBalance}
								disabled={!isAdmin}
								title={
									!isAdmin
										? "Only host/admins can toggle auto-balance"
										: undefined
								}
								onChange={(e) => {
									setPendingAutoBalance(e.target.checked);
									EventBus.emit("auto-balance-toggle", e.target.checked);
								}}
							/>{" "}
							Auto-balance teams
						</label>
					</div>
					<p className="gd-setting-hint">
						{autoBalance
							? `Humans and bots stay split evenly between sides.${!isAdmin ? " Only host/admins can toggle this." : ""}`
							: "Switching teleports you to your new side's spawn with the same HP — use the freezetime between rounds to stack your side for Player vs Bots."}
					</p>
				</div>
			) : (
				<div className="gd-setting">
					<div className="gd-setting-head">
						<span>
							Room — {humans.length} humans · {bots.length} bots
							{isCreator ? <span className="gd-tag"> HOST</span> : null}
							{isAdmin && !isCreator ? (
								<span className="gd-tag"> ADMIN</span>
							) : null}
						</span>
						<span className="gd-team-alive">
							{roster.length}/{MAX_PLAYERS} fighters
						</span>
					</div>
				</div>
			)}

			<div className="gd-setting">
				<div className="gd-setting-head">
					<span>
						Bots — {bots.length} total
						{bots.length > 0
							? ` · ${azureBots} ${TEAM_NAMES[0]} · ${emberBots} ${TEAM_NAMES[1]}`
							: ""}
					</span>
					<span className="gd-team-alive">
						{humans.length + bots.length}/{MAX_PLAYERS}
					</span>
				</div>
				{isTdm ? (
					<>
						<div
							style={{
								display: "flex",
								gap: 6,
								flexWrap: "wrap",
								marginTop: 10,
							}}
						>
							<button
								className="gd-btn"
								type="button"
								disabled={!isAdmin}
								title={
									!isAdmin ? "Only host/admins can manage bots" : undefined
								}
								onClick={() => EventBus.emit("bot-add", null)}
								style={{ flex: "1 1 110px" }}
							>
								{autoBalance ? "+ Bot" : "+ Bot (auto)"}
							</button>
							<button
								className="gd-btn"
								type="button"
								disabled={!isAdmin || bots.length === 0}
								onClick={() => EventBus.emit("bot-remove", null)}
								style={{ flex: "1 1 110px" }}
							>
								− Bot
							</button>
						</div>
						{autoBalance ? null : (
							<div
								style={{
									display: "flex",
									gap: 6,
									flexWrap: "wrap",
									marginTop: 6,
								}}
							>
								<button
									className="gd-btn"
									type="button"
									disabled={!isAdmin}
									title={!isAdmin ? "Only host/admins" : undefined}
									onClick={() => EventBus.emit("bot-add", 0)}
									style={{ flex: "1 1 110px", borderColor: teamCss(0) }}
								>
									+ {TEAM_NAMES[0]}
								</button>
								<button
									className="gd-btn"
									type="button"
									disabled={!isAdmin}
									onClick={() => EventBus.emit("bot-add", 1)}
									style={{ flex: "1 1 110px", borderColor: teamCss(1) }}
								>
									+ {TEAM_NAMES[1]}
								</button>
								<button
									className="gd-btn"
									type="button"
									disabled={!isAdmin || azureBots === 0}
									onClick={() => EventBus.emit("bot-remove", 0)}
									style={{ flex: "1 1 110px" }}
								>
									− {TEAM_NAMES[0]}
								</button>
								<button
									className="gd-btn"
									type="button"
									disabled={!isAdmin || emberBots === 0}
									onClick={() => EventBus.emit("bot-remove", 1)}
									style={{ flex: "1 1 110px" }}
								>
									− {TEAM_NAMES[1]}
								</button>
							</div>
						)}
					</>
				) : (
					<div
						style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}
					>
						<button
							className="gd-btn"
							type="button"
							disabled={!isAdmin}
							onClick={() => EventBus.emit("bot-add", null)}
							style={{ flex: 1 }}
						>
							+ Add Bot
						</button>
						<button
							className="gd-btn"
							type="button"
							disabled={!isAdmin || bots.length === 0}
							onClick={() => EventBus.emit("bot-remove", null)}
							style={{ flex: 1 }}
						>
							− Remove Bot
						</button>
					</div>
				)}
				{!isAdmin ? (
					<p className="gd-setting-hint">
						Only the host and their admins can add or remove bots mid-match.
					</p>
				) : autoBalance ? (
					<p className="gd-setting-hint">
						Bots stay split evenly between sides while auto-balance is on.
					</p>
				) : (
					<p className="gd-setting-hint">
						Bots fill the side you choose — stack your team first, then add the
						opposition for a Player vs Bots match.
					</p>
				)}
			</div>

			{isCreator ? (
				<div
					className="gd-setting"
					style={{ borderBottom: "none", paddingBottom: 0 }}
				>
					<div className="gd-setting-head">
						<span>Admins — bots, auto-balance &amp; next match</span>
						<span className="gd-team-alive">creator can promote/demote</span>
					</div>
					<div
						style={{
							marginTop: 10,
							display: "flex",
							flexDirection: "column",
							gap: 6,
						}}
					>
						{humans.map((p) => (
							<div
								key={p.id}
								style={{
									display: "flex",
									alignItems: "center",
									justifyContent: "space-between",
									gap: 8,
									padding: "6px 8px",
									borderRadius: 6,
									background:
										p.id === myId
											? "rgba(14,195,201,0.12)"
											: "rgba(255,255,255,0.04)",
									border: `1px solid ${p.team !== null ? teamCss(p.team as TeamId) : "rgba(255,255,255,0.08)"}`,
								}}
							>
								<span
									style={{
										fontSize: 13,
										color:
											p.team !== null ? teamCss(p.team as TeamId) : undefined,
									}}
								>
									{p.name}
									{p.creator ? <span className="gd-tag">HOST</span> : null}
									{p.admin && !p.creator ? (
										<span className="gd-tag">ADMIN</span>
									) : null}
									{p.id === myId ? <span className="gd-tag">YOU</span> : null}
									{p.team !== null ? (
										<span className="gd-tag">
											{TEAM_NAMES[p.team as TeamId]}
										</span>
									) : null}
								</span>
								<button
									type="button"
									className={`gd-chip${p.admin ? " gd-chip-on" : ""}`}
									disabled={p.creator}
									title={p.creator ? "Creator keeps admin" : undefined}
									onClick={() =>
										EventBus.emit("admin-toggle", {
											targetId: p.id,
											admin: !p.admin,
										})
									}
									style={{ fontSize: 11, padding: "4px 10px" }}
								>
									{p.admin ? "Admin ✓" : "Make admin"}
								</button>
							</div>
						))}
					</div>
					<p className="gd-setting-hint">
						Admins persist until they leave; a leaving host passes the crown to
						the next human.
					</p>
				</div>
			) : isAdmin ? (
				<div
					className="gd-setting"
					style={{ borderBottom: "none", paddingBottom: 0 }}
				>
					<div className="gd-setting-head">
						<span>Players</span>
						<span className="gd-team-alive">{humans.length} humans</span>
					</div>
					<div
						style={{
							marginTop: 8,
							display: "flex",
							flexDirection: "column",
							gap: 4,
						}}
					>
						{humans.map((p) => (
							<div
								key={p.id}
								style={{
									display: "flex",
									justifyContent: "space-between",
									fontSize: 13,
									opacity: p.id === myId ? 1 : 0.85,
									padding: "4px 6px",
									background:
										p.id === myId ? "rgba(14,195,201,0.08)" : undefined,
									borderRadius: 4,
								}}
							>
								<span>
									{p.name}
									{p.creator ? <span className="gd-tag">HOST</span> : null}
									{p.admin ? <span className="gd-tag">ADMIN</span> : null}
									{p.id === myId ? <span className="gd-tag">YOU</span> : null}
								</span>
								<span
									style={{
										color:
											p.team !== null ? teamCss(p.team as TeamId) : undefined,
									}}
								>
									{p.team !== null ? TEAM_NAMES[p.team as TeamId] : ""}
								</span>
							</div>
						))}
					</div>
				</div>
			) : null}

			<button
				className="gd-btn"
				type="button"
				onClick={onBack}
				style={{ marginTop: 14 }}
			>
				Back
			</button>
		</>
	);
}
