/**
 * The root menu: the page a stranger lands on.
 *
 * The game's options are a query string — precise, scriptable, and invisible to
 * anybody who has not read the docs. This menu is the discoverable face of the
 * same language: every button here *is* a URL, written with the same parser the
 * match reads at boot (`online/launch.ts`), so a commit cannot silently
 * configure something the game will not honour. What the address bar says after
 * a commit is exactly the link that would boot that match if it were shared.
 *
 * The home screen is **two columns, one decision each**, because eleven buttons
 * of equal weight made every choice look like every other choice — Hick's law
 * applied literally: fewer things to weigh, and nothing sharing a row.
 *
 * - **Play (left)** — Quick match (gold, the primary action), then Host, Join
 *   and the Map maker as quiet entries. Starting a fight is the job.
 * - **Your fighter (right)** — the name field, then the hero picker, the
 *   selected hero's blurb, and **Play <hero> Tutorial**: the course teaches
 *   this kit, so it belongs under the choice of kit rather than in a generic
 *   menu. Most players never need it; the one who does finds it where the
 *   choice is.
 * - **More** — a disclosure holding the rest: Practice, How to play, the Move
 *   list, Options, Graphics and Sound. Secondary by design: progressive
 *   disclosure is what keeps one short list from becoming a catalogue.
 * - **The first-time card** — one dialog, once per browser, offering the
 *   tutorial to a player with no lesson finished. The course is the card's
 *   biggest target because the player who needs it will not go looking; Skip
 *   is one click beneath it. Answering the card is remembered in
 *   `localStorage` (never the wire), so it cannot become a nag.
 *
 * The rules underneath stay the ones the whole screen is built on:
 *
 * - **The primary action is one click from the bare URL.** "Quick match" drops
 *   a stranger into a fight against a bot; everything else is a detour.
 * - **Hosting and joining are siblings, not parent and child.** They answer
 *   different questions ("set up a match" vs "enter a room that exists"), and
 *   one does not come before the other in any order that makes sense.
 * - **Options that exist for measuring stay behind a disclosure.** Arena size,
 *   score limits and ult charge are the language of probes; a host who wants
 *   them finds them, a player who does not never trips over them.
 *
 * Query parameters remain the authority. Any URL with a launch key boots
 * straight into the match it asks for, menu or no menu — which is how every
 * probe runs and how shared links behave.
 */

import { useEffect, useState } from "react";
import { lessonsOf, progressOf, tutorialFor } from "../game/campaign";
import { readStoredHero, storeHero } from "../game/heroPref";
import { type Action, bindings, codeLabel } from "../game/input/Bindings";
import { LIBRARY } from "../game/maps/library";
import type { LaunchParams } from "../game/online/launch";
import { setPendingPassword } from "../game/online/passwordStore";
import { httpBaseFor, resolveGameEndpoint } from "../game/online/regions";
import { ROOM_ID_RE } from "../game/online/room";
import { MAX_PASSWORD_LENGTH, MAX_PLAYERS } from "../game/online/types";
import { MAX_NAME, readStoredName, storeName } from "../game/playerName";
import { HERO_IDS, HEROES, type HeroId } from "../game/simulation/Heroes";
import type { MatchMode } from "../game/simulation/Teams";
import { mapScreens } from "../game/simulation/Tilemap";
import {
	dismissTutorialPromptForever,
	skipTutorialPromptForSession,
	tutorialPromptDismissed,
	tutorialPromptSkippedThisSession,
} from "../game/tutorialPrompt";
import { CP_SCREENS } from "../tweakables/control";
import { ULT_MAX_CAP } from "../tweakables/ultimate";
import { ControlsDialog } from "./ControlsDialog";
import { GraphicsSettings } from "./GraphicsSettings";
import { HalftoneSun } from "./HalftoneSun";
import { HUD_CSS } from "./hudStyles";
import { MoveList } from "./MoveList";
import { MENU_CSS } from "./menuStyles";
import { RepoLink } from "./RepoLink";
import { ServerBrowser } from "./ServerBrowser";
import { portraitUrl } from "./portrait";
import { SoundMixer } from "./SoundMixer";
import { ULTIMATE_CARDS } from "./ultimateCards";
import { Wordmark } from "./Wordmark";

/** The requested room's defaults, as the server would create them. */
const SCORE_LIMIT_FFA = 21;
const SCORE_LIMIT_TDM = 15;
/** Full-line captures to win a control match. */
const SCORE_LIMIT_CP = 3;
const TIME_LIMIT_SEC = 300;
const FREEZE_TIME_SEC = 4;

type View =
	| "home"
	| "host"
	| "join"
	| "howto"
	| "controls"
	| "graphics"
	| "moves"
	| "sound";

interface HostSettings {
	mode: MatchMode;
	/** Arena width in 800px screens. A team room floors this at 3. */
	screens: number;
	/** A library map's id (`maps/<id>/`), or null for the classic arena. */
	map: string | null;
	/** Opponents to seat. */
	bots: number;
	/** Keep the room topped up to N fighters, bots as ballast. 0 = off. */
	fill: number;
	scoreLimit: number;
	timeLimitSec: number;
	/** A team round's countdown, seconds. Only sent in a team match. */
	freezeTime: number;
	/** Ultimate charge every fighter starts with, 0..100. 0 = off. */
	ultCharge: number;
	/** `?private=true` — an unlisted room, hidden from quick match. */
	isPrivate: boolean;
	/**
	 * `?password=` — the room's password.
	 *
	 * A password implies a private room, exactly like the server does: a
	 * locked room a stranger can discover from a listing is a lock that
	 * advertises itself. The converse is not true — private without a
	 * password is a valid room too, and then the link is the whole invitation.
	 */
	password: string;
	/**
	 * Whether to put `?password=` in the invite link.
	 *
	 * Off by default — the password travels via `sessionStorage` so it never
	 * sits in history or a copied URL. A checked box opts into the old
	 * shareable-link shape for when the host *wants* the link to carry the
	 * key.
	 */
	sharePasswordInLink: boolean;
	/** `?autoBalance=true` — keep humans and bots split evenly between sides. */
	autoBalance: boolean;
}

const DEFAULT_SETTINGS: HostSettings = {
	mode: "ffa",
	screens: 1,
	map: null,
	bots: 0,
	fill: 0,
	scoreLimit: SCORE_LIMIT_FFA,
	timeLimitSec: TIME_LIMIT_SEC,
	freezeTime: FREEZE_TIME_SEC,
	ultCharge: 0,
	isPrivate: false,
	password: "",
	sharePasswordInLink: false,
	autoBalance: false,
};

/** The empty request — the base every menu choice adds one thing to. */
const NOTHING: LaunchParams = {
	room: null,
	server: null,
	region: null,
	ai: false,
	online: false,
	offline: false,
	training: false,
	tutorial: false,
	hero: null,
	botHero: null,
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
};

export function MainMenu({
	onLaunch,
}: {
	/** Commit a launch request: write the URL, then boot the match. */
	onLaunch: (params: LaunchParams) => void;
}) {
	const [view, setView] = useState<View>("home");
	const [name, setName] = useState(() => readStoredName() ?? "");
	// Who this player defaults to. The hero select writes it to localStorage
	// *and* into every launch request, so a commit and a preference agree.
	const [hero, setHero] = useState<HeroId>(() => readStoredHero());
	// True while quick match is asking the server which room is open. The one
	// place the menu is asynchronous: the primary action has to learn the room
	// id before it can write it into the URL.
	const [quickBusy, setQuickBusy] = useState(false);
	// How many rooms quick match could join right now — the live line on the
	// main event. Null until the server has answered once (or when it cannot):
	// the button then says what it does in general instead of guessing.
	const openRooms = useOpenRoomCount();
	const fitName = useFitName(hero);
	// The home page's one disclosure. Closed by default: the front page is a
	// short list of ways to *play*, and everything else is a detour a player
	// asks for rather than reads past.
	const [showMore, setShowMore] = useState(false);
	// How much of this hero's course is done. Snapshotted into state rather than
	// read off `localStorage` during the render, exactly like the bindings: a
	// compiled component memoises the values a render *reads*, and a store it
	// cannot see would freeze at whatever the first render happened to find.
	// Re-read when the hero changes, because the courses are per-hero — and the
	// menu remounts on the way back from a match, which is when the count moves.
	const [tutorialProgress, setTutorialProgress] = useState(() =>
		progressOf(lessonsOf(tutorialFor(hero)).map((l) => l.id)),
	);
	// The first-time card: offered once, to a browser that has not answered it
	// and has no lesson finished. Skipping it lasts the session; *Don't show
	// this again* and *Play the tutorial* are both remembered. The course is
	// the large target — the player who needs it is the one who would not look
	// for it — and Skip waits one click beneath.
	const [promptOpen, setPromptOpen] = useState(
		() =>
			!tutorialPromptDismissed() &&
			!tutorialPromptSkippedThisSession() &&
			tutorialProgress.done === 0,
	);
	useEffect(() => {
		setTutorialProgress(
			progressOf(lessonsOf(tutorialFor(hero)).map((l) => l.id)),
		);
	}, [hero]);

	const startTutorial = () => {
		// Accepting the offer answers it: the card has introduced the course,
		// and *More* keeps it reachable for the rest of this browser's life.
		dismissTutorialPromptForever();
		onLaunch({ ...NOTHING, tutorial: true, hero });
	};

	const answerPromptForever = () => {
		dismissTutorialPromptForever();
		setPromptOpen(false);
	};

	/** Skip is this tab's answer: it must not return on the next menu mount. */
	const skipPromptForNow = () => {
		skipTutorialPromptForSession();
		setPromptOpen(false);
	};

	const quickMatch = async () => {
		if (quickBusy) return;
		setQuickBusy(true);
		try {
			const room = await findOpenRoom();
			// An open room is joined by link, exactly as if it had been shared —
			// the URL carries `room=` and the game boots because the URL now
			// names one. With none open, the menu creates a fresh duel against a
			// single bot, which is itself an open room for the next player.
			onLaunch(
				room !== null
					? { ...NOTHING, room, hero }
					: { ...NOTHING, bots: 1, hero },
			);
		} finally {
			setQuickBusy(false);
		}
	};

	// Esc closes the first-time card first, then steps back through the menu;
	// on the home view with no card it does nothing. There is no game under this
	// screen, so there is nothing else for it to mean.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.code !== "Escape") return;
			if (promptOpen) {
				skipPromptForNow();
				return;
			}
			setView((v) => (v === "home" ? v : "home"));
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [promptOpen]);

	return (
		<div className={`gd-menu-page gm-page gm-view-${view}`}>
			<style>{HUD_CSS}</style>
			<style>{MENU_CSS}</style>
			<div className="gm-grain" aria-hidden="true" />
			<RisoInks />
			<div
				className={`gd-card gm-bill${view === "home" ? " gd-card-home" : ""}`}
			>
				{/* Registration crosshairs at the bill's corners: the furniture
				    of a printed sheet, and the frame the whole page hangs on. */}
				<span className="gm-reg gm-reg-tl" aria-hidden="true" />
				<span className="gm-reg gm-reg-tr" aria-hidden="true" />
				<span className="gm-reg gm-reg-bl" aria-hidden="true" />
				<span className="gm-reg gm-reg-br" aria-hidden="true" />

				{/* The masthead: the sliced wordmark, the one-line pitch under
				    it, and the repository mark in the sheet's top corner. On a
				    sub-view the same lockup shrinks and the wordmark becomes the
				    way home. */}
				<header className="gd-menu-head">
					<h1 className="gd-logo-title">
						{view === "home" ? (
							<Wordmark className="gd-logo" />
						) : (
							<button
								type="button"
								className="gm-home-link"
								onClick={() => setView("home")}
								aria-label="golpe — back to the menu"
							>
								<Wordmark className="gd-logo" />
							</button>
						)}
					</h1>
					<p className="gd-sub">
						A 2D swordfight, online first — the link is the invitation.
					</p>
					<RepoLink />
				</header>

				{view === "home" ? (
					// The bill: the main event and the undercard on the left, the
					// fighter printed big on the right. Every action inside a
					// column is full-width and stacked, so nothing reads as an
					// equal-weight pair. See `.gd-home` in menuStyles.
					<div className="gd-home">
						<div className="gd-home-main">
							<button
								className="gd-play-item gd-play-item-primary"
								type="button"
								onClick={quickMatch}
								aria-busy={quickBusy}
							>
								<strong>
									Quick match
									<Arrow />
								</strong>
								<span>
									{quickBusy
										? "Finding an open room…"
										: openRooms === null
											? "Join an open room, or start a duel against a bot."
											: openRooms > 0
												? `${openRooms} open ${openRooms === 1 ? "room" : "rooms"} right now — you join the busiest.`
												: "No open room right now — you start a duel against a bot."}
								</span>
								{openRooms !== null && openRooms > 0 && !quickBusy ? (
									<span className="gm-live" aria-hidden="true" />
								) : null}
							</button>

							<div className="gm-undercard">
								<button
									className="gd-play-item gd-play-item-compact"
									type="button"
									onClick={() => setView("host")}
								>
									<strong>Host a match</strong>
									<span>Mode, arena and rules — then share the link.</span>
									<Arrow />
								</button>
								<button
									className="gd-play-item gd-play-item-compact"
									type="button"
									onClick={() => setView("join")}
								>
									<strong>Join a match</strong>
									<span>A room id, a link, or the open-room list.</span>
									<Arrow />
								</button>
								{/* Building an arena is still play, so the map maker stays
								    on the front page rather than in the disclosure. It is a
								    link, not a launch: the editor is its own page. */}
								<a
									className="gd-play-item gd-play-item-compact"
									href="?mapmaker=true"
									data-testid="menu-mapmaker"
								>
									<strong>Map maker</strong>
									<span>Build an arena and send it as a pull request.</span>
									<Arrow />
								</a>
							</div>

							{/* The small print: practice and every settings page, one
							    labelled disclosure away. It names what is inside, so
							    nothing is hidden — it is only out of the way. */}
							<div className="gd-more">
								<button
									className="gd-more-toggle"
									type="button"
									aria-expanded={showMore}
									aria-controls="gm-more-body"
									onClick={() => setShowMore(!showMore)}
								>
									<Chevron open={showMore} />
									Practice, how to play, moves and settings
								</button>
								{showMore ? (
									<div className="gd-more-body" id="gm-more-body">
										<button
											className="gm-small-item"
											type="button"
											onClick={() =>
												onLaunch({ ...NOTHING, training: true, hero })
											}
										>
											<strong>Practice</strong>
											<span>A scriptable dummy and its menu.</span>
										</button>
										<button
											className="gm-small-item"
											type="button"
											onClick={() => setView("howto")}
										>
											<strong>How to play</strong>
											<span>Movement, the sword chain, the ultimate.</span>
										</button>
										<button
											className="gm-small-item"
											type="button"
											onClick={() => setView("moves")}
										>
											<strong>Move list</strong>
											<span>Every command for {HEROES[hero].name}.</span>
										</button>
										<button
											className="gm-small-item"
											type="button"
											onClick={() => setView("controls")}
										>
											<strong>Options</strong>
											<span>Aiming, gamepad, rebinding.</span>
										</button>
										<button
											className="gm-small-item"
											type="button"
											onClick={() => setView("graphics")}
										>
											<strong>Graphics</strong>
											<span>Skybox and platform art.</span>
										</button>
										<button
											className="gm-small-item"
											type="button"
											onClick={() => setView("sound")}
										>
											<strong>Sound</strong>
											<span>Master, music and effects.</span>
										</button>
									</div>
								) : null}
							</div>
						</div>

						{/* Who you are, printed big: the hero's plate, their name and
						    kit, the roster to change it, the name you fight under, and
						    the course that teaches this kit. */}
						<section
							className="gd-home-fighter"
							aria-labelledby="gm-fighter-name"
						>
							{/* Keyed by hero: a new pick re-prints the plate, so the
							    entrance runs again — the coral plate lands, then the
							    figure registers onto it. */}
							<div className="gm-plate" key={hero}>
								<HalftoneSun />
								<span
									className={`gm-plate-under gm-plate-under-${hero}`}
									aria-hidden="true"
								/>
								<img
									className="gm-plate-figure"
									src={portraitUrl(hero)}
									width={256}
									height={384}
									alt={`${HEROES[hero].name}, ready to fight`}
								/>
							</div>
							<div className="gm-fighter-card">
								<h2
									className="gm-fighter-name"
									id="gm-fighter-name"
									ref={fitName}
								>
									{HEROES[hero].name}
								</h2>
								<p className="gm-kit">
									{HEROES[hero].melee.label} · {HEROES[hero].ranged.label} ·{" "}
									{ULTIMATE_CARDS[hero].name.toUpperCase()} ·{" "}
									{HEROES[hero].item.label}
								</p>
								<p className="gd-hero-blurb">{HEROES[hero].blurb}</p>
								<fieldset
									className="gd-hero-pick"
									aria-label="Choose your fighter"
								>
									{HERO_IDS.map((id) => (
										<button
											key={id}
											type="button"
											className={`gd-hero-chip${hero === id ? " gd-hero-chip-on" : ""}`}
											aria-pressed={hero === id}
											onClick={() => {
												setHero(id);
												storeHero(id);
											}}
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
								</fieldset>
								<div className="gd-name-row">
									<label htmlFor="gd-name">Fighting as</label>
									<input
										id="gd-name"
										className="gd-input"
										value={name}
										maxLength={MAX_NAME}
										placeholder="your name"
										autoComplete="off"
										spellCheck={false}
										onChange={(e) => {
											setName(e.target.value);
											storeName(e.target.value.trim().slice(0, MAX_NAME));
										}}
									/>
								</div>
								{/* The course belongs to the fighter, not to a generic
								    menu: it teaches *this* kit, so it sits under the
								    picker and names the hero. */}
								<button
									className="gd-play-item gd-play-item-tutorial gd-play-item-compact"
									type="button"
									onClick={startTutorial}
								>
									<strong>
										Play {HEROES[hero].name} Tutorial
										{tutorialProgress.done > 0 ? (
											<span className="gd-badge">
												{tutorialProgress.done}/{tutorialProgress.total}
											</span>
										) : null}
									</strong>
									<span>One lesson at a time, against a live opponent.</span>
								</button>
							</div>
						</section>
					</div>
				) : null}

				{view === "home" ? null : (
					<div className="gm-sheet">
						{view === "host" ? (
							<HostForm
								onLaunch={onLaunch}
								onBack={() => setView("home")}
								hero={hero}
							/>
						) : null}

						{view === "join" ? (
							<JoinForm
								onLaunch={onLaunch}
								onBack={() => setView("home")}
								hero={hero}
							/>
						) : null}

						{view === "howto" ? (
							<HowToPlay onBack={() => setView("home")} />
						) : null}

						{view === "controls" ? (
							<>
								<h2 className="gd-title">Options</h2>
								<ControlsDialog onClose={() => setView("home")} />
							</>
						) : null}

						{view === "graphics" ? (
							<>
								<h2 className="gd-title">Graphics</h2>
								<p className="gd-sub">
									Visual comfort. Sky and platform choices apply immediately in
									a match.
								</p>
								<GraphicsSettings onClose={() => setView("home")} />
							</>
						) : null}

						{view === "sound" ? (
							<>
								<h2 className="gd-title">Sound</h2>
								<p className="gd-sub">
									Set the mix now — it applies immediately and is remembered.
								</p>
								<SoundMixer />
								<div className="gd-row-actions">
									<button
										className="gd-btn"
										type="button"
										onClick={() => setView("home")}
									>
										Back
									</button>
								</div>
							</>
						) : null}
					</div>
				)}

				{/* Off the home sheet each page prints its own picture, not the
				    home plate again: a host sees who they will fight as, a joiner
				    the cast they may meet, the guide a close-up. The settings are
				    tools and print none. Decoration only — the choice lives on home. */}
				{view === "host" ? (
					<aside className="gm-aside" aria-hidden="true">
						<div className="gm-plate">
							<HalftoneSun />
							<span className={`gm-plate-under gm-plate-under-${hero}`} />
							<img
								className="gm-plate-figure"
								src={portraitUrl(hero)}
								width={256}
								height={384}
								alt=""
							/>
						</div>
					</aside>
				) : null}
				{view === "join" ? (
					<aside className="gm-aside gm-aside-cast" aria-hidden="true">
						<HalftoneSun />
						{HERO_IDS.map((id) => (
							<span key={id} className="gm-cast-member">
								<span className={`gm-plate-under gm-plate-under-${id}`} />
								<img
									className="gm-plate-figure"
									src={portraitUrl(id)}
									width={256}
									height={384}
									alt=""
								/>
							</span>
						))}
					</aside>
				) : null}
				{view === "howto" ? (
					<aside className="gm-aside gm-aside-close" aria-hidden="true">
						<HalftoneSun />
						<span className={`gm-plate-under gm-plate-under-${hero}`} />
						<img
							className="gm-plate-figure"
							src={portraitUrl(hero)}
							width={256}
							height={384}
							alt=""
						/>
					</aside>
				) : null}

				<ServerStatus />
			</div>

			{view === "home" && promptOpen ? (
				// The one interruption the menu allows itself, and only ever once
				// per browser. A dialog because it is a question, not a section:
				// it is about this player, and the menu behind it is what they
				// came for. The course is the biggest thing in it — the player
				// who needs it would never go looking — and Skip waits below.
				<div
					className="gd-prompt-backdrop"
					role="presentation"
					onClick={(e) => {
						if (e.target === e.currentTarget) skipPromptForNow();
					}}
				>
					<div
						className="gd-prompt"
						role="dialog"
						aria-modal="true"
						aria-labelledby="gd-prompt-title"
					>
						<h2 className="gd-prompt-title" id="gd-prompt-title">
							First time?
						</h2>
						<p className="gd-prompt-body">
							Learn the moves that aren't on the buttons.
						</p>
						<div className="gd-prompt-actions">
							{/* The course is the biggest thing in the card: the player
							    who needs it is the one who would never go looking for
							    it. Skipping stays one click and one line below. */}
							<button
								className="gd-play-item gd-play-item-tutorial gd-prompt-play"
								type="button"
								autoFocus
								onClick={startTutorial}
							>
								<strong>Play {HEROES[hero].name} Tutorial</strong>
							</button>
							<button
								className="gd-btn gd-prompt-skip"
								type="button"
								onClick={skipPromptForNow}
							>
								Skip for now
							</button>
						</div>
						<button
							className="gd-prompt-never"
							type="button"
							onClick={answerPromptForever}
						>
							Don't show this again
						</button>
					</div>
				</div>
			) : null}

			{view === "moves" ? (
				<MoveList hero={hero} onClose={() => setView("home")} />
			) : null}
		</div>
	);
}

function NumberStepper({
	value,
	min,
	max,
	step = 1,
	onChange,
	id,
	"aria-label": ariaLabel,
}: {
	value: number;
	min: number;
	max: number;
	step?: number;
	onChange: (val: number) => void;
	id?: string;
	"aria-label"?: string;
}) {
	return (
		<div className="gd-stepper">
			<button
				type="button"
				className="gd-stepper-btn"
				disabled={value <= min}
				aria-label={`Decrease ${ariaLabel ?? "value"}`}
				onClick={() => onChange(Math.max(min, value - step))}
			>
				−
			</button>
			<input
				id={id}
				type="number"
				min={min}
				max={max}
				step={step}
				value={value}
				aria-label={ariaLabel}
				onChange={(e) => {
					const n = Number.parseInt(e.target.value, 10);
					onChange(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
				}}
			/>
			<button
				type="button"
				className="gd-stepper-btn"
				disabled={value >= max}
				aria-label={`Increase ${ariaLabel ?? "value"}`}
				onClick={() => onChange(Math.min(max, value + step))}
			>
				+
			</button>
		</div>
	);
}

/**
 * The host form: every choice a room's creator can make, defaults first.
 *
 * The summary line beneath the fields is the contract: it says, in one line,
 * the match the button is about to create — so a host sees the gulf between
 * "what I asked for" and "what the server will make" (a team room's three-screen
 * floor, for example) before committing rather than after.
 */
function HostForm({
	onLaunch,
	onBack,
	hero,
}: {
	onLaunch: (params: LaunchParams) => void;
	onBack: () => void;
	hero: HeroId;
}) {
	const [settings, setSettings] = useState(DEFAULT_SETTINGS);
	const [showAdvanced, setShowAdvanced] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [arenaNotice, setArenaNotice] = useState<{
		text: string;
		switchToMap: string | null;
	} | null>(null);

	const set = (patch: Partial<HostSettings>) =>
		setSettings((s) => ({ ...s, ...patch }));

	// A team room has a three-screen floor — wipe-out rounds need ground to give
	// and take. The constraint is enforced here so the form never commits a room
	// that would silently come back wider than it was asked for. A control room
	// is not a width at all: five screens, one point per screen, is the map.
	const isControl = settings.mode === "5cp";
	const minScreens = settings.mode === "tdm" ? 3 : 1;
	// A library map is its own width; one too narrow for teams cannot be
	// widened, so picking team deathmatch drops it back to the classic arena.
	const libraryMap = isControl
		? null
		: (LIBRARY.find(
				(m) =>
					m.id === settings.map &&
					(settings.mode !== "tdm" || mapScreens(m.spec) >= minScreens),
			) ?? null);
	const screens = isControl
		? CP_SCREENS
		: libraryMap
			? mapScreens(libraryMap.spec)
			: Math.max(minScreens, Math.min(settings.screens, 8));

	const commit = () => {
		const password = settings.password.trim().slice(0, MAX_PASSWORD_LENGTH);
		const isPrivate = settings.isPrivate || password.length > 0;
		// By default the password never appears in the address bar — it is
		// handed off via `sessionStorage` so history and a copied link do not
		// leak it. The checkbox opts into the shareable `?password=` shape.
		const shareInUrl = settings.sharePasswordInLink && password.length > 0;
		if (password.length > 0 && !shareInUrl) setPendingPassword(password);
		onLaunch({
			...NOTHING,
			hero,
			mode: settings.mode,
			screens: libraryMap ? undefined : screens,
			map: libraryMap?.id ?? null,
			bots: settings.bots,
			fill: settings.fill > 0 ? settings.fill : undefined,
			scoreLimit: settings.scoreLimit,
			timeLimitSec: settings.timeLimitSec,
			freezeTime: settings.mode === "ffa" ? undefined : settings.freezeTime,
			ultCharge: settings.ultCharge > 0 ? settings.ultCharge : undefined,
			password: shareInUrl ? password : null,
			isPrivate,
			autoBalance: settings.mode !== "ffa" && settings.autoBalance,
		});
	};

	const isPrivate = settings.isPrivate || settings.password.trim() !== "";
	const balanceTag =
		settings.mode !== "ffa" && settings.autoBalance ? " · auto-balance" : "";

	const summary = isControl
		? `5 control points · first side to ${settings.scoreLimit} captures · ${formatMinutes(settings.timeLimitSec)}${settings.bots > 0 ? ` · ${settings.bots} bots` : ""}${balanceTag}${isPrivate ? " · private" : ""}${settings.password.trim() !== "" ? " · passworded" : ""}`
		: settings.mode === "tdm"
			? `Team deathmatch · ${screens} screens · first side to ${settings.scoreLimit} rounds · ${settings.timeLimitSec}s of play per round fight, ${settings.freezeTime}s freezetime${settings.bots > 0 ? ` · ${settings.bots} bots` : ""}${balanceTag}${isPrivate ? " · private" : ""}${settings.password.trim() !== "" ? " · passworded" : ""}`
			: `Deathmatch · ${libraryMap ? `${libraryMap.spec.meta?.name} · ` : ""}${screens} ${screens === 1 ? "screen" : "screens"} · first to ${settings.scoreLimit} frags, or best score in ${formatMinutes(settings.timeLimitSec)}${settings.bots > 0 ? ` · ${settings.bots} bots` : ""}${isPrivate ? " · private" : ""}${settings.password.trim() !== "" ? " · passworded" : ""}`;

	return (
		<>
			<h2 className="gd-title">Host a match</h2>

			<div className="gd-field">
				<span className="gd-field-label">Mode</span>
				<div className="gd-choice">
					<button
						type="button"
						aria-pressed={settings.mode === "ffa"}
						className={`gd-chip${settings.mode === "ffa" ? " gd-chip-on" : ""}`}
						onClick={() => {
							setArenaNotice(null);
							set({ mode: "ffa", scoreLimit: SCORE_LIMIT_FFA });
						}}
					>
						Deathmatch
					</button>
					<button
						type="button"
						aria-pressed={settings.mode === "tdm"}
						className={`gd-chip${settings.mode === "tdm" ? " gd-chip-on" : ""}`}
						onClick={() => {
							const mapTooNarrow =
								settings.map !== null &&
								LIBRARY.some(
									(m) => m.id === settings.map && mapScreens(m.spec) < 3,
								);
							set({
								mode: "tdm",
								scoreLimit: SCORE_LIMIT_TDM,
								screens: Math.max(3, settings.screens),
								map: mapTooNarrow ? null : settings.map,
							});
							if (mapTooNarrow) {
								setArenaNotice({
									text: "Team deathmatch requires at least 3 screens — switched back to Classic.",
									switchToMap: null,
								});
							} else {
								setArenaNotice(null);
							}
						}}
					>
						Team deathmatch
					</button>
					<button
						type="button"
						aria-pressed={isControl}
						className={`gd-chip${isControl ? " gd-chip-on" : ""}`}
						onClick={() => {
							setArenaNotice(null);
							set({ mode: "5cp", scoreLimit: SCORE_LIMIT_CP, map: null });
						}}
					>
						5 Control Points
					</button>
				</div>
			</div>
			<p className="gd-field-note">
				{isControl
					? `Five points in a line between two bases. Stand on a pad to take it; a round is won at the enemy's last point. First side to ${settings.scoreLimit} captures.`
					: settings.mode === "tdm"
						? "Two sides, no friendly fire, wipe-out rounds. A team room always plays on at least three screens."
						: "Everyone for themselves. First to 21 frags or the best score in five minutes."}
			</p>

			{isControl || LIBRARY.length === 0 ? null : (
				<div className="gd-field">
					<span className="gd-field-label">Arena</span>
					<div className="gd-choice">
						<button
							type="button"
							aria-pressed={libraryMap === null}
							className={`gd-chip${libraryMap ? "" : " gd-chip-on"}`}
							onClick={() => {
								setArenaNotice(null);
								set({ map: null });
							}}
						>
							Classic
						</button>
						{LIBRARY.map((m) => {
							const mapS = mapScreens(m.spec);
							const tooNarrow = settings.mode === "tdm" && mapS < minScreens;
							return (
								<button
									key={m.id}
									type="button"
									aria-pressed={libraryMap?.id === m.id}
									aria-disabled={tooNarrow}
									title={
										tooNarrow
											? `${m.spec.meta?.name ?? m.id} is ${mapS} ${mapS === 1 ? "screen" : "screens"} wide — Team deathmatch requires at least 3 screens`
											: (m.spec.meta?.description ?? "")
									}
									className={`gd-chip${libraryMap?.id === m.id ? " gd-chip-on" : ""}${tooNarrow ? " gd-chip-disabled" : ""}`}
									onClick={() => {
										if (tooNarrow) {
											setArenaNotice({
												text: `${m.spec.meta?.name ?? m.id} is ${mapS} ${mapS === 1 ? "screen" : "screens"} wide — Team deathmatch requires at least 3 screens.`,
												switchToMap: m.id,
											});
											return;
										}
										setArenaNotice(null);
										set({ map: m.id });
									}}
								>
									{m.spec.meta?.name ?? m.id}
									{tooNarrow ? ` (${mapS}s)` : ""}
								</button>
							);
						})}
					</div>
				</div>
			)}
			{arenaNotice ? (
				<p className="gd-field-note gd-field-warn">
					{arenaNotice.text}
					{arenaNotice.switchToMap ? (
						<button
							type="button"
							className="gd-link-btn"
							onClick={() => {
								const mapId = arenaNotice.switchToMap;
								setArenaNotice(null);
								set({ mode: "ffa", scoreLimit: SCORE_LIMIT_FFA, map: mapId });
							}}
						>
							Switch to Deathmatch to play it
						</button>
					) : null}
				</p>
			) : settings.mode === "tdm" &&
				LIBRARY.some((m) => mapScreens(m.spec) < minScreens) ? (
				<p className="gd-field-note">
					Team deathmatch requires at least 3 screens — 1- and 2-screen maps are
					disabled.
				</p>
			) : null}

			{isControl ? (
				<p className="gd-field-note">
					The control arena is five screens — one point per screen — so the
					width is the map, not a setting.
				</p>
			) : libraryMap ? (
				<p className="gd-field-note">
					{libraryMap.spec.meta?.description ?? ""} {screens}{" "}
					{screens === 1 ? "screen" : "screens"} wide
					{libraryMap.spec.meta?.author
						? ` · by ${libraryMap.spec.meta.author}`
						: ""}
					.
				</p>
			) : (
				<div className="gd-field">
					<label className="gd-field-label" htmlFor="gd-screens">
						Arena width {settings.mode === "tdm" ? "(min 3 for teams)" : ""}
					</label>
					<NumberStepper
						id="gd-screens"
						min={minScreens}
						max={8}
						value={screens}
						aria-label="Arena width"
						onChange={(val) => set({ screens: val })}
					/>
				</div>
			)}
			<div className="gd-field">
				<label className="gd-field-label" htmlFor="gd-bots">
					Bots to fight
				</label>
				<NumberStepper
					id="gd-bots"
					min={0}
					max={MAX_PLAYERS - 1}
					value={settings.bots}
					aria-label="Bots to fight"
					onChange={(val) => set({ bots: val })}
				/>
			</div>
			{settings.mode !== "ffa" ? (
				<div className="gd-field">
					<label className="gd-field-label" htmlFor="gd-autobalance">
						<input
							id="gd-autobalance"
							type="checkbox"
							checked={settings.autoBalance}
							onChange={(e) => set({ autoBalance: e.target.checked })}
						/>{" "}
						Auto-balance teams
					</label>
					<p className="gd-field-note">
						Keep humans and bots split evenly between sides. Admins can toggle
						this mid-match.
					</p>
				</div>
			) : null}
			<div className="gd-field">
				<label className="gd-field-label" htmlFor="gd-score-limit">
					{isControl
						? "Captures to win"
						: settings.mode === "tdm"
							? "Rounds to win"
							: "Frags to win"}
				</label>
				<NumberStepper
					id="gd-score-limit"
					min={1}
					max={999}
					value={settings.scoreLimit}
					aria-label="Score limit"
					onChange={(val) => set({ scoreLimit: val })}
				/>
			</div>
			<div className="gd-field">
				<label className="gd-field-label" htmlFor="gd-time-limit">
					Match length (minutes)
				</label>
				<NumberStepper
					id="gd-time-limit"
					min={1}
					max={60}
					value={Math.round(settings.timeLimitSec / 60)}
					aria-label="Match length in minutes"
					onChange={(val) => set({ timeLimitSec: val * 60 })}
				/>
			</div>

			<div className="gd-field">
				<label className="gd-field-label" htmlFor="gd-private">
					<input
						id="gd-private"
						type="checkbox"
						checked={isPrivate}
						disabled={settings.password.trim() !== ""}
						onChange={(e) => set({ isPrivate: e.target.checked })}
					/>{" "}
					Private room — hidden from quick match
				</label>
				<p className="gd-field-note">
					{settings.password.trim() !== ""
						? "A password implies private, so this stays on while a password is set."
						: "Unlisted: friends can join by link, but strangers will not be sent here."}
				</p>
			</div>
			<div className="gd-field-stack">
				<div className="gd-password-row">
					<label className="gd-field-label" htmlFor="gd-password">
						Password <span className="gd-field-optional">(optional)</span>
					</label>
					<div className="gd-password-wrap">
						<input
							id="gd-password"
							className="gd-input gd-password-input"
							type={showPassword ? "text" : "password"}
							value={settings.password}
							maxLength={MAX_PASSWORD_LENGTH}
							placeholder="set a password"
							autoComplete="new-password"
							spellCheck={false}
							onChange={(e) =>
								set({
									password: e.target.value,
									isPrivate:
										e.target.value.trim() !== "" ? true : settings.isPrivate,
								})
							}
						/>
						{settings.password !== "" ? (
							<button
								className="gd-password-toggle"
								type="button"
								aria-pressed={showPassword}
								aria-label={showPassword ? "Hide password" : "Show password"}
								onClick={() => setShowPassword(!showPassword)}
							>
								{showPassword ? "Hide" : "Show"}
							</button>
						) : null}
					</div>
				</div>
				{settings.password.trim() !== "" ? (
					<label className="gd-field-label" htmlFor="gd-share-pw">
						<input
							id="gd-share-pw"
							type="checkbox"
							checked={settings.sharePasswordInLink}
							onChange={(e) => set({ sharePasswordInLink: e.target.checked })}
						/>{" "}
						Include password in invite link
					</label>
				) : null}
				<p className="gd-field-note">
					{settings.password.trim() !== "" ? (
						settings.sharePasswordInLink ? (
							<>
								The link will carry `?password=` — anyone with the link can
								join.
							</>
						) : (
							<>
								Not shown in the link by default — share the password
								separately.
							</>
						)
					) : isPrivate ? (
						<>Unlisted room: anyone with the link can join.</>
					) : (
						<>
							Optional — setting a password automatically makes the room
							private.
						</>
					)}
				</p>
			</div>

			<div className="gd-advanced">
				<button
					className="gd-advanced-toggle"
					type="button"
					aria-expanded={showAdvanced}
					onClick={() => setShowAdvanced(!showAdvanced)}
				>
					<Chevron open={showAdvanced} />
					Advanced — for practice and probes
				</button>
				{showAdvanced ? (
					<>
						<div className="gd-field">
							<label className="gd-field-label" htmlFor="gd-fill">
								Keep room filled to (0 = off)
							</label>
							<NumberStepper
								id="gd-fill"
								min={0}
								max={MAX_PLAYERS}
								value={settings.fill}
								aria-label="Keep room filled to"
								onChange={(val) => set({ fill: val })}
							/>
						</div>
						{settings.mode !== "ffa" ? (
							<div className="gd-field">
								<label className="gd-field-label" htmlFor="gd-freeze-time">
									Freezetime (seconds)
								</label>
								<NumberStepper
									id="gd-freeze-time"
									min={0}
									max={60}
									value={settings.freezeTime}
									aria-label="Freezetime in seconds"
									onChange={(val) => set({ freezeTime: val })}
								/>
							</div>
						) : null}
						<div className="gd-field">
							<label className="gd-field-label" htmlFor="gd-ult-charge">
								Ultimate charge floor (0–{ULT_MAX_CAP})
							</label>
							<NumberStepper
								id="gd-ult-charge"
								min={0}
								max={ULT_MAX_CAP}
								step={5}
								value={settings.ultCharge}
								aria-label="Ultimate charge floor"
								onChange={(val) => set({ ultCharge: val })}
							/>
						</div>
					</>
				) : null}
			</div>

			<p className="gd-summary">{summary}</p>

			<div className="gd-row-actions">
				<button
					className="gd-btn gd-btn-primary"
					type="button"
					onClick={commit}
				>
					Create match
				</button>
				<button className="gd-btn" type="button" onClick={onBack}>
					Back
				</button>
			</div>
		</>
	);
}

/**
 * The join form: one field for a room id or the whole link, plus the
 * server browser — the same `GET /rooms` quick match uses, but for
 * choosing rather than being chosen for.
 *
 * Rooms are addressed, so "joining" is naming the room — a shareable link or
 * its bare id are the same thing, and accepting both is what keeps a player
 * who was handed a URL from having to understand it. The browser is the
 * discoverable complement: what rooms are open, how busy they are, what mode
 * they play, and how far away they feel.
 */
function JoinForm({
	onLaunch,
	onBack,
	hero,
}: {
	onLaunch: (params: LaunchParams) => void;
	onBack: () => void;
	hero: HeroId;
}) {
	const [value, setValue] = useState("");
	const [error, setError] = useState("");

	const submit = (e: React.FormEvent) => {
		e.preventDefault();
		const id = roomIdFromInput(value);
		if (id === null || !ROOM_ID_RE.test(id)) {
			setError(
				"Room ids are letters, numbers, dashes and underscores. Paste the full link if you have it.",
			);
			return;
		}
		onLaunch({ ...NOTHING, room: id, hero });
	};

	return (
		<>
			<h2 className="gd-title">Join a match</h2>
			<p className="gd-join-hint">
				A host's link looks like{" "}
				<span className="gd-join-example">…/?room=abc-123</span>. Paste it here,
				or just type the room id. Or pick an open room below.
			</p>
			<form onSubmit={submit}>
				<input
					className="gd-input"
					value={value}
					placeholder="room id or link"
					autoComplete="off"
					spellCheck={false}
					onChange={(e) => {
						setValue(e.target.value);
						setError("");
					}}
				/>
				<div className="gd-row-actions">
					<button
						className="gd-btn gd-btn-primary"
						type="submit"
						disabled={value.trim() === ""}
					>
						Join
					</button>
					<button className="gd-btn" type="button" onClick={onBack}>
						Back
					</button>
				</div>
				<div className="gd-error">{error}</div>
			</form>

			<ServerBrowser onJoin={onLaunch} hero={hero} />
		</>
	);
}

/**
 * The controls reference.
 *
 * Rows are grouped into three named sections — getting around, fighting, the
 * match — because an ungrouped wall of key rows reads as clutter. Every row is
 * one sentence at most, and the advanced tactics (the butterfly, the massive's
 * frame data, the parry window's numbers) live in the Move list, whose full
 * cards exist for each: this page is for what a stranger needs before the
 * first fight, not for the whole manual.
 *
 * The rows read the *live* bindings, so a player who has rebound something sees
 * their own layout, not the manual's — a hint that lies about the button is
 * worse than no hint, and this one is the same store the game plays by.
 */
function HowToPlay({ onBack }: { onBack: () => void }) {
	// A snapshot of the live bindings, kept as state for the same reason the
	// controls dialog does: the rows read what a player has actually rebound,
	// and a render that read the store straight off would freeze them under the
	// React Compiler, whose memoisation only sees values the render reads.
	const [map, setMap] = useState(() => bindings.snapshot());
	useEffect(() => bindings.subscribe(() => setMap(bindings.snapshot())), []);

	const key = (action: Action) => {
		const code = map[action][0];
		return code ? codeLabel(code) : "—";
	};

	return (
		<>
			<h2 className="gd-title">How to play</h2>

			<div className="gd-section">
				<div className="gd-section-head">Getting around</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("left")}</span>
					<span className="gd-key">{key("right")}</span>
					<span>
						Walk. Double-tap a direction to dash — a flat line that carries
						across gaps and holds even in the air. In gun stance the same
						gesture is a tumble.
					</span>
				</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("jump")}</span>
					<span>
						Jump, and again in the air for a double jump — it refills on
						landing. Jump off a wall to climb it.
					</span>
				</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("sword")}</span>
					<span className="gd-key">{key("gun")}</span>
					<span>
						Stance — which weapon is in your hand. Sword is the default.
					</span>
				</div>
			</div>

			<div className="gd-section">
				<div className="gd-section-head">Fighting</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("attack")}</span>
					<span>
						Slash — or the gun's trigger, in gun stance. Tap again as each hit
						lands for the three-hit chain; the finisher knocks down.
					</span>
				</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("block")}</span>
					<span>
						Block. A fresh block parries a sword swing for 140ms and
						guard-breaks the attacker — but only on the side you face.
					</span>
				</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("uppercut")}</span>
					<span>Uppercut — unblockable, launches the target.</span>
				</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("item")}</span>
					<span>Item — your hero's throwable; uses are per life.</span>
				</div>
			</div>

			<div className="gd-section">
				<div className="gd-section-head">The match</div>
				<div className="gd-how-row">
					<span className="gd-key">{key("ultimate")}</span>
					<span>Ultimate — hold to aim, release to cast.</span>
				</div>
				<div className="gd-how-row">
					<span className="gd-key">Tab</span>
					<span className="gd-key">Esc</span>
					<span>Scoreboard · menu — hero, moves, controls and the room.</span>
				</div>
			</div>

			<p className="gd-how-note">
				For the detail — the butterfly, the Massive Strike's window, the parry's
				frame data — open the <strong>Move list</strong> back on the home
				screen. Every card has stats and a live preview.
			</p>

			<div className="gd-how-actions">
				<button className="gd-btn" type="button" onClick={onBack}>
					Back
				</button>
			</div>
		</>
	);
}

/**
 * The game server the menu should ask.
 *
 * `?server=` when a link named one, otherwise the page's own host on the page's
 * own protocol. Hardcoding `http://` made every check mixed content on the
 * deployed HTTPS site, so a perfectly healthy server read as offline and quick
 * match silently skipped its room lookup. The match itself already derives its
 * endpoint this way (`resolveGameEndpoint` + `httpBaseFor`); the menu must ask
 * the same question or the two disagree about what is running.
 */
function gameServerBase(): string {
	return httpBaseFor(
		resolveGameEndpoint(window.location.search, window.location.hostname),
		window.location.protocol,
	);
}

/**
 * Whether the game server on :9208 answers.
 *
 * The one failure a new player can do nothing about is a game that loads with
 * no server behind it — every mode except the offline escape hatch needs it, so
 * the menu says so up front instead of letting the match sit on "Connecting…".
 * Polled gently; it is a LAN game, and a server can appear while the menu is
 * open.
 */
function ServerStatus() {
	const [status, setStatus] = useState<"checking" | "online" | "offline">(
		"checking",
	);

	useEffect(() => {
		let cancelled = false;
		const check = async () => {
			try {
				const ctrl = new AbortController();
				const timer = window.setTimeout(() => ctrl.abort(), 2500);
				// The game server binds every interface on 9208, so the address a
				// player loaded the page from is the address its traffic uses too —
				// exactly like the game client, which is why the same expression
				// works here.
				const res = await fetch(`${gameServerBase()}/health`, {
					signal: ctrl.signal,
				});
				window.clearTimeout(timer);
				if (!cancelled) setStatus(res.ok ? "online" : "offline");
			} catch {
				if (!cancelled) setStatus("offline");
			}
		};
		check();
		const id = window.setInterval(check, 5000);
		return () => {
			cancelled = true;
			window.clearInterval(id);
		};
	}, []);

	return (
		<div className="gd-server">
			<span
				className={`gd-dot gd-dot-${status === "checking" ? "wait" : status === "online" ? "on" : "off"}`}
			/>
			<span>
				{status === "checking"
					? "Checking the game server…"
					: status === "online"
						? "Game server online"
						: "Game server offline — matches can't start until it is."}
			</span>
			<span className="gd-room">rooms are shared by link</span>
		</div>
	);
}

/**
 * The number of rooms quick match would consider, polled while the menu is
 * open. The same `GET /rooms` the button asks, so the count printed on the
 * main event and the room it joins can never disagree. Null when the server
 * has not answered — an absent count is not a zero.
 */
function useOpenRoomCount(): number | null {
	const [count, setCount] = useState<number | null>(null);
	useEffect(() => {
		let cancelled = false;
		const poll = async () => {
			try {
				const ctrl = new AbortController();
				const timer = window.setTimeout(() => ctrl.abort(), 2500);
				const res = await fetch(`${gameServerBase()}/rooms`, {
					signal: ctrl.signal,
				});
				window.clearTimeout(timer);
				if (!res.ok) throw new Error(String(res.status));
				const data = (await res.json()) as { rooms?: unknown[] | null };
				if (!cancelled) setCount(data.rooms?.length ?? 0);
			} catch {
				if (!cancelled) setCount(null);
			}
		};
		poll();
		const id = window.setInterval(poll, 5000);
		return () => {
			cancelled = true;
			window.clearInterval(id);
		};
	}, []);
	return count;
}

/**
 * Fit the vertical hero name to its plate.
 *
 * The name runs up the plate's edge at the stylesheet's ceiling size; a long
 * or wide name (ANANDS's A, N, D and S are twice the advance of IBIRIKI's Is)
 * would run off the top, and no per-character estimate covers both. So the
 * run is measured and the size scaled down until it fits — never up, so the
 * ceiling stays the stylesheet's. Re-fit on a new hero, a resize, and once the
 * webfont lands, since the fallback face measures differently.
 */
function useFitName(hero: HeroId) {
	const [el, setEl] = useState<HTMLElement | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies(hero): a new hero is new text to measure, though the effect reads it only through the DOM.
	useEffect(() => {
		if (!el) return;
		const refit = () => {
			el.style.fontSize = "";
			const box = el.getBoundingClientRect().height;
			const range = document.createRange();
			range.selectNodeContents(el);
			const run = range.getBoundingClientRect().height;
			if (run > box && run > 0) {
				const size = Number.parseFloat(getComputedStyle(el).fontSize);
				el.style.fontSize = `${Math.floor(size * (box / run) * 0.98)}px`;
			}
		};
		refit();
		document.fonts.ready.then(refit);
		window.addEventListener("resize", refit);
		return () => window.removeEventListener("resize", refit);
	}, [el, hero]);
	return setEl;
}

/**
 * The bill's four inks, as SVG filters the roster chips are printed through.
 *
 * A riso print has no full colour: the drum lays down flat inks and the stock
 * shows where none falls. So the portrait's luminance is mapped, in discrete
 * bands, onto Midnight (shadows and line), Coral, Sunflower and the unprinted
 * paper — the same four colours as the rest of the bill. A chip that is picked
 * or pointed at drops the filter: the proof comes back in colour, which is the
 * selection. The big plate is not inked: printed in four inks every hero came
 * out the same yellow figure, and a hero shooter's front page is its cast.
 *
 * One curve does not fit four heroes: Jeffs is a dark coat and printed as one
 * Midnight blob, Ibiriki a bright green body that never reached the shadow
 * ink. So each hero gets its own filter (`gm-riso-<hero>`), whose tones are
 * equalised from the portrait's own histogram before banding — every fighter
 * spends all four inks, whatever its palette.
 */
function RisoInks() {
	const [curves, setCurves] = useState<Partial<Record<HeroId, string>>>({});
	useEffect(() => {
		let live = true;
		for (const id of HERO_IDS) {
			const img = new Image();
			img.onload = () => {
				const curve = toneCurve(img);
				if (live && curve) setCurves((c) => ({ ...c, [id]: curve }));
			};
			img.src = portraitUrl(id);
		}
		return () => {
			live = false;
		};
	}, []);
	return (
		<svg className="gm-inks" width="0" height="0" aria-hidden="true">
			{HERO_IDS.map((id) => (
				<filter key={id} id={`gm-riso-${id}`} colorInterpolationFilters="sRGB">
					<feColorMatrix
						type="matrix"
						values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0"
					/>
					<feComponentTransfer>
						<feFuncR type="table" tableValues={curves[id] ?? "0 1"} />
						<feFuncG type="table" tableValues={curves[id] ?? "0 1"} />
						<feFuncB type="table" tableValues={curves[id] ?? "0 1"} />
					</feComponentTransfer>
					<feComponentTransfer>
						<feFuncR type="discrete" tableValues={RISO_TABLE.r} />
						<feFuncG type="discrete" tableValues={RISO_TABLE.g} />
						<feFuncB type="discrete" tableValues={RISO_TABLE.b} />
					</feComponentTransfer>
				</filter>
			))}
		</svg>
	);
}

/**
 * Luminance bands, darkest first: Midnight, Deep Water, Coral, Sunflower,
 * Paper, Paper. Sunflower used to take two of five bands and the unpicked
 * roster read as four yellow tiles; now it is one of six, the Deep Water band
 * sinks the mid-shadows into the chip's own stock, and the light tones are
 * unprinted paper — so the yellow chip is the picked one.
 */
const RISO_STOPS: readonly (readonly [number, number, number])[] = [
	[19, 34, 58],
	[47, 154, 169],
	[255, 91, 79],
	[255, 194, 26],
	[227, 243, 241],
	[227, 243, 241],
];
const riso = (i: 0 | 1 | 2) =>
	RISO_STOPS.map((c) => (c[i] / 255).toFixed(3)).join(" ");
const RISO_TABLE = { r: riso(0), g: riso(1), b: riso(2) };
const CURVE_POINTS = 32;
/** How far each portrait is pulled toward an even spread of the four inks. */
const EQUALISE = 0.5;

/**
 * The portrait's cumulative tone distribution over its opaque pixels, sampled
 * as an feFunc table: feeding a luminance through its own CDF spreads it
 * evenly, so the four bands each take about a quarter of the figure.
 */
function toneCurve(img: HTMLImageElement): string | null {
	const w = 64;
	const h = 96;
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.drawImage(img, 0, 0, w, h);
	const px = ctx.getImageData(0, 0, w, h).data;
	const bins = new Array<number>(CURVE_POINTS).fill(0);
	let total = 0;
	for (let k = 0; k + 3 < px.length; k += 4) {
		if ((px[k + 3] ?? 0) < 128) continue;
		const lum =
			(0.3 * (px[k] ?? 0) + 0.59 * (px[k + 1] ?? 0) + 0.11 * (px[k + 2] ?? 0)) /
			255;
		const bin = Math.min(CURVE_POINTS - 1, Math.floor(lum * CURVE_POINTS));
		bins[bin] = (bins[bin] ?? 0) + 1;
		total++;
	}
	if (total === 0) return null;
	// Half equalised, half the portrait's own tones: fully equalised, a
	// quarter of every figure went to paper and the faces washed out.
	let run = 0;
	const table = ["0"];
	bins.forEach((n, i) => {
		run += n;
		const own = (i + 1) / CURVE_POINTS;
		table.push((EQUALISE * (run / total) + (1 - EQUALISE) * own).toFixed(3));
	});
	return table.join(" ");
}

/** The bill's arrow: one drawn stroke, so every line ends the same way. */
function Arrow() {
	return (
		<svg className="gm-arrow" viewBox="0 0 24 24" aria-hidden="true">
			<path d="M3 12h16M13 5l7 7-7 7" />
		</svg>
	);
}

/** The disclosure's chevron, turned by its state rather than swapped. */
function Chevron({ open }: { open: boolean }) {
	return (
		<svg
			className={`gm-chevron${open ? " gm-chevron-open" : ""}`}
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			<path d="M9 5l7 7-7 7" />
		</svg>
	);
}

/** The room id a join input means, or null when it has nothing to offer. */
function roomIdFromInput(raw: string): string | null {
	const text = raw.trim();
	if (text === "") return null;
	try {
		// A full link: the room is the `room` parameter. Anything else — including
		// a link without one — is not a joinable id.
		const url = new URL(text, window.location.href);
		const room = url.searchParams.get("room");
		if (room !== null) return room;
	} catch {
		// Not a URL at all — treat it as a bare id.
	}
	return text;
}

/** 300 → "5 minutes". */
function formatMinutes(sec: number): string {
	const m = Math.round(sec / 60);
	return `${m} ${m === 1 ? "minute" : "minutes"}`;
}

/**
 * The id of a room quick match should join, or null when there is none open.
 *
 * Asked of the game server on :9208 — the same address the status line checks,
 * so the answer and the health read agree about what is running. "Open" is the
 * server's own `GameRoom.isOpen`: a room with a human in it and a free seat
 * that is not a probe, not a practice session and not mid-ceremony. The list
 * is sorted busiest-first, because joining a fight already going beats joining
 * an empty arena. A failure to ask (server down, or a fetch that hangs) falls
 * back to null and the menu creates a fresh room, which is the safe answer:
 * a bot duel needs the same server anyway, and the status line says so.
 */
async function findOpenRoom(): Promise<string | null> {
	try {
		const ctrl = new AbortController();
		const timer = window.setTimeout(() => ctrl.abort(), 2500);
		const res = await fetch(`${gameServerBase()}/rooms`, {
			signal: ctrl.signal,
		});
		window.clearTimeout(timer);
		if (!res.ok) return null;
		const data = (await res.json()) as { rooms?: { id?: string }[] | null };
		return data.rooms?.find((r) => typeof r?.id === "string")?.id ?? null;
	} catch {
		return null;
	}
}
