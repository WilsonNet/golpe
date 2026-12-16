import { useEffect, useState } from "react";
import { GameCanvas } from "./GameCanvas";
import {
	isMenuShape,
	type LaunchParams,
	serializeLaunchParams,
} from "./game/online/launch";
import { installUiSounds, sound } from "./game/sound/facade";
import { ConnectionLost } from "./ui/ConnectionLost";
import { FightHud } from "./ui/FightHud";
import { MainMenu } from "./ui/MainMenu";
import { MatchOver } from "./ui/MatchOver";
import { MapMaker } from "./ui/mapmaker/MapMaker";
import { PLAYTEST_EXIT } from "./ui/mapmaker/Playtest";
import { NamePrompt } from "./ui/NamePrompt";
import { PauseMenu } from "./ui/PauseMenu";
import { PlayOfTheGame } from "./ui/PlayOfTheGame";
import { RoomPassword } from "./ui/RoomPassword";
import { Scoreboard } from "./ui/Scoreboard";
import { SpriteSlicer } from "./ui/SpriteSlicer";
import { TouchControls } from "./ui/TouchControls";
import { TrainingPanel } from "./ui/TrainingPanel";
import { Tutorial } from "./ui/Tutorial";
import { UltimateCinematic } from "./ui/UltimateCinematic";
import { VictoryCard } from "./ui/VictoryCard";
import { WaitingRoom } from "./ui/WaitingRoom";

/**
 * Both spellings of the flag, matched exactly as `Match` matches them.
 *
 * Read from the URL rather than asked of the game: the overlay mounts before
 * the Pixi application has finished its async boot, so asking the match would
 * mean rendering nothing on the first frame and flashing the panel in after it.
 * By the time `started` flips, the address bar already carries the committed
 * launch request, so reading here is reading the match the user asked for.
 */
function isTrainingMode(): boolean {
	const params = new URLSearchParams(window.location.search);
	return (
		params.get("training") === "true" || params.get("training-room") === "true"
	);
}

/**
 * `?tutorial=true` — the guided course.
 *
 * Read from the URL for the same reason the training flag is: the overlay
 * mounts before Pixi has finished booting, and the address bar already carries
 * the committed launch request. A tutorial is *also* a training room (see
 * `Match`), but it gets the coach instead of the scriptable dummy's menu —
 * a course that shipped with the dummy's behaviour dropdown on screen would be
 * handing a new player the answer sheet and the levers at the same time.
 */
function isTutorialMode(): boolean {
	return new URLSearchParams(window.location.search).get("tutorial") === "true";
}

/**
 * The sprite workshop: a dev tool, not a match. `?slicer=true` shows it
 * instead of the game — no Pixi, no server, just raw boards, a grid, clips
 * and exports. See `docs/sprite-slicer.md`.
 */
function isSlicerMode(): boolean {
	const params = new URLSearchParams(window.location.search);
	return params.get("slicer") === "true";
}

/**
 * The map maker: `?mapmaker=true` shows the editor instead of the game. Like
 * the slicer it is a page, not a match — its play-test boots the game in a
 * frame of its own. See specs/map-maker.md.
 */
function isMapMakerMode(): boolean {
	return new URLSearchParams(window.location.search).get("mapmaker") === "true";
}

/**
 * This page is the map maker's play-test, inside the editor's frame. Its
 * "exit" goes back to the editor rather than to a root menu nobody asked for.
 */
function isEmbeddedPlaytest(): boolean {
	return (
		window.parent !== window &&
		new URLSearchParams(window.location.search).get("map") === "draft"
	);
}

/**
 * The DOM overlay.
 *
 * Everything here is UI the canvas is the wrong tool for — a text field, a
 * sixteen-row table, a podium, and the fight HUD itself: ornate frames, text
 * that stays crisp at any DPR, CSS transitions for bars and pulses. The world
 * (nameplates, aim beam) stays in Pixi; the *screen* UI is all DOM. See the
 * `hud-design` skill for the split.
 *
 * The deathmatch overlays render in every mode, including training: they draw
 * nothing until the game emits a match status, and a training room never does.
 *
 * **The root is a menu, not a match.** A URL with no launch request shows the
 * menu; committing a choice writes the URL first and then boots the game, so
 * the address bar is always the truth (see `online/launch.ts`). A URL that
 * already asks for a match boots straight into it — no menu, no ceremony —
 * which is how shared links and every automated probe behave.
 */
function App() {
	const [started, setStarted] = useState(
		() => !isMenuShape(window.location.search),
	);

	// The soundtrack follows the page: the root menu is the title theme; a
	// match hands the music to the local fighter's theme (Match re-points it).
	useEffect(() => {
		installUiSounds();
		sound.setMusic("title");
	}, []);

	/** Commit a menu choice: make the URL the launch request, then boot. */
	const launch = (params: LaunchParams) => {
		const url = new URL(window.location.href);
		url.search = serializeLaunchParams(params);
		window.history.replaceState(null, "", url.toString());
		setStarted(true);
	};

	/** Back to the menu: drop the launch request from the URL, stop the game. */
	const exitToMenu = () => {
		if (isEmbeddedPlaytest()) {
			window.parent.postMessage(
				{ type: PLAYTEST_EXIT },
				window.location.origin,
			);
			return;
		}
		window.history.replaceState(null, "", window.location.pathname);
		setStarted(false);
	};

	if (isMapMakerMode()) {
		return (
			<div id="app">
				<MapMaker />
			</div>
		);
	}

	if (isSlicerMode()) {
		return (
			<div id="app">
				<SpriteSlicer />
			</div>
		);
	}

	if (!started) {
		return (
			<div id="app">
				<MainMenu onLaunch={launch} />
			</div>
		);
	}

	const tutorial = isTutorialMode();
	const training = isTrainingMode() || tutorial;

	return (
		<div id="app">
			{/* The HUD lives inside the canvas's own box, so it scales with the
			    arena instead of drifting off it. */}
			<GameCanvas>
				<FightHud training={training && !tutorial} />
				{/* Inside the canvas box, like the HUD, and for the same reason: a
				    lesson card sized in container units has to share the arena's box
				    or it drifts off the fight it is narrating. */}
				{tutorial ? <Tutorial onExitToMenu={exitToMenu} /> : null}
				{/* Inside the canvas box, like the HUD: the ceremony's letterbox frames
				    the *arena*, not the browser window, and a 4:3 game in a wide window
				    would otherwise get bars across the whole page. The victory card
				    sits under the Play of the Game overlay — the curtain closing is its
				    exit — so the two share the box and the z-order. */}
				<VictoryCard />
				<PlayOfTheGame />
			</GameCanvas>
			{/* A fixed overlay, not a page layout: the canvas keeps the page and
			    the deck's two hands float over the bottom corners. It draws nothing
			    unless this player is aiming like a controller — or a bare Menu pill
			    on a phone whose deck has been turned off. */}
			<TouchControls />
			{training && !tutorial ? <TrainingPanel /> : null}
			<Scoreboard />
			{/* Over the scoreboard, under the podium and the menu: a cutscene beats
			    a stat table, and nothing beats being able to leave. It is
			    `pointer-events: none` throughout, so it never takes a click from
			    anything it covers. */}
			<UltimateCinematic />
			<MatchOver />
			<NamePrompt />
			<RoomPassword />
			<ConnectionLost />
			{/* The opt-in lobby a room can boot into instead of straight into the
			    fight. It covers the frozen arena while the room gathers, edits its
			    card and rules, and disappears the moment the host starts the match. */}
			<WaitingRoom onExitToMenu={exitToMenu} />
			{/* Last, so it draws over the podium: a player who wants to rebind
			    something at the end of a match should not have to wait for the next
			    one to start. */}
			<PauseMenu onExitToMenu={exitToMenu} tutorial={tutorial} />
		</div>
	);
}

export default App;
