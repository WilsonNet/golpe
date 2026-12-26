/** Sprites are anchored at their centre; bodies are top-left — see `syncSpriteToBody`. */
const SPRITE_ANCHOR_CENTRE = 0.5;

/**
 * One match: the fixed-timestep loop, the entity world, and the wiring between
 * the simulation, the netcode and the renderer.
 *
 * This is the only place that knows about all of them. Systems read simulation
 * state and write presentation; the netcode owns truth; the simulation is pure.
 * Keeping the crossings in one file is what stops those responsibilities leaking
 * into each other — which is exactly how the old scene grew to 800 lines.
 *
 * A match holds **one local fighter and up to fifteen remote ones**. Remote
 * fighters come and go with the room's roster, and every one of them is an
 * ordinary entity whose `body` points at rolled-back simulation state — so the
 * same animation, sprite-sync and effect systems draw all sixteen with no second
 * code path.
 */

import { Container, Rectangle, type Renderer, Sprite } from "pixi.js";
import { SMOKE_RADIUS, SMOKE_REVEAL_MS } from "../tweakables/items.js";
import { BERSERK_FRACTION } from "../tweakables/passive.js";
import { AXE_CHARGE_MS, pelletDamageAt } from "../tweakables/ranged.js";
import type { PotgTraceRow, SmokeSnapshot } from "../types/global";
import { TutorialDirector, tutorialFor } from "./campaign";
import { type AIConfig, randomBotConfig } from "./characters/AIConfig";
import { EnemyBrain } from "./characters/EnemyBrain";
import type {
	AIInput,
	AIOutput,
	AllyInfo,
	ControlInfo,
	FoeInfo,
} from "./characters/types";
import { BulletSystem, type BulletTarget } from "./combat/BulletSystem";
import {
	CARRY_START_SUPPRESSION_FRAMES,
	DRAGON_DROP_SUPPRESSION_FRAMES,
	PhysicsDiagnostics,
	RESPAWN_CORRECTION_PX,
} from "./diagnostics/PhysicsDiagnostics";
import {
	measureReadability,
	measureSmoke,
	type ReadabilitySnapshot,
} from "./diagnostics/Readability";
import { EventBus } from "./EventBus";
import {
	animationStats,
	animationSystem,
	bindFxBodies,
	idleTexture,
	meleeFxSystem,
	nameplateSystem,
	shadowSystem,
	spriteSyncSystem,
} from "./ecs/systems";
import {
	createQueries,
	createWorld,
	type FighterEntity,
	type GameWorld,
	type Queries,
} from "./ecs/world";
import { HUD_EVENTS, type HudPrey, type HudState } from "./hud";
import { assistedAim } from "./input/AimAssist";
import { Input } from "./input/Input";
import { inputSettings } from "./input/Scheme";
import { resolveMap } from "./maps/library";
import { parseLaunchParams } from "./online/launch";
import type { NextMatchRequest } from "./online/nextMatch";
import { OnlineSession } from "./online/OnlineSession";
import { consumePendingPassword } from "./online/passwordStore";
import {
	httpBaseFor,
	type RegionEndpoint,
	resolveGameEndpoint,
	signallingUrlFor,
} from "./online/regions";
import { requestedRoomId, showMatchInUrl, showRoomInUrl } from "./online/room";
import {
	GAME_SERVER_PORT,
	type KillCause,
	type KillEventMsg,
	type MatchOverMsg,
	type RoomConfigMsg,
	type RoomConfigPatch,
} from "./online/types";
import { readStoredName, storeName } from "./playerName";
import { fetchPotgClip } from "./potg/clipSource";
import { POTG_BAR_FRACTION, type PotgShot } from "./potg/Director";
import { PotgReplay, type ReplaySample } from "./potg/Replay";
import { POTG_TAIL_MS } from "./potg/scoring";
import type {
	PotgAnnounce,
	PotgCastMember,
	PotgClip,
	PotgEvents,
	PotgTrackEntry,
} from "./potg/types";
import { AimLine } from "./render/AimLine";
import { AmmoPackFx } from "./render/AmmoPackFx";
import { bodyCentre, drawArena } from "./render/ArenaRenderer";
import { heroFrames, sheetScale, TEX, tex } from "./render/assets";
import { BlackHoleFx } from "./render/BlackHoleFx";
import { BlossomFx } from "./render/BlossomFx";
import { styleBullet } from "./render/bulletStyle";
import { ControlPointFx } from "./render/ControlPointFx";
import { DenyFx } from "./render/DenyFx";
import { DragonFx } from "./render/DragonFx";
import { type IbirikiFighterView, IbirikiFx } from "./render/IbirikiFx";
import { ItemFx } from "./render/ItemFx";
import { type ImpactEvent, MeleeFx } from "./render/MeleeFx";
import { Nameplates } from "./render/Nameplates";
import {
	drawPlatforms,
	platformArtDebug,
	type TilemapDebugState,
} from "./render/PlatformArt";
import { RootedFx } from "./render/RootedFx";
import { Shadows } from "./render/Shadows";
import { SpritePool } from "./render/SpritePool";
import type { Stage } from "./render/Stage";
import { type Backdrop, createBackdrop } from "./render/ThemeSky";
import { type ClampedFighter, TrapClampFx } from "./render/TrapClampFx";
import { tileStyleChoice } from "./render/tileStyle";
import { UltAimLine } from "./render/UltAimLine";
import {
	applyWorld,
	buildWorld,
	MAX_SCREENS,
	PLAYER_HEIGHT,
	PLAYER_WIDTH,
	type World,
} from "./simulation/Arena";
import {
	applyControlWorld,
	buildControlWorld,
	CONTROL_PADS,
} from "./simulation/ControlMap";
import {
	timeLeftMs,
	VICTORY_BREATHING_MS,
	VICTORY_HOLD_MS,
} from "./simulation/Deathmatch";
import {
	DEFAULT_HERO,
	HERO_IDS,
	HEROES,
	type HeroId,
	type HeroKit,
	isHeroId,
	kitFor,
} from "./simulation/Heroes";
import { smokeHidesFrom } from "./simulation/Items";
import {
	applyHitToDefender,
	applyMeleeResult,
	backstabDamage,
	bodyRect,
	bulletDistanceFromMuzzle,
	canFire,
	createPlayerState,
	fieldAffects,
	fieldFor,
	hasLineOfSight,
	isBehind,
	isFrozen,
	isKnockedDown,
	isStunned,
	MAX_HP,
	type MeleeAction,
	MS_PER_SECOND,
	meleePhase,
	NEUTRAL_INTENT,
	type PlayerIntent,
	type PlayerPosition,
	rectsOverlap,
	reserveRoundsFor,
	resolveMelee,
	type Singularity,
	singularityGrip,
	sweptThrustBox,
	tickPlayer,
	tickReload,
	ULT_MAX_CAP,
	ultCap,
} from "./simulation/Physics";
import {
	hostile,
	type MatchMode,
	TDM_MIN_SCREENS,
	type TeamId,
	teamName,
} from "./simulation/Teams";
import {
	applyTilemapWorld,
	mapKey,
	type TilemapSpec,
	themeOf,
	tilemapFromWorld,
	worldFromTilemap,
} from "./simulation/Tilemap";
import { sound } from "./sound/facade";
import { TrainingRoom } from "./training/TrainingRoom";

/**
 * How long a fighter's item-throw clip plays once the thrown item shows up —
 * the follow-through, not the wind-up: the client learns of a throw only
 * when the server's item appears. Presentation timing, not balance.
 */
const THROW_CLIP_MS = 320;

/**
 * The charge floor a tutorial room runs with, unless the URL says otherwise.
 *
 * The largest cap any ultimate arms at — full for every hero, so the ultimate
 * lesson can be attempted, failed and attempted again. Rupture's 150 is why
 * this is `ULT_MAX_CAP` rather than the universal 100: a lesson that stages
 * Ibiriki's ultimate has to hand him a meter his ultimate can actually spend.
 */
const TUTORIAL_ULT_CHARGE = ULT_MAX_CAP;

/** Client physics runs at a fixed 60Hz to match the server, whatever the display does. */
const PHYSICS_DT = 1 / 60;
const MAX_PHYSICS_STEPS = 5;
const RESET_DELAY_MS = 2000;

/** Longest a single rendered frame may simulate — a stall must not rubber-band the world. */
const MAX_FRAME_DT_S = 0.05;
/** ms per second, for converting a wall-clock difference into dt. */
const MILLIS_PER_SECOND = 1000;
/** How far a sound carries from the local fighter, world px — a screen is 800. */
const AUDIO_RANGE_PX = 900;
/** The pan sweep: a sound this far sideways fully hard-pans. */
const AUDIO_PAN_RANGE_PX = 700;
/** The music's bow for an denied ultimate, ms. */
const DUCK_DENY_MS = 400;
/** The music's bow for a cast — the freeze is at least this long, ms. */
const DUCK_ULTIMATE_MIN_MS = 1100;
/** The match-over fanfare owns this many ms of lowered music. */
const DUCK_MATCH_OVER_MS = 2600;
/** The play-of-the-game fanfare ducks this long, ms. */
const DUCK_POTG_MS = 1400;
/** The offline reload's dt clamp: a stall cannot reload the whole magazine at once. */
const MAX_RELOAD_STEP_SECONDS = 0.25;
/** HUD state is throttled to this cadence; the snapshot itself is the truth. */
const HUD_MIN_INTERVAL_MS = 50;
/** Frames of jitter measurement skipped after an announced teleport (the ultimate's pull). */
const TELEPORT_GRACE_FRAMES = 4;
/** The room-link hint waits out the FIGHT banner's 3.5s so the two narrations do not overlap. */
const SHARE_HINT_DELAY_MS = 4000;

/**
 * How far the follow camera may move in one rendered frame, in world px.
 *
 * Deliberately under `DIAG_JITTER_CAM` (15px): the diagnostic reads camera
 * scroll as a jitter signal, so a follow camera that outran the threshold on
 * a dash frame would report deliberate movement as a defect. 12px/frame is a
 * comfortable glide at 60fps and still keeps up with a walking fighter.
 */
const CAMERA_MAX_STEP_PX = 12;

/**
 * How long the replay's impact shake lasts on a scoring beat.
 *
 * Shorter than a sword impact's, because it fires under slow motion: the same
 * duration that reads as a thump at full speed reads as a wobble at 0.32x.
 */
const POTG_SHAKE_MS = 180;

function clamp(value: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, value));
}

const START_PLAYER_X = 100;
const START_PLAYER_Y = 480;
const START_ENEMY_X = 668;
const START_ENEMY_Y = 480;

/** The offline escape hatch's single opponent. Never used in an online match. */
const OFFLINE_FOE_ID = "offline-foe";
const LOCAL_ID = "local";
/** How many one-shot effects a frame of footage holds. */
function countEvents(events: PotgEvents): number {
	return Object.values(events).reduce((n, list) => n + list.length, 0);
}

/**
 * What the replay's actors are keyed under, so their effects, nameplates and
 * shadows can never collide with a live fighter's.
 */
const ACTOR_PREFIX = "potg:";

const NO_INTENT: PlayerIntent = { ...NEUTRAL_INTENT };

/** Translate a brain's decision into the intent the simulation consumes. */
function intentFromAI(output: AIOutput): PlayerIntent {
	return {
		left: output.moveLeft,
		right: output.moveRight,
		up: output.jump,
		attack: output.attack,
		block: output.block,
		uppercut: output.uppercut,
		swordStance: output.swordStance,
		face: output.face,
		dash: output.dash,
		ultimate: output.ultimate,
		item: output.item,
	};
}

function fightConfig(): AIConfig {
	return randomBotConfig();
}

/** A name for a client whose fighter is a bot, so the scoreboard is readable. */
const AI_NAME_MIN = 100;
const AI_NAME_SPAN = 900;
function aiClientName(): string {
	const n = AI_NAME_MIN + Math.floor(Math.random() * AI_NAME_SPAN);
	return `AI-${n}`;
}

/** Which map a room plays — see `Match.arenaKey`. */
function arenaKeyOf(mode: MatchMode, map: TilemapSpec | null): string {
	if (mode === "5cp") return "control";
	return map ? `map:${mapKey(map)}` : "classic";
}

export class Match {
	private readonly world: GameWorld = createWorld();
	private readonly queries: Queries;
	/**
	 * The arena geometry this client simulates, renders and aims against.
	 *
	 * One object shared by reference with the physics, the AI, the renderer and
	 * the diagnostics, so a wide room never has two geometries to drift. Built
	 * from `?screen=N`, then rebuilt in place from the `match` message — the
	 * server is the authority on a room's size, not the URL.
	 */
	private readonly arena: World = buildWorld(1);
	/**
	 * Which map `arena` currently holds: `classic`, `control`, or `map:<key>`
	 * for an authored map. Width cannot answer this — `screens === 5` is true
	 * of the control line, a five-screen classic arena and any five-screen
	 * authored map — so the seat correction keys on this.
	 */
	private arenaKey = "classic";
	/** The server has seated this client at least once. */
	private seated = false;
	/**
	 * The authored map this client asked for (`?map=`), resolved to a spec.
	 * Sent in the join; the server's sanitised copy is what is then played.
	 */
	private readonly launchMap: TilemapSpec | null;
	/** Logical view size (`app.screen`), for camera clamping. */
	private readonly view: { readonly width: number; readonly height: number };
	/**
	 * The parallax backdrop, rebuilt with the arena because it is a child of
	 * `stage.background` and a rebuilt arena owns that container.
	 */
	private skybox: Backdrop | undefined;
	/** The stable hook identity, so a destroyed match cannot delete its successor's. */
	private readonly skyboxHook = () => this.skybox?.debugState() ?? null;
	private skyboxUnsubscribe: (() => void) | undefined;
	/** The platform layer's last draw: style, map counts and tile-art state. */
	private readonly tilemapHook = (): TilemapDebugState => platformArtDebug();
	private tilemapUnsubscribe: (() => void) | undefined;
	private readonly fx: MeleeFx;
	private readonly blackHole: BlackHoleFx;
	private readonly plates: Nameplates;
	private readonly shadows: Shadows;
	private readonly aimLine: AimLine;
	private readonly ultAim: UltAimLine;
	private readonly denyFx: DenyFx;
	private readonly rootedFx: RootedFx;
	private readonly trapClampFx: TrapClampFx;
	private readonly controlFx: ControlPointFx;
	private readonly ammoPackFx: AmmoPackFx;
	private readonly items: ItemFx;
	private readonly input: Input;
	private readonly diagnostics: PhysicsDiagnostics;
	private readonly bullets: BulletSystem;

	private readonly local: FighterEntity;
	/** Every other fighter in the room, keyed by the id the server scores it under. */
	private readonly remotes = new Map<string, FighterEntity>();
	/** The offline escape hatch's opponent. Created only when there is no server. */
	private offlineFoe: FighterEntity | undefined;

	/**
	 * The game is online-first: every match runs through the authoritative
	 * server, including single-player. Playing it is dogfooding the netcode.
	 */
	private onlineMode = true;
	/** The local fighter is AI-driven (`?ai=true`), online or not. */
	private aiMode = false;
	/** Solo: the server fills the room with bots instead of matching humans. */
	private soloMatch = true;
	/**
	 * Training: the server fills the other slot with a *scriptable dummy*.
	 *
	 * Still online, still solo, still predicted and reconciled — the only
	 * difference is what decides the opponent's inputs. A client-side dummy would
	 * have been easier and worthless: it would bypass exactly the netcode the
	 * training room is used to test other things through.
	 */
	private trainingMode = false;
	/**
	 * Tutorial: a training room with a director in front of it (`?tutorial=true`).
	 *
	 * Implies `trainingMode` — the course is *played* in the practice room, on
	 * the server's scriptable dummy, so every lesson runs through the same
	 * prediction and reconciliation a real match does. This flag only decides
	 * who reconfigures the dummy: a player through the practice menu, or the
	 * lesson script. See specs/tutorial.md.
	 */
	private tutorialMode = false;
	/** Bots to seat in a solo room, and fighters to top a public room up to. */
	private botCount: number | undefined;
	private fillCount: number | undefined;
	private scoreLimit: number | undefined;
	private timeLimitMs: number | undefined;
	/** `?ultCharge=N`: what everybody in a freshly created room starts armed with. */
	private ultCharge: number | undefined;
	/**
	 * Which hero this client's own fighter plays. From `?hero=` (the menu's
	 * hero select writes it), or the Esc menu's hero select mid-match — the
	 * server confirms the change in the next snapshot, and this field follows
	 * the echo.
	 */
	private hero: HeroId = DEFAULT_HERO;
	/** `?botHero=` — the hero every bot in a room this client creates plays. */
	private botHero: HeroId | null = null;
	/**
	 * Which ruleset this room plays — a *proposal* until the server answers.
	 *
	 * `?mode=tdm` asks for team deathmatch; the room's creator decides, and
	 * `onSeated` replaces this with what the room actually is. A client that
	 * trusted its own URL would draw a team HUD over a free-for-all it had just
	 * joined by link.
	 */
	private mode: MatchMode = "ffa";
	/** `?freezeTime=S`: how long a team round's countdown lasts. Creator-only. */
	private freezeTime: number | undefined;
	/** `?capTime=S`: the middle point's capture seconds. Creator-only. */
	private capTime: number | undefined;
	/**
	 * `?password=`: this attempt's key to the room.
	 *
	 * For the client that creates the room it is the door the room is created
	 * with; for everybody after it is what the server compares against the
	 * room's hash. A wrong or missing one answers `room-locked`, and the scene
	 * asks the player for the key — see the RoomPassword overlay.
	 */
	private roomPassword: string | null = null;
	/**
	 * `?private=true`: a room this client creates stays out of quick match and
	 * any listing. Creator-only, like the other room properties.
	 */
	private privateRoom = false;
	/**
	 * `?autoBalance=true`: opt-in team auto-balance (humans with humans, bots
	 * with bots). Creator-only at launch; togglable mid-match by any admin.
	 */
	private autoBalance = false;
	/**
	 * `?waiting=true`: create the room in its waiting room. Creator-only; the
	 * server answers with the room's actual state in `match.config`.
	 */
	private waitingRoom = false;
	/**
	 * Which game server this match is played on.
	 *
	 * `?server=` names it outright (a cross-region link); otherwise the host
	 * the page came from, exactly as before regions existed. The same endpoint
	 * feeds the netcode, the POTG footage fetch and the status line, so a match
	 * addressed to São Paulo cannot ask US-E for its replay.
	 */
	private gameServer: RegionEndpoint = {
		region: "local",
		host: "localhost",
		port: GAME_SERVER_PORT,
	};
	private online: OnlineSession | undefined;
	private training: TrainingRoom | undefined;
	private tutorial: TutorialDirector | undefined;
	private dragonFx!: DragonFx;
	private blossomFx!: BlossomFx;
	private ibirikiFx!: IbirikiFx;

	private localBrain: EnemyBrain | undefined;
	private remoteBrain: EnemyBrain | undefined;

	private accumulator = 0;
	private localIntent: PlayerIntent = { ...NO_INTENT };
	private remoteIntent: PlayerIntent = { ...NO_INTENT };
	private aimAngle = 0;
	private diagSteps = 0;
	private resetAt = -1;
	private elapsed = 0;
	private playerName = "";
	/** The ultimate button's state last fixed step, for the dragon's release edge. */
	/**
	 * The room this client asked for, from `?room=` or freshly minted.
	 *
	 * A proposal. The server decides and says so in the `match` message, and the
	 * address bar is rewritten from that — see `online/room.ts`.
	 */
	private roomId = "";
	/** Torn down on destroy, so a remounted match does not connect twice. */
	private nameUnsubscribe: (() => void) | undefined;
	/** The one-time "your room link is in the address bar" narration timer. */
	private shareHintTimer: number | undefined;

	constructor(
		private readonly stage: Stage,
		canvas: HTMLCanvasElement,
		/** Logical view size — `app.screen`, never the canvas backing store. */
		screen: { readonly width: number; readonly height: number },
	) {
		// The launch request, read once and used for every choice below. This is
		// the same parser the main menu writes the URL with, so a menu commit and a
		// hand-typed link can never disagree — see `online/launch.ts`.
		const launch = parseLaunchParams(window.location.search);
		// `?screen=N` widens the arena to N 800px screens. The URL proposes; the
		// room decides (the creator's value sticks, and the `match` message says
		// what it actually is), so the authoritative correction happens on
		// `onSeated`.
		const rawScreens = launch.screens;
		// `?mode=tdm` only decides how wide to build the arena before connecting.
		// A team room has a three-screen floor, and building one screen first
		// would draw the whole level twice — once wrong.
		//
		// `?mode=5cp` is stronger than that: the control arena is not the classic
		// one at some width, it is its own map — five screens with a point on each
		// — so the client builds *that* before connecting and corrects on seating
		// exactly like the width case.
		const wantsControl = launch.mode === "5cp";
		const wantsTeams = launch.mode === "tdm";
		const askedScreens =
			rawScreens === undefined
				? 1
				: Math.max(1, Math.min(rawScreens, MAX_SCREENS));
		// `?map=` is an authored map — built now, before connecting, for the same
		// reason the control line is. A practice room has its own arena.
		this.launchMap =
			wantsControl || launch.training || launch.tutorial
				? null
				: resolveMap(launch.map);
		this.arena = wantsControl
			? buildControlWorld()
			: this.launchMap
				? worldFromTilemap(this.launchMap)
				: buildWorld(
						wantsTeams ? Math.max(askedScreens, TDM_MIN_SCREENS) : askedScreens,
					);
		// Which map this is, remembered. Width is not identity: a classic arena
		// five screens wide and the control map share `screens === 5` and differ
		// everywhere else, so the seat correction below has to compare *this*.
		this.arenaKey = arenaKeyOf(wantsControl ? "5cp" : "ffa", this.launchMap);
		this.view = screen;
		// `?hero=` picks who this client plays before the room exists. Invalid
		// values fall back to the default rather than failing to boot.
		this.hero = isHeroId(launch.hero) ? launch.hero : DEFAULT_HERO;
		// The Esc menu and the move list ask this, not the stored preference.
		EventBus.emit("local-hero", this.hero);
		this.botHero = launch.botHero;
		// The hero picked the moment the match boots owns the music — each
		// fighter has a theme. The menu's title theme hands off under the
		// engine's crossfade; `onLocalHero` re-points it mid-match.
		sound.setMusic(this.hero);
		this.redrawArena();
		// Graphics → Skybox swaps the backdrop live. The simulation never hears
		// this event; it only rebuilds the presentation container around the
		// new textures, exactly as an arena resize does.
		this.skyboxUnsubscribe = EventBus.on("skybox-changed", (() =>
			this.refreshSkybox()) as never);
		// Graphics → Platforms applies live too, but only the arena container is
		// rebuilt. The sky, camera and simulation do not notice.
		this.tilemapUnsubscribe = EventBus.on("tile-style-changed", (() =>
			this.refreshPlatforms()) as never);

		this.queries = createQueries(this.world);
		this.fx = new MeleeFx(stage.effects, stage);
		// Two layers: the hole itself goes *behind* the fighters and its particles in
		// front of them. See `BlackHoleFx` — a 150px black disc drawn over the actors
		// hid the fighters it was holding.
		this.blackHole = new BlackHoleFx(stage.field, stage.effects, stage);
		// The dragon rides in the effects layer too: it is a wake that follows
		// the rider, never a field the arena has to make room for.
		this.dragonFx = new DragonFx(stage.field, stage.effects);
		// The Death Blossom: a ring and an area under the fighters (the same
		// reason the hole's core sits behind them) and the heaviest particle
		// budget in the game in front of them.
		this.blossomFx = new BlossomFx(stage.field, stage.effects, stage);
		// Ibiriki: axes are projectiles that stay, and his charges, berserk
		// and curse are effects over the fighters.
		// Their own layer, above the bullets': a replay hides the live bullets as
		// a layer and still has axes of its own to draw.
		const axes = new Container();
		stage.shake.addChildAt(
			axes,
			stage.shake.getChildIndex(stage.projectiles) + 1,
		);
		this.ibirikiFx = new IbirikiFx(
			stage.effects,
			axes,
			stage,
			() => this.arena,
		);
		// The control pads: arena furniture under every field effect, so a
		// fighter standing on an objective still reads over its colour.
		this.controlFx = new ControlPointFx(stage.field);
		// The map's supply, above the pads and under the fighters: a crate a
		// fighter runs through should read as theirs for the taking, never as
		// something standing in front of them.
		this.ammoPackFx = new AmmoPackFx(stage.field);
		this.plates = new Nameplates(stage.nameplates, this.arena);
		// Between the arena and the fighters: a shadow falls on the ledge below and
		// is never drawn over the feet that cast it. See `Stage.shadows`.
		this.shadows = new Shadows(stage.shadows, this.arena);
		// In the nameplate layer, which is inside the camera and drawn last: the beam
		// tracks a moving fighter, and one buried behind a ledge or a spark answers
		// nothing. It is under the plates themselves because a name is worth more.
		this.aimLine = new AimLine(stage.nameplates);
		// Same layer, same reason: it tracks a moving fighter inside the camera.
		// The ultimate's aim arc is only ever shown while its button is held, so
		// it never competes with the ordinary beam.
		this.ultAim = new UltAimLine(stage.nameplates);
		// Same layer again: the DENY caption is a world-space splash over the
		// fighter who denied the ultimate, and it must never be buried behind a
		// sprite it is announcing.
		this.denyFx = new DenyFx(stage.nameplates);
		// And the ROOTED caption, the Jumanji half of the same register — a trap
		// springing is a moment worth shouting over the fighter it just caught.
		this.rootedFx = new RootedFx(stage.nameplates);
		this.trapClampFx = new TrapClampFx(stage.field, stage.effects);
		// The items: HE grenades fly in the projectile layer, their blasts in the
		// effects layer, and the traps sit on the floor under the fighters — a
		// pad you can see is the whole of the counterplay.
		this.items = new ItemFx(stage.field, stage.effects, this.arena, stage);
		this.bullets = new BulletSystem(
			stage.projectiles,
			tex(TEX.fireball),
			this.arena,
		);
		this.diagnostics = new PhysicsDiagnostics(
			() => (this.onlineMode ? "online" : "offline"),
			() => this.online?.netSummary() ?? null,
			this.arena,
			// The team brain's own report: role, stance usage, ally distance.
			// Measured here so the team probe can assert that a side actually
			// split into complementary jobs rather than mirroring.
			() => {
				const brain = this.localBrain;
				if (!brain || !this.online?.connected || this.online.myTeam === null) {
					return null;
				}
				return {
					team: this.online.myTeam,
					...brain.getInsight(),
				};
			},
		);

		this.local = this.spawnFighter(
			LOCAL_ID,
			true,
			START_PLAYER_X,
			START_PLAYER_Y,
			1,
		);

		this.input = new Input(
			canvas,
			// A live view: the getters are read on every aim, so a resized window or
			// a scrolled camera is accounted for without re-plumbing anything.
			{
				get width() {
					return screen.width;
				},
				get height() {
					return screen.height;
				},
				get cameraX() {
					return stage.cameraX;
				},
				get cameraY() {
					return stage.cameraY;
				},
			},
			() => this.toggleAiVsAi(),
		);
		this.installDebugHooks();

		this.aiMode = launch.ai;
		// Which game server, from the URL — or the page's own host. There is no
		// matchmaking queue and no region hop: sharing the link is how two
		// people end up in the same match, on the same server.
		this.gameServer = resolveGameEndpoint(
			window.location.search,
			window.location.hostname,
		);
		// Which room, from the URL — or a new one. There is no matchmaking queue:
		// sharing the link is how two people end up in the same match.
		this.roomId = requestedRoomId();
		// Vestigial, and kept only for the status line and the debug hooks. Rooms are
		// addressed by id, so there is no "solo" placement to choose — and bots are
		// opt-in, so this no longer decides how a room is filled either. Every room is
		// served, predicted, reconciled, and a room somebody else can be sent to.
		this.soloMatch = !launch.online;
		// `?offline=true` is an escape hatch for working without a game server. It
		// is not the supported path — it bypasses the netcode entirely.
		this.onlineMode = !launch.offline;
		// The tutorial is played in a training room, so it *is* one: the dummy,
		// the single-human seating and the server-side scripting are exactly what
		// a lesson needs, and a second kind of room would be a second thing to
		// keep working.
		this.tutorialMode = launch.tutorial;
		this.trainingMode = launch.training || launch.tutorial;
		// `bots=0` is meaningful — an empty room — so it cannot go through the
		// positive-integer parser the other counts use.
		this.botCount = launch.bots;
		this.fillCount = launch.fill;
		// Shortened rules, for a probe. Honoured server-side only for the client that
		// *creates* the room, so a latecomer cannot end a match already in progress.
		this.scoreLimit = launch.scoreLimit;
		// `?ultCharge=N` seats everybody with N charge. Creator-only server-side,
		// like the shortened rules — see specs/ultimate.md. Zero is the real
		// default and a legitimate thing to ask for explicitly.
		this.ultCharge = launch.ultCharge;
		// A course that teaches the ultimate cannot ask a new player to earn one
		// first: the meter takes minutes, and the lesson is the *cast*. The
		// practice room's charge floor already exists for exactly this, so the
		// tutorial asks for it rather than inventing a second way to be armed.
		if (this.tutorialMode && this.ultCharge === undefined)
			this.ultCharge = TUTORIAL_ULT_CHARGE;
		// Both spellings, like `training`, and both are only a request.
		this.mode = launch.mode ?? "ffa";
		// Zero is a legitimate request — "no countdown, start fighting" — so this
		// goes through the parser that accepts it.
		this.freezeTime = launch.freezeTime;
		this.capTime = launch.capTime;
		// The room's door and its key: the creator's password becomes the room's
		// lock, and everybody after carries theirs in the same parameter. By
		// default the password never appears in the address bar — it is handed
		// off via `sessionStorage` so a history entry or a copied link does not
		// leak it. A manually typed `?password=` still works as a fallback for
		// old share links.
		{
			const v = consumePendingPassword();
			let stored: string | null = null;
			if (v !== null) {
				const t = v.trim();
				stored = t ? t.slice(0, 64) : null;
			}
			this.roomPassword = launch.password ?? stored;
		}
		this.privateRoom = launch.isPrivate;
		this.autoBalance = launch.autoBalance;
		this.waitingRoom = launch.waiting;
		const timeLimitSec = launch.timeLimitSec;
		this.timeLimitMs =
			timeLimitSec === undefined ? undefined : timeLimitSec * MS_PER_SECOND;

		if (this.trainingMode) {
			// A training room is an ordinary online, single-human match by
			// construction. `?offline=true&training=true` is not a mode: offline
			// bypasses the server, and the dummy lives there.
			this.onlineMode = true;
			this.soloMatch = true;
		}

		if (this.onlineMode) this.beginOnline();
		else {
			this.offlineFoe = this.spawnFighter(
				OFFLINE_FOE_ID,
				false,
				START_ENEMY_X,
				START_ENEMY_Y,
				-1,
				// The offline foe plays the mirror hero, so the escape hatch
				// exercises both kits without needing a server.
				this.foeHero(),
			);
			// No server, so no roster to be named by.
			this.offlineFoe.fighter.name = "Rival";
			this.local.fighter.name = "You";
			// A new life is a new magazine — and a match that has not started
			// is a life that just began. The online bodies spawn with a full
			// mag because `createPlayerState` fills them from the kit; the
			// escape hatch's own counters are only filled by `resetFight`, so
			// without this a fresh offline match opened at 0/30 and the gun
			// could not fire until somebody died. (The reload used to mask it
			// by silently refilling an empty mag in sword stance.)
			this.localAmmo = kitFor(this.hero).ranged.magazine;
			this.localReserve = reserveRoundsFor(kitFor(this.hero).ranged);
			this.remoteAmmo = kitFor(this.foeHero()).ranged.magazine;
			this.remoteReserve = reserveRoundsFor(kitFor(this.foeHero()).ranged);
			this.localReload = 0;
			this.remoteReload = 0;
			if (this.aiMode) this.startOfflineAi();
		}

		EventBus.emit("current-scene-ready", this);
		this.installHeroSelect();
		this.installRoomControls();
	}

	// =========================================================
	//  SETUP
	// =========================================================

	private spawnFighter(
		id: string,
		local: boolean,
		x: number,
		y: number,
		facing: number,
		hero: HeroId = this.hero,
	): FighterEntity {
		// The strip's idle frame comes from the hero's own clip table — see
		// `HERO_CLIPS` in ecs/systems.ts, where `left-idle` and `right-idle`
		// name each hero's own frames. The scale comes from the sheet's own
		// cells, so Anands' hand-drawn 168x152 art draws at the same size the
		// collider has always been.
		const idleTex = idleTexture(hero, facing);
		const sprite = new Sprite(idleTex ?? heroFrames(HEROES[hero].sheet)[4]);
		sprite.anchor.set(SPRITE_ANCHOR_CENTRE);
		sprite.scale.set(sheetScale(HEROES[hero].sheet));
		this.stage.actors.addChild(sprite);

		const entity = this.world.add({
			key: id,
			// The name is filled in from the roster once it arrives; until then a
			// plate shows a bar and no label, which is honest — nobody has told this
			// client who that is yet.
			// No side until a snapshot says otherwise, which is also what every
			// fighter in a free-for-all keeps for the whole match.
			fighter: {
				id,
				local,
				hp: HEROES[hero].maxHp,
				maxHp: HEROES[hero].maxHp,
				name: "",
				team: null,
				hero,
			},
			body: createPlayerState(x, y, facing),
			sprite,
			anim: { clip: "right-idle", frame: 0, elapsedMs: 0 },
		}) as FighterEntity;

		// Bind the new fighter's sprite for impact punches. Re-binding every fighter
		// is cheap and keeps one code path, rather than a special case for the ones
		// that existed at construction time.
		bindFxBodies(this.queries, this.fx);
		return entity;
	}

	/** Put a fighter in another hero's sheet: the texture, the scale, the clip. */
	private wearHero(entity: FighterEntity, hero: HeroId) {
		entity.fighter.hero = hero;
		entity.fighter.maxHp = HEROES[hero].maxHp;
		const idleTex = idleTexture(hero, entity.body.facing);
		if (idleTex) entity.sprite.texture = idleTex;
		entity.sprite.scale.set(sheetScale(HEROES[hero].sheet));
		entity.anim = { clip: "right-idle", frame: 0, elapsedMs: 0 };
	}

	/**
	 * A fighter left the room.
	 *
	 * Sprites and effect sprites are destroyed rather than hidden. Sixteen slots
	 * on a server that runs for hours means fighters churn, and three leaked
	 * effect sprites per departure is the kind of leak that only shows up long
	 * after anyone is looking.
	 */
	private despawnFighter(id: string) {
		const entity = this.remotes.get(id);
		if (!entity) return;
		this.remotes.delete(id);
		entity.sprite.destroy();
		this.world.remove(entity);
		this.fx.forget(id);
		this.plates.forget(id);
		this.shadows.forget(id);
	}

	/**
	 * Compose and emit the HUD's view of the fight.
	 *
	 * The React HUD subscribes to `hud-state`; this is the only emitter. Sent at
	 * snapshot cadence (50ms) — the data it carries is server-owned and moves no
	 * faster — plus immediately whenever damage lands, the stance changes or a
	 * name arrives, so the player's own hit never waits out the throttle.
	 */
	private lastHudSentAt = -1;
	private lastHudStance: HudState["stance"] = "sword";
	private lastHudName = "";
	private lastHudHero: HudState["hero"] = "lia";
	private lastPreyCount = 0;

	/**
	 * Ibiriki's bleeding prey, in screen fractions off the same camera the HUD
	 * is drawn against. Only a kit with the passive gets the list; a prey below
	 * the berserk line is the one worth pointing at, and it stays in the list
	 * when it is outside the frame so the HUD can pin the marker to the edge.
	 */
	private hudPrey(): HudPrey[] {
		if (kitFor(this.hero).passive !== "bloodlust") return [];
		const view = this.input.viewport;
		const prey: HudPrey[] = [];
		for (const entity of this.queries.drawnFighters) {
			if (entity.fighter.local) continue;
			const hp = entity.fighter.hp;
			if (hp <= 0) continue;
			const fraction = entity.fighter.maxHp > 0 ? hp / entity.fighter.maxHp : 0;
			if (fraction > BERSERK_FRACTION) continue;
			if (!hostile(this.local.fighter.team, entity.fighter.team)) continue;
			const at = entity.renderPos ?? entity.body;
			const centre = bodyCentre(at.x, at.y);
			prey.push({
				id: entity.fighter.id,
				hp: fraction,
				screenX: (centre.x - this.stage.cameraX) / view.width,
				screenY: (centre.y - this.stage.cameraY) / view.height,
			});
		}
		return prey;
	}

	private emitHud(force = false) {
		const session = this.online;
		const foeId = this.online?.primaryRemoteId ?? "";
		// The magazine and the reload bar. Online, the local body carries the
		// server's authoritative ammo (reconciled like everything else); the
		// offline escape hatch keeps its own counters. A clip reload fills the
		// whole magazine in one action, so the bar runs against the single
		// `reloadMs`; a shell reload loads a round per cycle, so the bar
		// includes the round being pumped. Either way it reads "how full is
		// the gun becoming".
		const ranged = kitFor(this.hero).ranged;
		const melee = kitFor(this.hero).melee;
		// The deck's charge rings. A weapon without a charge reads zero, and a
		// guard-break Massive reads full even on the tick its timer has been
		// spent — the player is holding a ready move, and the ring says so. The
		// axe's throw charge is its own timer and its own ring.
		const charge = !melee.hasCharge
			? 0
			: this.local.body.massiveReady
				? 1
				: Math.max(
						0,
						Math.min(
							1,
							this.local.body.chargeTimer / Math.max(1, melee.chargeMs),
						),
					);
		const throwCharge =
			ranged.thrown === true
				? Math.max(
						0,
						Math.min(1, this.local.body.throwChargeTimer / AXE_CHARGE_MS),
					)
				: 0;
		const ammo = this.onlineMode ? this.local.body.ammo : this.localAmmo;
		const reserve = this.onlineMode
			? this.local.body.reserveRounds
			: this.localReserve;
		const reloadTimer = this.onlineMode
			? this.local.body.reloadTimer
			: this.localReload;
		const reloadTotal =
			ranged.reloadStyle === "clip"
				? ranged.reloadMs
				: ammo === 0
					? (ranged.reloadFirstRoundMs ?? ranged.reloadRoundMs)
					: ranged.reloadRoundMs;
		const roundProgress =
			reloadTimer > 0 ? 1 - Math.max(0, reloadTimer) / reloadTotal : 0;
		const reloadProgress =
			(ammo + roundProgress * (ranged.magazine - ammo)) / ranged.magazine;
		const localCentre = bodyCentre(this.local.body.x, this.local.body.y);
		const view = this.input.viewport;
		const state: HudState = {
			hp: this.local.fighter.hp,
			maxHp: this.local.fighter.maxHp,
			ult: session ? session.localUlt : 0,
			ultCap: ultCap(kitFor(this.hero).ultimate),
			itemCharges: session ? session.localItemCharges : 0,
			itemMaxCharges: kitFor(this.hero).item.maxCharges,
			itemLabel: kitFor(this.hero).item.label,
			ammo: Math.max(0, Math.min(ranged.magazine, ammo)),
			magazine: ranged.magazine,
			reserveRounds: Math.max(0, Math.round(reserve)),
			reloadProgress: Math.max(0, Math.min(1, reloadProgress)),
			stance: this.local.body.stance,
			hero: this.hero,
			foeHero: this.onlineMode
				? (session?.heroOf(foeId) ?? "lia")
				: this.foeHero(),
			name: this.local.fighter.name,
			foeName: this.onlineMode
				? (this.online?.nameOf(foeId) ?? "")
				: (this.offlineFoe?.fighter.name ?? ""),
			foeHp: this.onlineMode
				? (this.online?.remoteHp ?? MAX_HP)
				: (this.offlineFoe?.fighter.hp ?? MAX_HP),
			fighterCount:
				1 +
				this.remotes.size +
				// The offline escape hatch's rival is not a remote (it is its own
				// field, never a roster entry) — count it or a duel shows no foe
				// panel.
				(this.offlineFoe ? 1 : 0),
			online: this.onlineMode,
			massiveReady: this.local.body.massiveReady,
			charge,
			throwCharge,
			blocking: this.local.body.blocking,
			facing: this.local.body.facing,
			playerScreenX: clamp(
				(localCentre.x - this.stage.cameraX) / view.width,
				0,
				1,
			),
			playerScreenY: clamp(
				(localCentre.y - this.stage.cameraY) / view.height,
				0,
				1,
			),
			berserk: this.local.body.bloodlust >= 1,
			bloodlust:
				kitFor(this.hero).passive === "bloodlust"
					? this.local.body.bloodlust
					: null,
			prey: this.hudPrey(),
			team: this.local.fighter.team,
		};
		const stanceChanged = state.stance !== this.lastHudStance;
		const nameChanged = state.name !== this.lastHudName;
		const heroChanged = state.hero !== this.lastHudHero;
		this.lastHudStance = state.stance;
		this.lastHudName = state.name;
		this.lastHudHero = state.hero;
		if (!force && !stanceChanged && !nameChanged && !heroChanged) {
			if (this.elapsed - this.lastHudSentAt < HUD_MIN_INTERVAL_MS) return;
		}
		this.lastHudSentAt = this.elapsed;
		EventBus.emit(HUD_EVENTS.state, state);
	}

	/**
	 * Decide what this client is called, then connect.
	 *
	 * A human types their name once and it is remembered; an AI-driven client
	 * generates one, because `?ai=true` is how every probe and diagnostic runs and
	 * a modal waiting on a keyboard would hang all of them. That is also why the
	 * gate is here rather than in React: the *connection* is what needs a name, so
	 * the connection is what waits for it.
	 */
	private beginOnline() {
		// The address bar becomes shareable immediately, before anything has
		// connected. A host opens the game, copies the URL and sends it — waiting for
		// the server to confirm first would mean the link a player copies in the
		// first second is not the room they end up in.
		if (!this.trainingMode) {
			showRoomInUrl(this.roomId);
			EventBus.emit("room-id", this.roomId);
		}

		const stored = readStoredName();
		if (stored) {
			this.startOnline(stored);
			return;
		}
		if (this.aiMode || this.trainingMode) {
			this.startOnline(this.aiMode ? aiClientName() : "Trainee");
			return;
		}

		EventBus.emit(HUD_EVENTS.status, "");
		EventBus.emit("need-player-name");
		this.nameUnsubscribe = EventBus.on("player-name", ((name: string) => {
			this.nameUnsubscribe?.();
			this.nameUnsubscribe = undefined;
			storeName(name);
			this.startOnline(name);
		}) as never);
	}

	/**
	 * The Esc menu's hero select. The request goes to the server (reliably —
	 * it is a one-shot, like `join`), and the change comes home in the next
	 * snapshot's `hero` field, where `onLocalHero` swaps the sheet and the
	 * HUD. The client never applies it optimistically, so a refused request
	 * cannot leave the two sides disagreeing about whose kit is whose.
	 */
	private installHeroSelect() {
		EventBus.on("hero-select", ((hero: unknown) => {
			if (!isHeroId(hero)) return;
			if (hero === this.hero) return;
			this.online?.requestHero(hero);
		}) as never);
	}

	private installRoomControls() {
		EventBus.on("room-rename", ((name: unknown) => {
			if (typeof name !== "string") return;
			this.online?.requestName(name);
		}) as never);
		EventBus.on("waiting-ready", ((ready: unknown) => {
			if (typeof ready !== "boolean") return;
			this.online?.requestReady(ready);
		}) as never);
		EventBus.on("room-config-change", ((patch: unknown) => {
			if (patch === null || typeof patch !== "object") return;
			this.online?.requestRoomConfig(patch as RoomConfigPatch);
		}) as never);
		EventBus.on("start-match", (() => {
			this.online?.requestStartMatch();
		}) as never);
		EventBus.on("team-select", ((team: unknown) => {
			if (team !== 0 && team !== 1) return;
			this.online?.requestTeam(team as TeamId);
		}) as never);
		EventBus.on("bot-add", ((team: unknown) => {
			if (team !== 0 && team !== 1 && team !== null && team !== undefined)
				return;
			this.online?.requestBotAdd((team as TeamId | null) ?? null);
		}) as never);
		EventBus.on("bot-remove", ((team: unknown) => {
			if (team !== 0 && team !== 1 && team !== null && team !== undefined)
				return;
			this.online?.requestBotRemove((team as TeamId | null) ?? null);
		}) as never);
		EventBus.on("next-match-request", ((request: NextMatchRequest) => {
			this.online?.requestNextMatch(request);
		}) as never);
		EventBus.on("admin-toggle", ((data: unknown) => {
			const m = data as { targetId?: unknown; admin?: unknown } | null;
			if (typeof m?.targetId !== "string" || typeof m?.admin !== "boolean")
				return;
			this.online?.requestAdmin(m.targetId, m.admin);
		}) as never);
		EventBus.on("auto-balance-toggle", ((enabled: unknown) => {
			if (typeof enabled !== "boolean") return;
			this.online?.requestAutoBalance(enabled);
		}) as never);
	}

	/**
	 * Adopt the room's authoritative arena geometry.
	 *
	 * The server decides the arena's size and map — a latecomer's `?screen=` is
	 * ignored, and a waiting-room host may change the mode, width or map before
	 * the match starts. Rebuilding the shared world in place keeps every holder
	 * (physics, AI, renderer, diagnostics) on the corrected geometry, then the
	 * arena is redrawn.
	 *
	 * **The mode can change the map, not just its width.** A control room plays
	 * the five-screen line whatever `?screen=` said, and a client that joined one
	 * by link must rebuild the whole map — the physics it predicts against has to
	 * be the room's, not the classic arena's at the same width.
	 *
	 * The comparison is against the *map*, not `screens`: a classic arena at
	 * `?screen=5` and the control map are both five screens wide and share no
	 * geometry, so keying on the width left exactly that client predicting
	 * against the wrong colliders forever.
	 *
	 * An authored map is the same argument again: the room's map arrives from the
	 * server, so a joiner who followed a link to a map room builds it here
	 * without ever having seen the file.
	 */
	private applyRoomGeometry(
		mode: MatchMode,
		screens: number,
		map: TilemapSpec | null,
	) {
		const key = arenaKeyOf(mode, map);
		if (key !== this.arenaKey) {
			if (mode === "5cp") applyControlWorld(this.arena);
			else if (map) applyTilemapWorld(this.arena, map);
			else applyWorld(this.arena, screens);
			this.arenaKey = key;
			this.redrawArena();
			console.log(
				mode === "5cp"
					? "[ONLINE] room arena rebuilt as the control map"
					: map
						? `[ONLINE] room arena rebuilt as the map "${map.meta?.name}"`
						: `[ONLINE] room arena resized to ${screens} screens`,
			);
		} else if (key === "classic" && screens !== this.arena.screens) {
			applyWorld(this.arena, screens);
			this.redrawArena();
			console.log(`[ONLINE] room arena resized to ${screens} screens`);
		}
	}

	/** Adopt the room's rules and tell the waiting-room UI. */
	private applyRoomConfig(config: RoomConfigMsg) {
		this.mode = config.mode;
		this.applyRoomGeometry(config.mode, config.screens, config.map);
		EventBus.emit("room-config", config);
	}

	private startOnline(name: string) {
		this.playerName = name;
		this.local.fighter.name = name;
		EventBus.emit(HUD_EVENTS.status, "Connecting...");
		// The name just landed; the plaque must not wait out the 50ms throttle.
		this.emitHud(true);

		this.online = new OnlineSession(
			this.stage.projectiles,
			tex(TEX.fireball),
			START_PLAYER_X,
			START_PLAYER_Y,
			this.arena,
			{
				onStatus: (msg) => {
					if (msg) console.log(`[ONLINE] ${msg}`);
					EventBus.emit(HUD_EVENTS.status, msg);
				},
				onLocalHp: (hp) => {
					this.local.fighter.hp = hp;
					// Damage lands here on a snapshot — emit immediately so the
					// player's own hit flashes the bar without the 50ms throttle.
					this.emitHud(true);
				},
				onLocalHero: (hero) => {
					// The server echoed a hero change (the URL's `?hero=`, or the
					// Esc menu). Swap the sheet under the fighter, the kit the HUD
					// describes, the aim preview's shape — and the music: each
					// hero has their own theme (see audio/README.md).
					if (hero === this.hero) return;
					this.hero = hero;
					EventBus.emit("local-hero", hero);
					this.wearHero(this.local, hero);
					sound.setMusic(hero);
					this.emitHud(true);
				},
				onReconcile: (result) => {
					// A predicted dragon ride the server refused snaps the fighter
					// back from wherever the ride had carried it — a legitimate
					// discontinuity, like a respawn, and announced as one. The
					// glide takes longer than a hit's: the ride can end 75px from
					// where the prediction was when the wall stopped it.
					if (result.dragonDropped) {
						this.diagnostics.markTeleport(DRAGON_DROP_SUPPRESSION_FRAMES);
					}
					// The mirror: the server caught this fighter in a dive. The
					// catch is a hit — unpredictable, and with no melee event to
					// announce itself — so the rewind lands up to a full fall
					// ahead of the prediction. Same announcement, same size.
					if (result.carryStarted) {
						this.diagnostics.markTeleport(CARRY_START_SUPPRESSION_FRAMES);
						this.diagnostics.recordPlungeCatch();
					}
					// A correction this large is a respawn, not a misprediction. The
					// server replaces the whole state, so the sword state changes too;
					// counting that as a prediction desync would blame the netcode for a
					// round ending.
					const respawn = result.errorPx > RESPAWN_CORRECTION_PX;
					this.diagnostics.recordReconciliation(
						result.errorPx,
						result.replayed,
						result.meleeDiverged && !respawn,
						// Every replacement, explained or not — *including* the respawn
						// case. A respawn is the loudest possible discontinuity and the
						// one most likely to be mistaken for a broken state machine, so
						// dropping it here is exactly backwards.
						result.meleeReplaced
							? {
									reason: respawn ? "respawn" : result.replaceReason,
									detail: result.meleeDivergence,
								}
							: undefined,
					);
					// The diagnostic breaks its own melee continuity on a correction
					// this large — see RESPAWN_CORRECTION_PX. Nothing more is needed
					// here.
					if (result.meleeDiverged && !respawn && result.meleeDivergence) {
						console.log(`[DESYNC] ${JSON.stringify(result.meleeDivergence)}`);
					}
				},
				onTeleport: (frames) => this.diagnostics.markTeleport(frames),
				onPlungeCatch: () => this.diagnostics.recordPlungeCatch(),
				onRoundReset: () => {
					this.diagnostics.markRoundReset();
					// A hole and a portrait both outlive the match they belong to
					// otherwise: the effect has its own fade and the overlay its own
					// timer, and neither knows a new match has started.
					this.blackHole.reset();
					EventBus.emit("ultimate-clear");
					// Takes the podium down. Without this the previous match's winner
					// screen would sit over a live fight forever.
					EventBus.emit("match-reset");
					// And the ceremony with it. A new match has started; a replay of the
					// last one still running over it would be showing fighters at
					// positions the live arena has already moved them away from.
					this.potgAnnounce = null;
					if (this.potgReplay) this.endPlayOfTheGame();
					else EventBus.emit("potg-end", null);
					// The victory window with it: a card (or a ceremony waiting for its
					// turn) must not survive the match it announced.
					this.victoryMsg = null;
					this.victoryShowAt = null;
					this.victoryDoneAt = null;
					this.victoryWindowOver = false;
					this.pendingPotg = null;
				},
				onMeleeEvent: (event) => {
					// The victim comes from the event now. Deriving it from
					// `attackerId === myId` was correct in a duel and wrong the moment a
					// third fighter existed: every hit between two other players punched
					// the local fighter's sprite.
					if (!this.replaying) this.drawEvents({ melee: [event] });
					this.diagnostics.recordMeleeEvent(event.move, event.outcome);
					if (
						event.attackerId === this.online?.manager.myId &&
						(event.move === "rend" ||
							event.move === "rend2" ||
							event.move === "rend3")
					) {
						const t = this.ibirikiTally;
						if (event.outcome === "chipped") t.frenzyChips++;
						else if (event.outcome === "parried") t.frenzyGuardBreaks++;
						else t.frenzyHits++;
					}
					this.training?.recordMeleeEvent(
						event,
						event.attackerId === this.online?.manager.myId,
					);
					// The sound: a guard that stops a swing is a guard-break
					// clang; the blast and the bomb's nudge are the heavy thump;
					// a backstab is the extra-skinny foomp. Attenuated by where
					// the exchange happened.
					this.playAt(
						event.outcome === "parried"
							? "guardbreak"
							: event.outcome === "chipped"
								? "guard"
								: event.outcome === "hit"
									? "hit"
									: "hit-heavy",
						event.x,
						event.y,
					);
					// A hit is an announced discontinuity, exactly like a respawn. Only
					// the server can know a swing connected, so the client necessarily
					// mispredicts the stun and knockback and then rewinds into them —
					// tens of pixels in one frame, from correct netcode.
					this.diagnostics.markTeleport(2);
				},
				onDeny: (event) => {
					// The caption, and nothing else: the denied meter already travels
					// in the snapshot, so this is pure presentation. The training room
					// counts it, because a deny is a first-class outcome there.
					if (!this.replaying) this.drawEvents({ denies: [event] });
					this.training?.recordDeny();
					// The two-note drop, and a short duck: a denied ultimate is the
					// fight's biggest anticlimax, and the music sits under it.
					this.playAt("deny", event.x, event.y);
					sound.duck(DUCK_DENY_MS);
				},
				onKill: (event) => {
					// The frag, for the feed. Names and the killer's kit are
					// resolved here, so the DOM overlay never reaches into a roster
					// or an info map. Effects only, like a deny: the score already
					// travelled in the snapshot.
					const killerId = event.killerId;
					if (killerId === this.online?.manager.myId) {
						// Your own frag earns one clear confirmation; other people's
						// kills carry their own hit sounds and need no more.
						sound.play("kill");
					}
					if (this.replaying) return;
					const session = this.online;
					this.showKill(event, (id) => ({
						name: session?.nameOf(id) ?? id,
						team: session?.teamOf(id) ?? null,
						hero: session?.heroOf(id) ?? null,
					}));
				},
				onExplosion: (event) => {
					// The blast, and nothing else: the damage already travelled in
					// the state. The training room counts it, because an HE blast is
					// a first-class outcome there.
					if (!this.replaying) this.drawEvents({ explosions: [event] });
					this.training?.recordExplosion();
					this.playAt("explosion", event.x, event.y);
				},
				onRooted: (event) => {
					// The caption and the burst, and nothing else: the root already
					// travelled in the victim's state. The burst is the trap going
					// off — it is single-use, and the server has already removed it
					// from the world. Pure presentation, exactly like a deny.
					if (!this.replaying) this.drawEvents({ rooted: [event] });
					this.training?.recordRooted();
					this.playAt("root", event.x, event.y);
					// The trapper hears their catch wherever they are: a trap
					// usually pays off after its owner has walked away.
					if (event.ownerId === this.online?.manager.myId) {
						sound.play("trap-catch");
					}
				},
				onBlockedBullet: (event) => {
					// The purple sparks are the reward's tell, and nothing else: the
					// charge the guard earned already travelled in the meter. A
					// dropped datagram costs the sparks, never the reward.
					if (!this.replaying) this.drawEvents({ blockedBullets: [event] });
				},
				onAmmoPickup: (event) => {
					// The pack is already gone in the snapshot and the rounds are
					// already in the taker's reserve; this is the pop and the sound,
					// nothing more. Positioned at the pack, so a teammate across the
					// point hears it faintly and knows supply just moved.
					if (!this.replaying) this.drawEvents({ ammoPickups: [event] });
					this.playAt("pickup-ammo", event.x, event.y, { gain: 0.9 });
				},
				onAxeHit: (event) => {
					// The axe's consequence already travelled (HP, ammo, the stun);
					// this is the spark, the thunk and the tutorial's tally.
					if (!this.replaying) this.drawEvents({ axeHits: [event] });
					const t = this.ibirikiTally;
					t.axeEvents[event.outcome] = (t.axeEvents[event.outcome] ?? 0) + 1;
					if (event.ownerId === this.online?.manager.myId) {
						t.myAxeEvents[event.outcome] =
							(t.myAxeEvents[event.outcome] ?? 0) + 1;
					}
					const sfx =
						event.outcome === "pickup"
							? "axe-pickup"
							: event.outcome === "stuck"
								? "axe-thunk"
								: event.outcome === "blocked"
									? "axe-block"
									: event.outcome === "crushed"
										? "guard-crush"
										: "axe-hit";
					this.playAt(sfx, event.x, event.y);
					// The tutorial counts a crushed guard and a recovered axe.
					EventBus.emit("axe-event", {
						outcome: event.outcome,
						mine: event.ownerId === this.online?.manager.myId,
					});
				},
				onRuptureOpened: (rupture) => {
					this.ibirikiTally.ruptures++;
					const caster = this.entityByServerId(rupture.ownerId);
					const at = caster ? (caster.renderPos ?? caster.body) : null;
					if (at && !this.replaying) {
						this.ibirikiFx.ruptureOpened(
							at.x + PLAYER_WIDTH / 2,
							at.y + PLAYER_HEIGHT,
							rupture.ownerTeam,
						);
						this.playAt("stomp", at.x + PLAYER_WIDTH / 2, at.y + PLAYER_HEIGHT);
					}
					this.diagnostics.markTeleport(TELEPORT_GRACE_FRAMES);
				},
				onFighterAdded: (id) => this.addRemoteFighter(id),
				onFighterRemoved: (id) => this.despawnFighter(id),
				onUltimateCast: (casterId) => {
					// The room is still live under the reel, and the reel has cards of
					// its own.
					if (this.replaying) return;
					// The cinematic is a dialog with a portrait in it, so it belongs to
					// the React overlay rather than the canvas — see the
					// `pixi-text-and-ui` skill on the split. The game hands it a name and
					// an id and nothing else; everything about how it looks is over
					// there.
					EventBus.emit("ultimate-cast", {
						casterId,
						casterName: this.online?.nameOf(casterId) ?? casterId,
						// The caster's hero: the portrait card draws the caster's
						// own sheet, not a hue-shifted stranger.
						hero: this.online?.heroOf(casterId) ?? this.hero,
						mine: casterId === this.online?.manager.myId,
						durationMs: this.online?.cinematic?.totalMs ?? 0,
					});
					// The bots' ultimate is measured through this same event: the local
					// brain's cast is the one the diagnostic can watch, and it fires
					// here on the snapshot that announced the cinematic.
					if (casterId === this.online?.manager.myId) {
						this.diagnostics.recordUltimateCast();
					}
					// The boom and the song's bow out: the cinematic freeze is a
					// held moment, and the music ducks under it exactly as long.
					sound.play("ult-cast");
					sound.duck(this.online?.cinematic?.totalMs ?? DUCK_ULTIMATE_MIN_MS);
					console.log(
						`[ULT] ${this.online?.nameOf(casterId) ?? casterId} casts`,
					);
				},
				onSingularityOpened: (field) => {
					if (!this.replaying) {
						this.blackHole.detonate(field.x, field.y, field.ownerTeam);
					}
					this.playAt("hole-open", field.x, field.y);
					// An announced discontinuity, like a melee hit: the server has just
					// started yanking fighters toward a point no client could have
					// predicted, and the first frame of that is tens of pixels. Counting
					// it as jitter would report a working ultimate as broken physics.
					this.diagnostics.markTeleport(TELEPORT_GRACE_FRAMES);
				},
				onBlossomOpened: (field) => {
					// The storm's one-shot: the shockwave and the shake that announce
					// the freeze's payload. The damage and the ring are full state and
					// arrive with every snapshot; this is only the loud first beat.
					if (!this.replaying) {
						this.blossomFx.open(field.x, field.y, field.ownerTeam);
					}
					this.playAt("blossom", field.x, field.y);
					this.diagnostics.markTeleport(TELEPORT_GRACE_FRAMES);
				},
				onMatch: (status, standings) => {
					// The clock, the frags and the standings all live in this event;
					// the React HUD reads them from it. Nothing else needs them.
					EventBus.emit("match-status", {
						status,
						standings,
						myId: this.online?.manager.myId ?? "",
						// The live kit, not the stored preference: an invite can
						// carry `?hero=` and the Esc menu's move list must describe
						// the fighter actually in the match.
						hero: this.hero,
					});
				},
				onRoundWon: (msg) => {
					// The banner, and only the banner. The arena reset that follows
					// arrives as its own `round-reset` message a couple of seconds
					// later — that is the one that breaks prediction continuity, and
					// conflating the two would drop every fighter's rollback history on
					// a frame where the survivors are still fighting.
					const who =
						msg.team === null
							? "ROUND DRAWN"
							: `${teamName(msg.team)} WIN THE ROUND`;
					EventBus.emit(
						HUD_EVENTS.status,
						`${who} — ${msg.scores.join(" : ")}`,
					);
					EventBus.emit("round-won", msg);
					// The judgment sting: won, lost, drawn — the music already
					// knows which side this seat is on.
					const myTeam = this.online?.myTeam ?? null;
					const judgment =
						msg.team === null
							? "draw"
							: msg.team === myTeam
								? "round-win"
								: "round-lose";
					sound.play(judgment);
					console.log(`[ROUND] ${msg.round}: ${who} (${msg.scores.join("-")})`);
				},
				onRoundLive: (msg) => {
					// The one moment everybody has to see together. The countdown that
					// led to it is in the snapshot and drawn from there; this is the
					// server saying "now", so no two screens can start on different
					// frames because their clocks drifted.
					EventBus.emit(HUD_EVENTS.status, "FIGHT!");
					sound.play("fight");
					console.log(`[ROUND] ${msg.round} live`);
				},
				onControlCaptured: (msg) => {
					// A point changed hands. The banner is the local player's answer
					// to "what just happened to my line", and the sting says whose
					// side it was before a word is read — the same judgment call the
					// round sting makes.
					const myTeam = this.online?.myTeam ?? null;
					const mine = msg.team === myTeam;
					const letter = "ABCDE"[msg.point] ?? "?";
					const who = teamName(msg.team);
					// The last-point capture is not special-cased here: `round-won`
					// lands in the same frame and owns the round's announcement, so
					// a second one would be overwritten unread.
					EventBus.emit(
						HUD_EVENTS.status,
						mine ? `POINT ${letter} CAPTURED` : `${who} TOOK POINT ${letter}`,
					);
					sound.play(mine ? "cap-taken" : "cap-lost");
					console.log(
						`[CP] point ${letter} -> ${who}${msg.last ? " (last)" : ""}`,
					);
				},
				onControlOvertime: (msg) => {
					EventBus.emit(
						HUD_EVENTS.status,
						"OVERTIME — FINISH THE CAPTURE OR LOSE IT",
					);
					sound.play("cap-overtime");
					console.log(`[CP] overtime, round ${msg.round}`);
				},
				onMatchOver: (msg) => {
					console.log(
						`[MATCH] over by ${msg.reason}, winner ${msg.winnerId ?? "nobody"}`,
					);
					EventBus.emit("match-over", msg);
					// The final verdict: a fanfare, and the music sits under it —
					// the ceremony (card, reel, podium) owns this half-minute.
					sound.play("match-over");
					sound.duck(DUCK_MATCH_OVER_MS);
					// The victory card's payload, filled in when it arrives — the
					// announcement beats `match-over` onto the wire, so the window is
					// scheduled here and the card is drawn from the freshest standings.
					this.victoryMsg = msg;
					this.scheduleVictoryWindow();
				},
				onPotg: (msg) => {
					// The sting that says a play of the game exists — before the
					// reel itself has proved either.
					sound.play("potg-announce");
					// Parked until the victory window has closed: the ceremony must not
					// cut the card (or the breathing) short. If the window is already
					// over — a client that joined after the match ended — it begins
					// immediately, exactly as it always did.
					this.pendingPotg = msg;
					// Fetched behind the victory card, so the reel starts on time —
					// but not at once: the server is still filming the last blow's
					// tail, and an early ask would get the clip without it.
					this.potgFootage = null;
					if (msg.hasClip) {
						window.setTimeout(() => {
							if (this.pendingPotg === msg) {
								this.potgFootage = this.fetchFootage(msg);
							}
						}, POTG_TAIL_MS * 1.5);
					}
					this.scheduleVictoryWindow();
					if (this.victoryWindowOver) this.beginPendingPotg();
				},
				onSeated: (roomId, screens, mode, map) => {
					// The same message again means the room moved on to a different
					// match with everybody still in it.
					const moved = this.seated;
					this.seated = true;
					// The room decides the mode as it decides the id and the size. A
					// client that joined a team room by link learns it here.
					this.mode = mode;
					// The server decides the id, so the address bar follows it rather
					// than the proposal. They agree unless the proposal was malformed.
					this.roomId = roomId;
					this.applyRoomGeometry(mode, screens, map);
					if (moved) {
						this.onMatchChanged(mode, map);
						return;
					}
					if (!this.trainingMode) {
						showRoomInUrl(roomId);
						EventBus.emit("room-id", roomId);
						// The name prompt teaches the invite link with a copyable
						// field — and only appears for a player who has no stored
						// name. One named by the menu (or a previous match) never
						// sees it, so the link is said once here instead. It waits
						// out the FIGHT banner's 3.5s so the two narrations do not
						// fight — the message window is last-write-wins. A waiting
						// room prints its own invite link, so the narration is
						// skipped there.
						if (readStoredName()) {
							this.shareHintTimer = window.setTimeout(() => {
								if (this.online?.waiting) return;
								EventBus.emit(
									HUD_EVENTS.status,
									"Your room link is in the address bar — send it to play together.",
								);
							}, SHARE_HINT_DELAY_MS);
						}
					}
					console.log(`[ONLINE] room ${roomId}`);
				},
				onRoomConfig: (config) => this.applyRoomConfig(config),
				onLocalName: (name) => {
					if (!name) return;
					this.playerName = name;
					this.local.fighter.name = name;
					storeName(name);
					this.emitHud(true);
					EventBus.emit("local-name", name);
				},
				onConnectionLost: () => {
					// Nothing reconnects a WebRTC seat; the server has already let
					// it go. The prompt offers the one honest answer — boot again
					// from the URL, which still names this room.
					EventBus.emit("connection-lost", undefined as never);
					console.log("[ONLINE] connection lost");
				},
				onRoomFull: (roomId) => {
					EventBus.emit(HUD_EVENTS.status, "That room is full.");
					console.log(`[ONLINE] room ${roomId} is full`);
				},
				onRoomLocked: (roomId) => {
					// A locked room never seats this connection — the answer is a
					// prompt, not a wait, so the status the connect left behind
					// ("Connecting…") is cleared and the modal takes over.
					// Whether the attempt carried a password decides the prompt's
					// wording: "enter" vs "wrong".
					EventBus.emit("room-locked", {
						roomId,
						hadPassword: this.roomPassword !== null,
					} as never);
					EventBus.emit(HUD_EVENTS.status, "That room is locked.");
					console.log(`[ONLINE] room ${roomId} is locked`);
				},
				onBuildMismatch: (msg) => {
					// A LAN pack refuses a seat before it simulates anything. Say
					// which side is which rather than "connection failed": the fix
					// is to open the host's own page, or to update the pack.
					const detail =
						msg.clientBuild === null
							? "This page has no build id."
							: `This page: ${msg.clientBuild} (protocol ${String(msg.clientProtocol)}).`;
					EventBus.emit(
						HUD_EVENTS.status,
						`Different build — server ${msg.serverBuild} (protocol ${msg.serverProtocol}). ${detail} Open the host's own link to play.`,
					);
					EventBus.emit("build-mismatch", msg as never);
					console.log(
						`[ONLINE] build mismatch — server ${msg.serverBuild}/${msg.serverProtocol}, client ${String(msg.clientBuild)}/${String(msg.clientProtocol)}`,
					);
				},
			},
			// Which game server: `?server=` or the page's own host. The browser
			// chose it; the session just dials it.
			{
				serverUrl: signallingUrlFor(this.gameServer, window.location.protocol),
				serverPort: this.gameServer.port,
			},
		);
		this.online.connect({
			solo: this.soloMatch,
			training: this.trainingMode,
			ai: this.aiMode,
			name,
			room: this.roomId,
			...(this.botCount === undefined ? {} : { bots: this.botCount }),
			...(this.fillCount === undefined ? {} : { fill: this.fillCount }),
			...(this.scoreLimit === undefined ? {} : { scoreLimit: this.scoreLimit }),
			...(this.timeLimitMs === undefined
				? {}
				: { timeLimitMs: this.timeLimitMs }),
			...(this.ultCharge === undefined ? {} : { ultCharge: this.ultCharge }),
			mode: this.mode,
			...(this.freezeTime === undefined ? {} : { freezeTime: this.freezeTime }),
			...(this.capTime === undefined ? {} : { capTime: this.capTime }),
			screens: this.arena.screens,
			...(this.launchMap ? { map: this.launchMap } : {}),
			// The hero is a per-client choice: it rides the join like the name.
			hero: this.hero,
			...(this.botHero === null ? {} : { botHero: this.botHero }),
			...(this.roomPassword === null ? {} : { password: this.roomPassword }),
			...(this.privateRoom ? { isPrivate: true } : {}),
			...(this.autoBalance ? { autoBalance: true } : {}),
			...(this.waitingRoom ? { waiting: true } : {}),
		});

		if (this.trainingMode) {
			this.training = new TrainingRoom({
				session: this.online,
				input: this.input,
				diagnostics: this.diagnostics,
				localBody: () => this.local.body,
				localHp: () => this.local.fighter.hp,
			});
			console.log("[TRAINING] window.__training installed");
		}

		if (this.tutorialMode && this.training) {
			this.tutorial = new TutorialDirector({
				training: this.training,
				module: tutorialFor(this.hero),
				hero: this.hero,
				localBody: () => this.local.body,
			});
			console.log("[TUTORIAL] window.__tutorial installed");
		}

		if (this.aiMode) {
			this.localBrain = new EnemyBrain(fightConfig(), this.arena, this.hero);
			console.log("[AI-ONLINE] AI brain created for local player");
		}
	}

	/** The room kept its players and changed what they are playing. */
	private onMatchChanged(mode: MatchMode, map: TilemapSpec | null) {
		this.online?.arenaChanged();
		this.diagnostics.markRoundReset();
		// The brain reads the arena it was built for.
		if (this.aiMode && this.localBrain) {
			this.localBrain = new EnemyBrain(fightConfig(), this.arena, this.hero);
		}
		const id = map?.meta?.id ?? null;
		showMatchInUrl(mode, resolveMap(id) ? id : null);
	}

	/** A fighter appeared in a snapshot. Give it something to be drawn with. */
	private addRemoteFighter(id: string) {
		if (this.remotes.has(id)) return;
		const state = this.online?.remotes.get(id)?.state;
		// The snapshot that announced the fighter also named its hero — spawn
		// with that, never with the local fighter's. A remote born as the host's
		// hero rendered with the wrong sheet *and* the wrong punch scale until
		// the next snapshot corrected it, and one of the two (the fx latch)
		// never corrected at all.
		const hero = this.online?.heroOf(id) ?? this.hero;
		const entity = this.spawnFighter(
			id,
			false,
			state?.x ?? START_ENEMY_X,
			state?.y ?? START_ENEMY_Y,
			state?.facing ?? -1,
			hero,
		);
		this.remotes.set(id, entity);
		console.log(`[ONLINE] fighter joined: ${this.online?.nameOf(id) ?? id}`);
	}

	private startOfflineAi() {
		this.localBrain = new EnemyBrain(fightConfig(), this.arena, this.hero);
		this.remoteBrain = new EnemyBrain(
			fightConfig(),
			this.arena,
			this.foeHero(),
		);
		console.log("=== AI VS AI MODE ENABLED ===");
	}

	/** Torn down on destroy, like the name listener. */
	private potgSkipUnsubscribe: (() => void) | undefined;

	/**
	 * Let the player out of the ceremony.
	 *
	 * The overlay asks; the game decides — the same shape every other overlay
	 * follows. Skipping ends the replay immediately rather than fast-forwarding
	 * it: somebody who skips wants the scoreboard, not the same footage sooner.
	 */
	private installPotgSkip() {
		this.potgSkipUnsubscribe = EventBus.on("potg-skip", (() => {
			this.potgAnnounce = null;
			if (this.potgReplay) this.endPlayOfTheGame();
			else EventBus.emit("potg-end", null);
		}) as never);
	}

	private installDebugHooks() {
		this.installPotgSkip();
		// Typed in src/types/global.d.ts rather than cast through
		// `Record<string, unknown>`: the harness drives the game through these, so
		// they are a contract and should break the build when they change.
		window.__toggleAIVsAI = () => this.toggleAiVsAi();
		window.__animStats = animationStats;
		window.__smokeDebug = () => ({
			...this.items.debugSmoke(),
			fighters: [...this.queries.drawnFighters].map((e) => ({
				id: e.fighter.id,
				hidden: e.fighter.smokeHidden === true,
				x: (e.renderPos ?? e.body).x,
				y: (e.renderPos ?? e.body).y,
			})),
		});
		window.__trapDebug = () => ({
			...this.items.debugTraps(),
			clamps: this.trapClampFx.debug(),
			fighters: [...this.queries.drawnFighters].map((e) => ({
				id: e.fighter.id,
				rootMs: e.body.rootTimer,
				hidden: e.fighter.smokeHidden === true || e.fighter.hp <= 0,
				x: e.body.x + PLAYER_WIDTH / 2,
				y: e.body.y + PLAYER_HEIGHT,
			})),
		});
		window.__gameState = () => ({
			aiVsAIMode: !!this.localBrain,
			onlineMode: this.onlineMode,
			onlineAIMode: this.aiMode,
			soloMatch: this.soloMatch,
			trainingMode: this.trainingMode,
			playerHP: this.local.fighter.hp,
			enemyHP: this.onlineMode
				? (this.online?.remoteHp ?? MAX_HP)
				: (this.offlineFoe?.fighter.hp ?? MAX_HP),
			playerState: this.localBrain?.getCurrentState(),
			enemyState: this.remoteBrain?.getCurrentState(),
			playerPhys: this.local.body,
			enemyPhys: this.onlineMode
				? (this.online?.remoteState ?? null)
				: (this.offlineFoe?.body ?? null),
			// The item's charges, for the controls probe to read a binding off.
			itemCharges: this.online?.localItemCharges ?? 0,
			itemMaxCharges: kitFor(this.hero).item.maxCharges,
			remote: this.onlineMode
				? this.online?.remotePosition
				: this.offlineFoe
					? { x: this.offlineFoe.body.x, y: this.offlineFoe.body.y }
					: null,
			fighterCount: this.onlineMode ? 1 + this.remotes.size : 2,
			bulletCount: this.onlineMode
				? (this.online?.bullets.length ?? 0)
				: this.bullets.count,
			worldScreens: this.arena.screens,
			worldWidth: this.arena.right,
			worldHeight: this.arena.bottom,
			cameraX: this.stage.cameraX,
			cameraY: this.stage.cameraY,
		});
		// The deathmatch's own contract. `__gameState` describes two fighters
		// because that is what a duel is; a sixteen-player match is a scoreboard and
		// a clock, and `scripts/deathmatch-probe.ts` reads exactly this.
		window.__matchState = () => {
			const status = this.online?.matchStatus;
			const standings = this.online?.standings() ?? [];
			const winnerId = status?.winnerId ?? null;
			return {
				// The mode and the round scoreboard, for `scripts/tdm-probe.ts`.
				// Everything else here describes a free-for-all, which a team match
				// is not: sixteen individual frag counts say nothing about whether a
				// side was ever wiped out.
				mode: status?.mode ?? this.mode,
				teams: status?.teams ?? null,
				myTeam: this.online?.myTeam ?? null,
				connected: this.online?.connected ?? false,
				roomId: this.online?.roomId || this.roomId,
				myId: this.online?.manager.myId ?? "",
				myName: this.playerName,
				fighterCount: 1 + this.remotes.size,
				phase: status?.phase ?? "live",
				waiting: status?.phase === "waiting",
				config: this.online?.roomConfig ?? null,
				elapsedMs: status?.elapsedMs ?? 0,
				timeLeftMs: status
					? timeLeftMs(status.elapsedMs, status.timeLimitMs)
					: 0,
				scoreLimit: status?.scoreLimit ?? 0,
				timeLimitMs: status?.timeLimitMs ?? 0,
				endReason: status?.endReason ?? null,
				winnerId,
				winnerName: winnerId
					? (standings.find((s) => s.id === winnerId)?.name ?? "")
					: "",
				standings,
				rollback: this.online?.rollbackStats.summary() ?? null,
				net: this.online?.netSummary() ?? null,
				worldScreens: this.arena.screens,
				worldWidth: this.arena.right,
				// The control map's supply, for `scripts/cp-probe.ts`: every pack
				// the client can see, so a probe counts a floor rather than a story.
				packs: (this.online?.ammoPacks ?? []).map((p) => ({
					id: p.id,
					x: p.x,
					y: p.y,
				})),
			};
		};
		// The ultimate's own contract. Nothing else can see it: AI vs AI never
		// presses the button (a brain has no charge meter to reason about), the
		// deathmatch probe reads scores, and the physics diagnostic reads positions
		// — so the freeze, the throw and the capture are invisible to all three.
		// `scripts/ultimate-probe.ts` reads exactly this.
		// Ibiriki's kit, measured: every axe event the server announced, the
		// curse, and the passive. `scripts/ibiriki-probe.ts` reads this — the
		// physics diagnostic sees positions and nothing of what the axes did.
		window.__ibirikiState = () => {
			const session = this.online;
			const me = session?.manager.myId ?? "";
			const axes = session?.axes ?? [];
			return {
				axeEvents: { ...this.ibirikiTally.axeEvents },
				myAxeEvents: { ...this.ibirikiTally.myAxeEvents },
				axesInWorld: axes.length,
				myAxesResting: axes.filter((a) => a.resting && a.ownerId === me).length,
				myAmmo: this.local.body.ammo,
				ruptures: this.ibirikiTally.ruptures,
				ruptureActive: session?.rupture != null,
				cursedFrames: this.ibirikiTally.cursedFrames,
				berserkFrames: this.ibirikiTally.berserkFrames,
				maxBloodlust: this.ibirikiTally.maxBloodlust,
				sunderChargeFrames: this.ibirikiTally.sunderChargeFrames,
				throwChargeFrames: this.ibirikiTally.throwChargeFrames,
				stompFrames: this.ibirikiTally.stompFrames,
				berserkGunFrames: this.ibirikiTally.berserkGunFrames,
				berserkThrowChargeFrames: this.ibirikiTally.berserkThrowChargeFrames,
				frenzyHits: this.ibirikiTally.frenzyHits,
				frenzyChips: this.ibirikiTally.frenzyChips,
				frenzyGuardBreaks: this.ibirikiTally.frenzyGuardBreaks,
			};
		};
		window.__ultState = () => {
			const session = this.online;
			const field = session?.singularity ?? null;
			const me = session?.manager.myId ?? "";
			const held: string[] = [];
			if (field) {
				for (const e of this.queries.fighters) {
					const at = e.renderPos ?? e.body;
					// Reported under the id the *server* scores this fighter by, never
					// the entity key — a probe comparing `held` against a caster id has
					// to be comparing the same alphabet. See `serverIdOf`.
					const id = this.serverIdOf(e.fighter.id);
					const mine = fieldFor(field, id, e.fighter.team);
					if (singularityGrip(mine, at.x, at.y) === "held") {
						held.push(id);
					}
				}
			}
			return {
				myId: me,
				charge: session?.localUlt ?? 0,
				ready: (session?.localUlt ?? 0) >= ultCap(kitFor(this.hero).ultimate),
				/** True while the ultimate button is held and a cast is legal. */
				aiming: this.ultAimVisible(),
				frozen: session?.frozen ?? false,
				cinematic: session?.cinematic ?? null,
				grenades: [...(session?.grenades ?? [])].map((g) => ({
					id: g.id,
					ownerId: g.ownerId,
					x: g.x,
					y: g.y,
				})),
				singularity: field ? { ...field } : null,
				/** Everyone the *client's own* grip test says is caught, casters excluded. */
				held,
				/** Charge for every fighter, so a probe can watch the economy. */
				charges: Object.fromEntries(
					[...this.remotes.keys(), me]
						.filter((id) => id !== "")
						.map((id) => [id, session?.ultOf(id) ?? 0]),
				),
				playerPhys: this.local.body,
			};
		};
		// Play of the Game is invisible to every other probe, and in a way that
		// would not fail anything: the deathmatch probe stops reading the moment
		// the match ends, which is the frame this begins. `scripts/potg-probe.ts`
		// reads exactly this — including `track`, because the pre-roll's entire job
		// is to move a camera nothing else in the game measures.
		window.__potgState = () => {
			const clip = this.potgReplay?.clip ?? null;
			const shot = this.potgSample?.shot ?? null;
			return {
				announced: this.potgAnnounce,
				active: this.replaying,
				phase: shot?.phase ?? null,
				clipMs: shot?.clipMs ?? 0,
				rate: shot?.rate ?? 0,
				zoom: this.stage.zoom,
				letterbox: shot?.letterbox ?? 0,
				/** How much of the arena the title card is covering, 0..1. */
				curtain: shot?.curtain ?? 0,
				intro: shot?.intro ?? 0,
				clip: clip && {
					roomId: clip.roomId,
					durationMs: clip.durationMs,
					actionAtMs: clip.actionAtMs,
					frames: clip.frames.length,
					cast: clip.cast.length,
					beats: clip.beats.length,
					protagonist: clip.protagonist.name,
				},
				/** One entry per camera movement, in the order they ran. */
				track: this.potgTrack.map((t) => ({ ...t })),
				/** How many fighters the replay is drawing this frame. */
				drawn: this.potgSample?.fighters.length ?? 0,
				/** Cast members conjured because they had left the room. */
				ghosts: [...this.potgActors.keys()].filter(
					(id) => id !== this.online?.manager.myId && !this.remotes.has(id),
				).length,
				/**
				 * Clip-animation clock the replay has drawn for the protagonist so
				 * far, in footage ms. Against `clipMs` it is the probe's coherence
				 * metric — see `tallyReplayAnimation`.
				 */
				animActorMs: this.potgAnimActorMs,
				trace: this.potgTrace.slice(),
				fidelity: {
					...this.potgFidelity,
					recorded: (clip?.frames ?? [])
						.slice(1)
						.filter((f) => f.t <= (shot?.clipMs ?? 0))
						.reduce((n, f) => n + (f.e ? countEvents(f.e) : 0), 0),
				},
			};
		};
		window.__physicsDiagnostic = (durationMs = 5000) =>
			this.diagnostics.start(durationMs);
		// Supplying the name from a probe, so an automated run can exercise the same
		// path a human does instead of a bypass nobody plays.
		window.__setPlayerName = (name: string) => {
			EventBus.emit("player-name", name);
		};
		// Aim is the one system AI vs AI cannot exercise — the brains hand the
		// simulation an angle and never touch a cursor. `scripts/aim-probe.ts`
		// drives a real mouse and reads this.
		window.__aimState = () => {
			const c = bodyCentre(this.local.body.x, this.local.body.y);
			const gap = this.input.pointerX - c.x;
			return {
				pointerX: this.input.pointerX,
				pointerY: this.input.pointerY,
				centreX: c.x,
				centreY: c.y,
				aimAngle: this.aimAngle,
				aimSide: gap === 0 ? 0 : Math.sign(gap),
				facing: this.local.body.facing,
				phase: meleePhase(this.local.body),
				stance: this.local.body.stance,
				hp: this.local.fighter.hp,
				viewWidth: this.input.viewport.width,
				viewHeight: this.input.viewport.height,
				cameraX: this.stage.cameraX,
				cameraY: this.stage.cameraY,
				bullets: this.localBullets(),
			};
		};
		// Controller mode is invisible to every other probe for exactly the reason
		// aim was: the brains hand the simulation an angle and never touch a stick,
		// and Playwright cannot press a physical button. `scripts/pad-probe.ts`
		// stubs the Gamepad API and reads this.
		window.__inputState = () => ({
			scheme: inputSettings.scheme,
			deck: inputSettings.deck,
			deckVisible: inputSettings.deckVisible(),
			padAvailable: this.input.padAvailable,
			aim: this.input.aimReport(),
			face: this.localIntent.face,
			facing: this.local.body.facing,
			assist: inputSettings.assist,
			attacking: this.input.actionDown("attack"),
		});
		// Switching scheme from a probe, the same way the Esc menu switches it —
		// a bypass nobody plays would prove nothing about the path a player takes.
		window.__setInputScheme = (scheme) => {
			inputSettings.setScheme(scheme);
		};
		// Room controls for probes: team switching and mid-match bot management.
		// Mirrors the Esc menu's Room panel, so a probe can drive the same path a
		// player takes without synthesising clicks.
		window.__rosterState = () => this.online?.roster ?? [];
		window.__sendTeam = (t: number) => this.online?.requestTeam(t as TeamId);
		window.__sendBotAdd = (t?: number | null) =>
			this.online?.requestBotAdd((t as TeamId | null) ?? null);
		window.__sendBotRemove = (t?: number | null) =>
			this.online?.requestBotRemove((t as TeamId | null) ?? null);
		window.__sendAdmin = (id: string, admin: boolean) =>
			this.online?.requestAdmin(id, admin);
		window.__sendAutoBalance = (enabled: boolean) =>
			this.online?.requestAutoBalance(enabled);
		// Waiting-room controls for probes, mirroring the panels' events.
		window.__sendHero = (hero) => {
			EventBus.emit("hero-select", hero);
		};
		window.__sendName = (name: string) => this.online?.requestName(name);
		window.__sendReady = (ready: boolean) => this.online?.requestReady(ready);
		window.__sendRoomConfig = (patch: RoomConfigPatch) =>
			this.online?.requestRoomConfig(patch);
		window.__startMatch = () => this.online?.requestStartMatch();
	}

	/** Local fighter's live projectiles with their headings, for the aim probe. */
	private localBullets(): {
		id: number;
		x: number;
		y: number;
		angle: number;
	}[] {
		const mine = this.online?.manager.myId;
		const raw = this.onlineMode
			? [...(this.online?.bulletVectors ?? [])].filter(
					(b) => b.ownerId === mine,
				)
			: this.bullets.vectors().filter((b) => b.owner === "player");
		return raw.map((b) => ({
			id: b.id,
			x: b.x,
			y: b.y,
			angle: Math.atan2(b.vy, b.vx),
		}));
	}

	// =========================================================
	//  LOOP
	// =========================================================

	update(dtMs: number) {
		const dtSec = Math.min(dtMs / MS_PER_SECOND, MAX_FRAME_DT_S);
		this.elapsed += dtMs;

		this.stepVictoryWindow();

		// Before anything reads an aim or an intent. The gamepad has no events, so
		// this is where a pad button becomes a held code, and where the handover
		// between the Contra aim and the fine stick advances by one frame.
		this.input.poll(dtMs, this.local.body.facing);

		if (this.onlineMode) this.updateOnline(dtSec);
		else this.updateOffline(dtSec);

		// The Play of the Game replay, between the live update and the presentation
		// systems: it hides the live fighters and poses its own, and the systems
		// below draw whoever is visible.
		const shot = this.stepReplay(dtMs);

		// Who the smoke hides, from this viewer's seat — decided before the
		// presentation systems so they only ever *read* the answer. A replay
		// draws the smoke it recorded and conceals nobody in it: the reel is
		// about somebody, and it cannot be about somebody who is not there.
		this.updateSmokeOcclusion();
		// An attack lights a hidden fighter back up — same frame's occlusion,
		// so the reveal only ever touches somebody actually concealed.
		const worldDt = shot ? dtMs * shot.shot.rate : dtMs;
		this.updateSmokeReveal(worldDt);
		// A swing, a shot, a step — the sounds ride the same edges the reveal
		// reads, in the same frame, for the same state.
		this.scrubAudioCues();
		this.scrubControlAudio();

		// Presentation, in dependency order: animation picks the frame, sync moves
		// the sprites, effects read the same state, then the camera settles.
		//
		// **The footage's world runs on the footage clock.** The reel crawls at
		// 0.35x through the pre-roll and drops to 0.32x at a scoring beat, and
		// the systems that draw the *fighters* were fed the wall delta — so a
		// fighter's legs cycled at full speed under a world drifting in slow
		// motion, which is the difference between a replay that reads as the
		// match and one whose movement looks wrong. The camera edit stays on
		// wall time on purpose (`applyReplayCamera`), because its movements are
		// a function of wall clock; everything downstream of the footage cursor
		// gets the cursor's delta instead.
		animationSystem(this.queries, worldDt, (id, local) =>
			this.aimOf(id, local),
		);
		if (shot) this.tallyReplayAnimation(shot);
		spriteSyncSystem(this.queries);
		nameplateSystem(this.queries, this.plates);
		shadowSystem(this.queries, this.shadows);
		this.syncAimLine(dtMs);
		meleeFxSystem(this.queries, this.fx, worldDt, (id) =>
			this.ultAuraVisible(id),
		);
		this.fx.update(worldDt);
		// The pads read the snapshot's control state, never the simulation: the
		// server is the only judge of who owns a point. Null outside 5CP, which
		// hides the layer.
		//
		// A replay draws the line it recorded, never the live one: a point already
		// flipped inside the footage of the fight that flipped it is a spoiler.
		const viewer = this.viewer();
		this.controlFx.update(
			shot
				? shot.world.control
				: (this.online?.matchStatus?.teams?.control ?? null),
			viewer.team,
			worldDt,
		);
		this.ammoPackFx.update(
			shot ? shot.world.ammoPacks : (this.online?.ammoPacks ?? []),
			worldDt,
		);
		this.denyFx.update(worldDt);
		this.rootedFx.update(worldDt);
		this.updateItems(worldDt);
		this.updateUltimate(worldDt);
		this.stage.update(dtMs);
		if (shot) {
			this.applyReplayCamera(shot.shot, dtMs);
			this.traceReplay(shot);
		} else this.updateCamera();
		// The backdrop follows the same camera as the arena, at its own fraction
		// of the movement. The visible world shrinks when a replay pushes in, and
		// the sky has to know that to cull its wrapped copies correctly.
		this.skybox?.update(
			this.stage.cameraX,
			this.stage.cameraY,
			dtMs,
			this.view.width / this.stage.zoom,
			this.view.height / this.stage.zoom,
		);

		this.training?.update(dtMs);
		this.tutorial?.update(dtMs);
		this.record(dtMs);

		if (kitFor(this.hero).passive === "bloodlust") {
			const prey = this.hudPrey();
			if (prey.length > 0 || this.lastPreyCount > 0) {
				EventBus.emit(HUD_EVENTS.prey, prey);
			}
			this.lastPreyCount = prey.length;
		}

		this.emitHud();
	}

	/**
	 * Point the aim beam at whatever the input layer settled on this frame.
	 *
	 * **Controller mode only, and only for a human.** A mouse player's cursor is
	 * already the reticle, so a second one would be a line pointing at a dot a few
	 * hundred pixels away; and a bot's beam is noise on every probe screenshot.
	 *
	 * Read off the *drawn* position, like the nameplates: the render smoother
	 * deliberately offsets the sprite from its simulation state to hide a
	 * correction, and a beam grown from the body would detach from its own fighter
	 * by exactly the amount that smoothing is hiding.
	 */
	private syncAimLine(dtMs: number) {
		const at = this.local.renderPos ?? this.local.body;
		const centre = bodyCentre(at.x, at.y);
		const report = this.input.aimReport();
		const visible =
			inputSettings.scheme === "controller" &&
			!this.localBrain &&
			// A beam out of a fighter in a replay would be pointing wherever this
			// client's cursor happens to be sitting now, over footage from a minute
			// ago. Nothing about a replay is aimed.
			!this.replaying &&
			this.local.fighter.hp > 0;
		this.aimLine.update(
			dtMs,
			visible,
			centre.x,
			centre.y,
			this.aimAngle,
			report.blend,
		);
	}

	/**
	 * Everything the items draw: the HE grenades in flight, their blasts, and
	 * the traps on the floor.
	 *
	 * Runs on every frame including the frozen ones, like the ultimate. A
	 * replay draws the items *it recorded*, not whatever the live match is
	 * doing underneath — the same rule the black hole follows.
	 */
	private updateItems(dtMs: number) {
		const session = this.online;
		const replay = this.potgSample;
		this.itemClock += dtMs;
		// Everything below reads one source: the recorded frame during a replay,
		// the session otherwise, and nothing at all with no server.
		const source = replay?.world ?? session;
		const clock = replay || !session ? this.itemClock : session.renderClock;
		const recorded = replay !== null;
		const viewer = this.viewer();
		this.items.syncHeGrenades(source?.heGrenades ?? [], clock, recorded);
		this.items.syncTrapCanisters(source?.trapCanisters ?? [], clock, recorded);
		this.items.syncTraps(source?.traps ?? [], viewer.id, viewer.team);
		this.items.syncSmokeGrenades(source?.smokeGrenades ?? [], clock, recorded);
		this.items.syncSmokeClouds(
			source?.smokeClouds ?? [],
			viewer.id,
			viewer.team,
		);
		this.items.update(dtMs);
		this.trapClampFx.update(this.clampedFighters(), dtMs);
		if (!session || replay) return;

		// The deck's item button carries the charge count, so it is told on the
		// integer boundary — every snapshot — rather than on every frame.
		const charges = session.localItemCharges;
		if (charges !== this.lastItemCharges) {
			this.lastItemCharges = charges;
			EventBus.emit("item-charge", charges);
		}
	}

	/**
	 * Everybody held by a trap who may be seen. A fighter the smoke hides keeps
	 * their secret: jaws standing in an empty cloud would give them away.
	 */
	private *clampedFighters(): Generator<ClampedFighter> {
		for (const e of this.queries.drawnFighters) {
			if (e.fighter.hp <= 0 || e.fighter.smokeHidden) continue;
			const at = e.renderPos ?? e.body;
			yield {
				id: e.fighter.id,
				x: at.x,
				y: at.y,
				rootMs: e.body.rootTimer,
			};
		}
	}

	/** Last value pushed over `item-charge`, so the deck is told only on a change. */
	private lastItemCharges = -1;

	/**
	 * Recompute which fighters this viewer must not see, because they are
	 * standing in their own side's smoke.
	 *
	 * The rule is the simulation's (`smokeHidesFrom` — the fighter must be in
	 * a cloud that belongs to *their* side, and the viewer must be hostile to
	 * them) and the answer is presentation only, written onto each fighter
	 * entity for the systems to read. The local fighter is concealed too when
	 * standing in their own smoke, so the ghost is the cue that they are
	 * invisible — you know where you are standing because you are faded, not
	 * because you are exempt.
	 *
	 * Asked against the *drawn* position: the render smoother deliberately
	 * offsets a sprite from its body, and a concealment that followed the body
	 * would leave a ghost of the fighter the enemy is not supposed to know is
	 * there.
	 */
	private updateSmokeOcclusion() {
		const session = this.online;
		for (const e of this.queries.drawnFighters) {
			e.fighter.smokeHidden = false;
		}
		if (!session || this.potgSample) return;
		const clouds = session.smokeClouds;
		if (clouds.length === 0) return;
		const myId = session.manager.myId;
		const myTeam = session.myTeam;
		for (const e of this.queries.drawnFighters) {
			const at = e.renderPos ?? e.body;
			// The local fighter's entity is keyed `"local"` while the cloud's
			// `ownerId` is the server's id for the same fighter — translate it
			// (exactly like the black hole's friendly-fire rule does), or the
			// "cloud must be your own side's" test never matches your own cloud
			// and the self-concealment ghost never fires.
			const fighterId = this.serverIdOf(e.fighter.id);
			for (const cloud of clouds) {
				if (
					smokeHidesFrom(
						cloud,
						fighterId,
						e.fighter.team,
						myId,
						myTeam,
						at.x,
						at.y,
					)
				) {
					e.fighter.smokeHidden = true;
					break;
				}
			}
		}
	}

	/** A render clock for the items where there is no server's: the footage's own. */
	private itemClock = 0;

	/** ms of attack-reveal left, per fighter id. Presentation only. */
	private smokeRevealMs = new Map<string, number>();

	// Audio cue edges: what each fighter's body was last frame, per id. A change
	// between frames is the sound. Everything here is presentation — the state
	// itself is the server's; this map is the client's memory of it.
	private cueGrounded = new Map<string, boolean>();
	private cueAirJumps = new Map<string, number>();
	private cueDashing = new Map<string, boolean>();
	private cueRolling = new Map<string, boolean>();
	private cueMelee = new Map<string, string>();
	private cuePlunging = new Map<string, boolean>();
	private cueBerserk = new Map<string, boolean>();
	/** What `__ibirikiState` reports: tallies of the kit actually happening. */
	private readonly ibirikiTally = {
		axeEvents: {} as Record<string, number>,
		myAxeEvents: {} as Record<string, number>,
		ruptures: 0,
		cursedFrames: 0,
		berserkFrames: 0,
		maxBloodlust: 0,
		sunderChargeFrames: 0,
		throwChargeFrames: 0,
		stompFrames: 0,
		berserkGunFrames: 0,
		berserkThrowChargeFrames: 0,
		frenzyHits: 0,
		frenzyChips: 0,
		frenzyGuardBreaks: 0,
	};
	private cueAmmo = new Map<string, number>();
	private cueReloading = new Map<string, boolean>();
	private cueDead = new Map<string, boolean>();

	/** The last frame's melee action, per fighter id — a change is a swing starting. */
	private lastMeleeAction = new Map<string, MeleeAction>();

	/** The last frame's plunge flag, per fighter id — a lift is a dive starting. */
	private lastPlunging = new Map<string, boolean>();

	/** The last frame's magazine, per fighter id — a drop is a shot. */
	private lastAmmo = new Map<string, number>();

	/**
	 * Every item id the client has already seen, keyed `"kind:id"`. An id that
	 * was not here last frame is an item that was just thrown — and the throw
	 * is the attack item use counts as for smoke reveal.
	 */
	private itemIdsSeen = new Set<string>();

	/**
	 * Reveal a concealed fighter who just attacked, and run their reveal
	 * timers out.
	 *
	 * A fighter hidden in their own side's smoke is invisible to the enemy
	 * right up until they commit — a swing, a shot, an item use — and the
	 * commit pops them back at the ghost alpha for `SMOKE_REVEAL_MS` (still
	 * no shadow, nameplate, health bar or blade, exactly the look the
	 * always-on ghost had). The attacks are read from the same states the
	 * renderer is already reading: `meleeAction` for a swing (the chain's
	 * three links are three different names, so each link reveals alone —
	 * which is right, every link is a commit), `plunging` when the Massive's
	 * dive starts, an ammo decrease for a shot, and a fresh canister in one
	 * of the item lists for an item use.
	 *
	 * Presentation only, like the occlusion above: nothing here is written
	 * back into the simulation. The enemy's client reads the same states
	 * from the same snapshots, so its reveal for a remote fighter's swing is
	 * as long as the swing the swing's owner committed to.
	 */
	private updateSmokeReveal(dtMs: number) {
		// What was just thrown this frame, per owner's server id.
		const freshItems = new Map<string, string[]>();
		const source = this.potgSample?.world ?? this.online;
		if (source) {
			this.noteFreshItems(freshItems, "he", source.heGrenades);
			this.noteFreshItems(freshItems, "trap", source.trapCanisters);
			this.noteFreshItems(freshItems, "smoke", source.smokeGrenades);
		}

		for (const e of this.queries.drawnFighters) {
			const id = e.fighter.id;
			const attacked = this.attackedThisFrame(e, freshItems);
			const left = (this.smokeRevealMs.get(id) ?? 0) - dtMs;
			let revealed = left > 0;
			if (attacked) {
				this.smokeRevealMs.set(id, SMOKE_REVEAL_MS);
				revealed = true;
			} else if (revealed) {
				this.smokeRevealMs.set(id, left);
			} else {
				this.smokeRevealMs.delete(id);
			}
			e.fighter.smokeRevealed = Boolean(e.fighter.smokeHidden) && revealed;
			// The same edge draws the throw: the item appeared, so the arm
			// that threw it is mid-follow-through.
			e.fighter.throwMs = freshItems.has(this.serverIdOf(id))
				? THROW_CLIP_MS
				: Math.max(0, (e.fighter.throwMs ?? 0) - dtMs);
		}
	}

	/**
	 * Did this fighter commit an attack since the last frame?
	 *
	 * Every branch also advances that attack's tracker, so the edge is only
	 * ever reported once. Asks nothing that is not already on this client:
	 * a dead or stunned fighter's states never move here, so none of the
	 * edges can fire for one.
	 */
	private attackedThisFrame(
		e: { fighter: { id: string }; body: PlayerPosition },
		freshItems: Map<string, string[]>,
	): boolean {
		const id = e.fighter.id;
		const body = e.body;
		let attacked = false;

		const action = body.meleeAction;
		if (action !== "none" && action !== this.lastMeleeAction.get(id)) {
			attacked = true;
		}
		this.lastMeleeAction.set(id, action);

		const plunging = body.plunging;
		if (plunging && !this.lastPlunging.get(id)) attacked = true;
		this.lastPlunging.set(id, plunging);

		const ammo = body.ammo;
		if (ammo < (this.lastAmmo.get(id) ?? ammo)) attacked = true;
		this.lastAmmo.set(id, ammo);

		if (freshItems.get(this.serverIdOf(id))?.length) attacked = true;

		return attacked;
	}

	/** Register the item entries added to `out` that the client has not seen yet. */
	private noteFreshItems(
		out: Map<string, string[]>,
		kind: string,
		items: readonly { id: number; ownerId: string }[],
	) {
		for (const item of items) {
			const key = `${kind}:${item.id}`;
			if (this.itemIdsSeen.has(key)) continue;
			this.itemIdsSeen.add(key);
			const owned = out.get(item.ownerId);
			if (owned) owned.push(key);
			else out.set(item.ownerId, [key]);
		}
	}

	// =========================================================
	//  AUDIO CUES
	// =========================================================

	/**
	 * How loud and how displaced a sound at `x,y` must be, from the local
	 * fighter's seat. 1 and 0 at your own feet; silence past `AUDIO_RANGE_PX`.
	 * A swing two screens away stays in the fight without the fight becoming a
	 * single 25Hz roar.
	 */
	private soundAt(x: number, y: number): { gain: number; pan: number } {
		const me = this.local.renderPos ?? this.local.body;
		const dx = x - me.x;
		const dy = y - me.y;
		const gain = clamp(1 - Math.hypot(dx, dy) / AUDIO_RANGE_PX, 0, 1);
		return { gain, pan: clamp(dx / AUDIO_PAN_RANGE_PX, -1, 1) };
	}

	/**
	 * Play a sound at a world position, with distance falloff and panning.
	 * Position-less sounds (UI, the FIGHT sting) go straight to the facade.
	 */
	private playAt(
		name: string,
		x: number,
		y: number,
		opts: { gain?: number } = {},
	) {
		const spot = this.soundAt(x, y);
		if (spot.gain <= 0) return;
		const gain = Math.max(0, spot.gain * (opts.gain ?? 1));
		if (gain === 0) return;
		sound.play(name, { gain, pan: spot.pan });
	}

	/**
	 * The one movement/weapon sound per fighter, when his body's state changes.
	 *
	 * The same edges the smoke reveal reads — a change in `meleeAction` is a
	 * swing starting, an ammo drop is a shot, a fresh item is a throw — plus
	 * the locomotion edges (grounded, dash, tumble, reload, a death and a
	 * life). A duel hears its own fight at full volume; a sixteen-fighter room
	 * hears only what is near the camera, because `playAt` attenuates and
	 * `sfx.ts` cooldowns per name.
	 *
	 * A replay does not make sound: the projector re-points the entities at
	 * recorded frames, and the recorded clip is the *past*. Only the live room
	 * makes noise.
	 */
	private scrubAudioCues() {
		if (this.potgSample) return;
		for (const e of this.queries.drawnFighters) {
			const id = e.fighter.id;
			const b = e.body;

			const grounded = this.cueGrounded.get(id) ?? b.grounded;
			if (grounded && !b.grounded) this.playAt("jump", b.x, b.y);
			else if (!grounded && b.grounded) this.playAt("land", b.x, b.y);
			this.cueGrounded.set(id, b.grounded);

			const jumps = this.cueAirJumps.get(id) ?? b.airJumps;
			if (jumps > b.airJumps) this.playAt("jump-air", b.x, b.y);
			this.cueAirJumps.set(id, b.airJumps);

			const dashing = this.cueDashing.get(id) ?? b.dashActiveTimer > 0;
			if (!dashing && b.dashActiveTimer > 0) this.playAt("dash", b.x, b.y);
			this.cueDashing.set(id, b.dashActiveTimer > 0);

			const rolling = this.cueRolling.get(id) ?? b.tumbleActiveTimer > 0;
			if (!rolling && b.tumbleActiveTimer > 0) this.playAt("roll", b.x, b.y);
			this.cueRolling.set(id, b.tumbleActiveTimer > 0);

			const move = b.meleeAction as string;
			if (move !== "none" && move !== this.cueMelee.get(id)) {
				this.playAt(this.swingSound(move), b.x, b.y);
			}
			this.cueMelee.set(id, move);

			// Ibiriki scents blood: the berserk's roar, on the edge.
			const berserk = b.bloodlust >= 1;
			if (berserk && !this.cueBerserk.get(id)) {
				this.playAt("berserk", b.x, b.y);
			}
			this.cueBerserk.set(id, berserk);

			if (b.plunging && !this.cuePlunging.get(id)) {
				this.playAt("massive-swing", b.x, b.y, { gain: 0.7 });
			}
			this.cuePlunging.set(id, b.plunging);

			const ammo = b.ammo;
			if (ammo < (this.cueAmmo.get(id) ?? ammo)) {
				this.playAt(this.shotSound(e.fighter.hero), b.x, b.y, { gain: 0.8 });
			}
			this.cueAmmo.set(id, ammo);

			const reloading = b.reloadTimer > 0;
			if (reloading && !this.cueReloading.get(id)) {
				this.playAt(this.reloadSound(e.fighter.hero), b.x, b.y, { gain: 0.8 });
			}
			this.cueReloading.set(id, reloading);

			const dead = e.fighter.hp <= 0;
			if (dead && !this.cueDead.get(id)) this.playAt("die", b.x, b.y);
			else if (!dead && this.cueDead.get(id)) this.playAt("spawn", b.x, b.y);
			this.cueDead.set(id, dead);
		}
	}

	/** Which point the local side is taking, and the quarter last heard. */
	private cueCapPoint = -1;
	private cueCapQuarter = 0;
	/** How many ticks the capture bar's quarters are: 25 / 50 / 75 / capture. */
	private static readonly CAP_TICK_STEPS = 4;

	/**
	 * The capture bar's own edge: a soft tick as the local side's progress
	 * crosses each quarter.
	 *
	 * Read from the snapshot, like every other audio edge — the server owns the
	 * bar, and a client that counted its own would tick for a capture the
	 * server had already refused. The capture itself is announced; this is the
	 * sound between the announcements, the one that says the bar is moving.
	 */
	private scrubControlAudio() {
		const control = this.online?.matchStatus?.teams?.control;
		const myTeam = this.online?.myTeam ?? null;
		if (!control || myTeam === null) {
			this.cueCapPoint = -1;
			this.cueCapQuarter = 0;
			return;
		}
		let point = -1;
		let progress = 0;
		control.points.forEach((p, i) => {
			if (p.attacker === myTeam) {
				point = i;
				progress = p.progress;
			}
		});
		if (point !== this.cueCapPoint) {
			this.cueCapPoint = point;
			// Seed with the quarter already showing: a bar joined mid-capture (a
			// team switch onto a 60% attempt) must not tick for quarters nobody
			// heard.
			this.cueCapQuarter =
				point >= 0
					? Math.min(
							Match.CAP_TICK_STEPS,
							Math.floor(progress * Match.CAP_TICK_STEPS),
						)
					: 0;
		}
		if (point < 0) return;
		const steps = Match.CAP_TICK_STEPS;
		const quarter = Math.min(steps, Math.floor(progress * steps));
		if (quarter > this.cueCapQuarter) {
			this.cueCapQuarter = quarter;
			// The last quarter is the capture itself — `control-captured`
			// announces that one, and two sounds for one event is a rattle.
			if (quarter > 0 && quarter < steps) sound.play("cap-tick");
		}
	}

	/** The swing's whoosh, by move: a slash; the chain links rise; nothing else. */
	private swingSound(move: string): string {
		switch (move) {
			case "slash":
				return "swing";
			case "slash2":
				return "swing";
			case "slash3":
				return "swing";
			case "stab":
				return "swing-stab";
			case "thrust":
				return "thrust";
			case "uppercut":
			case "shoryuken":
				return "uppercut";
			case "massive":
				return "massive-swing";
			// Ibiriki's viking sword: the hews are heavier air, the frenzy is
			// the plain swish (fast), and the Sunder is its own roar.
			case "hew":
			case "hew2":
			case "hew3":
				return "swing-heavy";
			case "rend":
			case "rend2":
			case "rend3":
				return "swing";
			case "sunder":
				return "sunder";
			default:
				return "swing";
		}
	}

	/**
	 * The one-shot's name, by the hero's ranged weapon: the rifle barks, the
	 * machine gun chatters, the shotgun booms. See specs/heroes.md.
	 */
	private shotSound(hero: string): string {
		if (hero === "ibiriki") return "axe-throw";
		return hero === "jeffs" ? "shot-heavy" : "shot";
	}

	/** The reload's rack: a clip weapon reloads in one action; the shotgun
	 * pumps a shell at a time. */
	private reloadSound(hero: string): string {
		return hero === "jeffs" ? "reload-shell" : "reload";
	}

	private updateUltimate(dtMs: number) {
		// A replay draws the hole *it recorded*, not whatever the live match is
		// doing underneath — the room keeps playing during the ceremony, and a
		// black hole that opened after the final whistle would otherwise be drawn
		// on top of footage of a different one.
		const replay = this.potgSample;
		if (replay) {
			this.updateReplayUltimate(replay, dtMs);
			return;
		}

		const session = this.online;
		if (!session) {
			// The `?offline=true` escape hatch has no server, and the ultimate is
			// server-owned end to end. It simply does not exist there — see
			// specs/ultimate.md.
			this.blackHole.update(null, [], dtMs);
			return;
		}

		const charge = session.localUlt;
		// The deck draws its ultimate button only when the meter is full, so it is
		// told on the armed boundary rather than on every frame. Armed is the
		// hero's own cap — the blossom needs less.
		const readyNow = charge >= ultCap(kitFor(this.hero).ultimate);
		if (readyNow !== this.ultReadyLast) {
			this.ultReadyLast = readyNow;
			if (readyNow) sound.play("ult-ready");
			EventBus.emit("ult-charge", {
				charge,
				cap: ultCap(kitFor(this.hero).ultimate),
			});
		}

		// The aim phase: while the ultimate button is held and a cast is legal,
		// show where the ultimate will go. Lia's is the grenade's arc; Anands'
		// is the dragon's straight line; Jeffs' is the storm's radius — the
		// same preview rule, three geometries.
		const at = this.local.renderPos ?? this.local.body;
		const centre = bodyCentre(at.x, at.y);
		const ultKind = kitFor(this.hero).ultimate;
		const aimMode: "arc" | "beam" | "radial" =
			ultKind === "dragon-thrust"
				? "beam"
				: ultKind === "death-blossom"
					? "radial"
					: "arc";
		this.ultAim.update(
			dtMs,
			this.ultAimVisible(),
			centre.x,
			centre.y,
			this.aimAngle,
			this.arena,
			aimMode,
		);

		const field: Singularity | null = session.singularity;
		const victims: PlayerPosition[] = [];
		if (field) {
			for (const e of this.queries.fighters) {
				if (e.fighter.hp <= 0) continue;
				const mine = fieldFor(
					field,
					this.serverIdOf(e.fighter.id),
					e.fighter.team,
				);
				const at = e.renderPos ?? e.body;
				if (singularityGrip(mine, at.x, at.y) === "held") victims.push(e.body);
			}
		}

		this.blackHole.syncGrenades(session.grenades, dtMs);
		this.blackHole.update(
			field,
			victims,
			dtMs,
			session.manager.myId,
			session.myTeam,
		);

		// The storm: a spinning field of gunfire around whoever is channelling.
		// The field is the *area* — the caster's own spin is already on their
		// sprite, drawn by the animation system from `blossomTimer`.
		this.blossomFx.update(session.blossom, dtMs);

		// Ibiriki's axes, charges, berserk and the rupture's bleed. Read off
		// the fighters' own predicted state and the snapshot's world objects.
		this.updateIbiriki(session, dtMs);

		this.updateDragon(dtMs);
	}

	/** The serpent behind whoever is riding a dragon that has no art of its own. */
	private updateDragon(dtMs: number) {
		// The dragon: a serpent behind whoever is riding. The rider's drawn
		// position is what the trail chases — the same smoothing rule as the
		// nameplates and the shadows. Anands' ride is her own art now (see
		// `HERO_CLIPS` in ecs/systems.ts), so the generated serpent has no
		// rider left.
		let rider: { x: number; y: number; vx: number; vy: number } | null = null;
		for (const e of this.queries.drawnFighters) {
			if (!e.sprite.visible) continue;
			if (e.body.dragonTimer <= 0 || e.fighter.hero === "anands") continue;
			const pos = e.renderPos ?? e.body;
			rider = {
				x: pos.x + PLAYER_WIDTH / 2,
				y: pos.y + PLAYER_HEIGHT / 2,
				vx: e.body.dragonVX,
				vy: e.body.dragonVY,
			};
			break;
		}
		this.dragonFx.update(rider, dtMs);
	}

	/**
	 * The ultimates and Ibiriki's layer, off the footage.
	 *
	 * The same effect classes the live match feeds, handed recorded objects. The
	 * one-shots that announce an opening are read off the object's first frame,
	 * which is how the session finds them in a snapshot too.
	 */
	private updateReplayUltimate(replay: ReplaySample, dtMs: number) {
		const { world, fighters } = replay;
		const viewer = this.viewer();
		this.ultAim.update(dtMs, false, 0, 0, 0, this.arena);

		const hole = world.singularity;
		if (hole && this.replayOpened(`hole:${hole.id}`)) {
			this.blackHole.detonate(hole.x, hole.y, hole.ownerTeam);
		}
		const held = hole
			? fighters
					.filter(
						(f) =>
							f.hp > 0 &&
							singularityGrip(
								fieldFor(hole, f.member.id, f.member.team),
								f.state.x,
								f.state.y,
							) === "held",
					)
					.map((f) => f.state)
			: [];
		this.blackHole.syncGrenades(world.grenades, dtMs);
		this.blackHole.update(hole, held, dtMs, viewer.id, viewer.team);

		const storm = world.blossom;
		if (storm && this.replayOpened(`storm:${storm.id}`)) {
			this.blossomFx.open(storm.x, storm.y, storm.ownerTeam);
		}
		this.blossomFx.update(storm, dtMs);

		const { rupture } = world;
		if (rupture && this.replayOpened(`rupture:${rupture.id}`)) {
			const at = fighters.find((f) => f.member.id === rupture.ownerId)?.state;
			if (at) {
				this.ibirikiFx.ruptureOpened(
					at.x + PLAYER_WIDTH / 2,
					at.y + PLAYER_HEIGHT,
					rupture.ownerTeam,
				);
			}
		}
		this.ibirikiFx.syncAxes(world.axes, this.itemClock, viewer.id, true);
		this.ibirikiFx.update(this.ibirikiViews(), rupture, dtMs);
		this.updateDragon(dtMs);
	}

	/** True the first time the footage shows this object. */
	private replayOpened(key: string): boolean {
		if (this.potgOpened.has(key)) return false;
		this.potgOpened.add(key);
		return true;
	}

	/**
	 * May the ultimate's aim arc be shown right now?
	 *
	 * The mirror image of the server's cast conditions in `tryCastUltimate`,
	 * asked of what the *client* knows: the button is held, the meter is full,
	 * and nothing that would refuse the cast on release is true. It is
	 * presentation — the server still decides the cast — but an arc shown for a
	 * cast that will be silently refused is a lie about the button.
	 *
	 * The one asymmetry is deliberate: the client cannot know about a throw
	 * waiting on the far side of somebody else's freeze, but that state only
	 * exists *during* a cinematic, and `frozen` covers it.
	 */
	private ultAimVisible(): boolean {
		const session = this.online;
		if (!session) return false;
		if (session.frozen) return false;
		// Lia's cast is refused while a hole is open — one black hole per room.
		// Anands' is not: the hole is the *counter* to the dragon, and a dragon
		// thrown into one is a dragon about to be caught, which is a real
		// decision the aim has to be able to show. The blossom is refused while
		// a storm is open, exactly like the hole — two storms would argue
		// about whose radius a fighter inside both is being shredded by.
		if (kitFor(this.hero).ultimate === "black-hole") {
			if (session.singularity) return false;
			if (session.grenades.length > 0) return false;
		}
		if (kitFor(this.hero).ultimate === "death-blossom") {
			if (session.blossom) return false;
		}
		if (session.matchStatus?.phase !== "live") return false;
		if (!this.input.actionDown("ultimate")) return false;
		if (this.local.fighter.hp <= 0) return false;
		if (isStunned(this.local.body) || isKnockedDown(this.local.body)) {
			return false;
		}
		return session.localUlt >= ultCap(kitFor(this.hero).ultimate);
	}

	/** Last value pushed over `ult-charge`, so the deck is told only on a change. */
	private ultReadyLast = false;

	/**
	 * May this fighter's ultimate charge aura be drawn right now?
	 *
	 * The local fighter answers with the same mirror of the server's cast
	 * conditions the aim arc uses: the button is held, the meter is full, and
	 * nothing would refuse the cast on release. A remote answers from what the
	 * **server** echoed about it — the held button travels in the input, so the
	 * input the server consumed tells the room a charge-up is happening one
	 * snapshot after it starts — plus the same room and fighter conditions.
	 *
	 * The aura is the room's tell that a cast is imminent, and like the arc it
	 * must never appear for a cast that will be refused: an aura on a fighter
	 * with an empty meter is a lie about the button.
	 */
	private ultAuraVisible(id: string): boolean {
		if (this.potgSample) return this.potgCharging.has(id);
		if (id === LOCAL_ID) return this.ultAimVisible();
		const session = this.online;
		if (!session) return false;
		if (session.frozen) return false;
		if (session.singularity) return false;
		if (session.grenades.length > 0) return false;
		if (session.matchStatus?.phase !== "live") return false;
		const entity = this.remotes.get(id);
		if (!entity) return false;
		if (entity.fighter.hp <= 0) return false;
		if (isStunned(entity.body) || isKnockedDown(entity.body)) return false;
		const remoteCap = ultCap(kitFor(session.heroOf(id) ?? this.hero).ultimate);
		if (session.ultOf(id) < remoteCap) return false;
		return session.ultHeldBy(id);
	}

	/**
	 * The id the *server* knows an entity by.
	 *
	 * The local fighter's entity is keyed `"local"` — it is created before this
	 * client has been told who it is, and the key is also its effects key, so it
	 * cannot be renamed later without orphaning every sprite bound to it.
	 *
	 * That is harmless right up until something asks a question the server also
	 * asks. The black hole's friendly-fire rule compares against `field.ownerId`,
	 * which is a server id — so `fieldFor(field, "local")` never matched the
	 * caster, and the caster's *own* client drew them being torn apart inside
	 * their own hole. Found by `scripts/ultimate-probe.ts`, which reported the
	 * held fighter as `"local"` on a client where that was the caster.
	 *
	 * The simulation was never wrong: `OnlineSession` looks the field up by
	 * `manager.myId` and always did. This is the presentation layer needing the
	 * same name for the same fighter.
	 */
	private serverIdOf(entityId: string): string {
		if (entityId.startsWith(ACTOR_PREFIX)) {
			return entityId.slice(ACTOR_PREFIX.length);
		}
		return entityId === LOCAL_ID
			? (this.online?.manager.myId ?? entityId)
			: entityId;
	}

	/** The effects key of the fighter on screen that the server calls `serverId`. */
	private drawnIdOf(serverId: string): string {
		if (this.replaying) return ACTOR_PREFIX + serverId;
		return serverId === this.online?.manager.myId ? LOCAL_ID : serverId;
	}

	/**
	 * Whose eyes the arena is drawn through: which traps are faded, which smoke
	 * is a haze. This client's — or, in a replay, the protagonist's, because it is
	 * their play and their cover should look like cover.
	 */
	private viewer(): { id: string; team: TeamId | null } {
		const lead = this.potgSample && this.potgReplay?.clip.protagonist;
		if (lead) return { id: lead.id, team: lead.team };
		return {
			id: this.online?.manager.myId ?? "",
			team: this.online?.myTeam ?? null,
		};
	}

	/**
	 * Play one-shot effects — the live match's as they arrive, a replay's as the
	 * footage passes them. One path, so a spark cannot exist in only one of them.
	 */
	private drawEvents(e: PotgEvents) {
		for (const hit of e.melee ?? []) {
			// The keys are the drawn fighters', not the server's: this client's own
			// fighter goes by another name on screen.
			this.fx.impact(
				hit,
				hit.victimId && this.drawnIdOf(hit.victimId),
				this.drawnIdOf(hit.attackerId),
			);
		}
		for (const deny of e.denies ?? []) this.denyFx.deny(deny.x, deny.y);
		for (const b of e.explosions ?? []) this.items.explode(b.x, b.y, b.radius);
		for (const root of e.rooted ?? []) {
			const me = this.viewer().id;
			const mine = root.ownerId === me;
			this.rootedFx.rooted(root.x, root.y, mine);
			// The burst is the trap going off: it is single-use, and the server has
			// already taken it out of the world.
			this.items.trapBurst(root.x, root.y, mine || root.victimId === me);
		}
		for (const b of e.blockedBullets ?? []) {
			this.fx.blockBullet(b.x, b.y, this.drawnIdOf(b.victimId));
		}
		for (const hit of e.axeHits ?? []) this.ibirikiFx.axeHit(hit);
		for (const p of e.ammoPickups ?? []) this.ammoPackFx.burst(p.x, p.y);
	}

	/** One row of the kill feed. `who` answers for the match or for the footage. */
	private showKill(
		{ killerId, victimId, cause }: KillEventMsg,
		who: (id: string) => {
			name: string;
			team: TeamId | null;
			hero: HeroId | null;
		},
	) {
		const killer = killerId === null ? null : who(killerId);
		const victim = who(victimId);
		const myId = this.online?.manager.myId;
		EventBus.emit(HUD_EVENTS.kill, {
			killerId,
			killer: killer?.name ?? "the arena",
			victimId,
			victim: victim.name,
			cause,
			hero: killer?.hero ?? null,
			killerTeam: killer?.team ?? null,
			victimTeam: victim.team,
			mine: killerId === myId || victimId === myId,
		});
	}

	/** The fighter entity the server knows as `serverId`, if this client draws one. */
	private entityByServerId(serverId: string) {
		for (const e of this.queries.fighters) {
			if (this.serverIdOf(e.fighter.id) === serverId) return e;
		}
		return undefined;
	}

	/**
	 * Ibiriki's layer: the axes off the snapshot, and every fighter's charges,
	 * berserk and bleed off their own predicted state. Presentation only.
	 */
	private updateIbiriki(session: OnlineSession, dtMs: number) {
		this.ibirikiFx.syncAxes(
			session.axes,
			session.renderClock,
			session.manager.myId,
		);
		const rupture = session.rupture;
		this.ibirikiFx.update(this.ibirikiViews(), rupture, dtMs);
		// The local fighter's curse is told to the HUD, which draws the red
		// vignette and DON'T MOVE over the whole screen.
		const myId = session.manager.myId;
		const cursed = rupture !== null && rupture.victims.includes(myId);
		const me = this.local.body;
		const t = this.ibirikiTally;
		if (cursed) t.cursedFrames++;
		if (me.bloodlust >= 1) {
			t.berserkFrames++;
			// The frenzy's must-be-zeros: no ranged stance, no throw wind-up.
			if (me.stance === "gun") t.berserkGunFrames++;
			if (me.throwChargeTimer > 0) t.berserkThrowChargeFrames++;
		}
		t.maxBloodlust = Math.max(t.maxBloodlust, me.bloodlust);
		if (me.chargeTimer > 0 && me.stance === "sword") t.sunderChargeFrames++;
		if (me.throwChargeTimer > 0) t.throwChargeFrames++;
		if (me.stompTimer > 0) t.stompFrames++;
		EventBus.emit("rupture-state", {
			active: cursed,
			msLeft: cursed ? rupture.remainingMs : 0,
			totalMs: rupture?.totalMs ?? 0,
		});
	}

	/** Every fighter on screen, as Ibiriki's effects want them. */
	private ibirikiViews(): IbirikiFighterView[] {
		const views: IbirikiFighterView[] = [];
		for (const e of this.queries.drawnFighters) {
			if (!e.sprite.visible) continue;
			const at = e.renderPos ?? e.body;
			views.push({
				serverId: this.serverIdOf(e.fighter.id),
				team: e.fighter.team,
				x: at.x,
				y: at.y,
				body: e.body,
				ibiriki: e.fighter.hero === "ibiriki",
				alive: e.fighter.hp > 0,
			});
		}
		return views;
	}

	/**
	 * Rebuild the arena and its backdrop in place.
	 *
	 * `drawArena` owns the platform layer, the `Skybox` owns the pixels behind
	 * it, and both are children of `stage.background` — so a room that learns
	 * its authoritative width after connecting has to rebuild both together.
	 * The skybox is destroyed first: a rebuild must not leave a stale panorama
	 * under the new one.
	 */
	private redrawArena() {
		this.skybox?.destroy();
		drawArena(
			this.stage.background,
			this.stage.arena,
			this.arena,
			tileStyleChoice(),
		);
		this.skybox = createBackdrop(
			this.stage.background,
			this.view,
			themeOf(tilemapFromWorld(this.arena)),
		);
		// The camera may already be scrolled when a room corrects its width;
		// position the fresh backdrop before the next frame can show it at 0.
		this.skybox.update(
			this.stage.cameraX,
			this.stage.cameraY,
			0,
			this.view.width / this.stage.zoom,
			this.view.height / this.stage.zoom,
		);
		window.__skyboxDebug = this.skyboxHook;
		window.__tilemapDebug = this.tilemapHook;
	}

	/**
	 * Swap only the platform layer, in place.
	 *
	 * The arena container is cleared and redrawn from the same map rectangles;
	 * the skybox, camera, simulation and fighters are untouched. This is what
	 * makes Art/Flat a genuine live graphics option rather than a restart.
	 */
	private refreshPlatforms() {
		drawPlatforms(this.stage.arena, this.arena, tileStyleChoice());
		window.__tilemapDebug = this.tilemapHook;
	}

	/**
	 * Swap only the backdrop, in place.
	 *
	 * The Graphics menu can change the skybox mid-match. The arena platforms,
	 * camera and simulation are untouched; only the skybox container is
	 * rebuilt around the newly loaded textures.
	 */
	private refreshSkybox() {
		this.skybox?.destroy();
		this.skybox = createBackdrop(
			this.stage.background,
			this.view,
			themeOf(tilemapFromWorld(this.arena)),
		);
		this.skybox.update(
			this.stage.cameraX,
			this.stage.cameraY,
			0,
			this.view.width / this.stage.zoom,
			this.view.height / this.stage.zoom,
		);
		window.__skyboxDebug = this.skyboxHook;
	}

	/**
	 * Capture the same frame with and without fighter sprites, then measure how
	 * separable the bodies are from the world behind them.
	 *
	 * The with/without pair is the whole trick: the difference is the body
	 * mask, and the without-frame is exactly the background the body covers.
	 * A guessed bounding box would include the platform and the sky, and a
	 * palette picked from the atlas would ignore what is actually behind the
	 * fighter at that spot. The two extracts are synchronous, so no tick — and
	 * therefore no sky drift, waterfall frame or animation — can slip between
	 * them.
	 *
	 * Presentation-only; it never touches the simulation. `scripts/readability-probe.ts`
	 * is the caller.
	 */
	readabilitySnapshot(renderer: Renderer): ReadabilitySnapshot | null {
		const root = this.stage.root;
		const fighters = [...this.queries.fighters];
		const withCanvas = renderer.extract.canvas(root) as HTMLCanvasElement;
		const visible: [Sprite, boolean][] = [];
		for (const e of fighters) {
			const sprite = e.sprite;
			if (!sprite) continue;
			visible.push([sprite, sprite.visible]);
			sprite.visible = false;
		}
		let bgCanvas: HTMLCanvasElement;
		try {
			bgCanvas = renderer.extract.canvas(root) as HTMLCanvasElement;
		} finally {
			for (const [sprite, wasVisible] of visible) sprite.visible = wasVisible;
		}
		const fgCtx = withCanvas.getContext("2d", { willReadFrequently: true });
		const bgCtx = bgCanvas.getContext("2d", { willReadFrequently: true });
		if (!fgCtx || !bgCtx) return null;
		const metrics = measureReadability(
			fgCtx.getImageData(0, 0, withCanvas.width, withCanvas.height),
			bgCtx.getImageData(0, 0, bgCanvas.width, bgCanvas.height),
		);
		return {
			cameraX: this.stage.cameraX,
			variant: this.skybox?.debugState().variant ?? "off",
			metrics,
			withFighters: withCanvas.toDataURL("image/png"),
			background: bgCanvas.toDataURL("image/png"),
			combatants: fighters.flatMap((e) => {
				const sprite = e.sprite;
				if (!sprite) return [];
				const b = sprite.getBounds();
				return [
					{
						id: e.fighter.id,
						x: Math.round(b.x),
						y: Math.round(b.y),
						w: Math.round(b.width),
						h: Math.round(b.height),
					},
				];
			}),
		};
	}

	/**
	 * The same frame with and without the smoke, and how far apart they are on
	 * screen. The drawn alpha and tint cannot answer that: a pale haze is
	 * readable over a dark deck and gone against a bright sky.
	 * `scripts/smoke-probe.ts` is the caller.
	 */
	smokeSnapshot(renderer: Renderer): SmokeSnapshot | null {
		const cloud = this.items.debugSmoke().clouds[0];
		if (!cloud) return null;
		const root = this.stage.root;
		// A fixed frame, so both extracts share the screen's own coordinates.
		const frame = new Rectangle(0, 0, this.view.width, this.view.height);
		const capture = () =>
			renderer.extract.canvas({
				target: root,
				frame,
				resolution: 1,
			}) as HTMLCanvasElement;
		const shown = capture();
		const hidden = this.items.withoutSmoke(capture);
		const pixels = (c: HTMLCanvasElement) =>
			c.getContext("2d")?.getImageData(0, 0, c.width, c.height);
		const a = pixels(shown);
		const b = pixels(hidden);
		if (!a || !b) return null;
		return {
			friendly: cloud.friendly,
			contrast: measureSmoke(
				a,
				b,
				cloud.x - this.stage.cameraX,
				cloud.y - this.stage.cameraY,
				SMOKE_RADIUS,
			),
			image: shown.toDataURL("image/png"),
		};
	}

	/**
	 * The follow camera: keep the local fighter on screen, clamped to the world.
	 *
	 * A room wider than the viewport scrolls horizontally (and would scroll
	 * vertically too if the world were ever taller than a screen). The fighter
	 * is kept near the centre, and the camera's per-frame movement is capped —
	 * deliberately: the diagnostic reads `camera_x`/`camera_y` scroll as jitter,
	 * and a dash at 1000px/s would otherwise trip the 15px threshold on the
	 * frames it flies. On a single-screen arena `maxX` is zero and the camera
	 * never moves, exactly as it always has.
	 *
	 * Reads the *drawn* position, like the nameplates and the aim beam — the
	 * sprite is what a player watches, so the camera tracks it, not the body.
	 */
	private updateCamera() {
		const at = this.local.renderPos ?? this.local.body;
		const centreX = at.x + PLAYER_WIDTH / 2;
		const centreY = at.y + PLAYER_HEIGHT / 2;

		const maxX = Math.max(0, this.arena.right - this.view.width);
		const maxY = Math.max(0, this.arena.bottom - this.view.height);
		const targetX = clamp(centreX - this.view.width / 2, 0, maxX);
		const targetY = clamp(centreY - this.view.height / 2, 0, maxY);

		const dx = targetX - this.stage.cameraX;
		const dy = targetY - this.stage.cameraY;
		const dist = Math.hypot(dx, dy);
		if (dist <= CAMERA_MAX_STEP_PX) {
			this.stage.setScroll(targetX, targetY);
		} else {
			const t = CAMERA_MAX_STEP_PX / dist;
			this.stage.setScroll(
				this.stage.cameraX + dx * t,
				this.stage.cameraY + dy * t,
			);
		}
	}

	// =========================================================
	//  PLAY OF THE GAME
	// =========================================================
	//
	// The ceremony that runs between the final frag and the podium: a pre-roll of
	// camera work over the moment the server picked, then the footage itself.
	//
	// **The replay is a projector bolted onto the live match, not a second
	// renderer.** Everything below poses its own actors from recorded state, hides
	// the live fighters and hands the camera to `PotgDirector`; the animation,
	// sprite-sync, nameplate, shadow and sword-effect systems then run exactly as
	// they do in a fight. Nothing here touches the netcode: the session keeps
	// predicting, reconciling and sending input underneath.

	/** The running replay, or undefined outside the ceremony. */
	private potgReplay: PotgReplay | undefined;
	/** What the server announced, kept for the overlay and the probe. */
	private potgAnnounce: PotgAnnounce | null = null;
	/**
	 * The victory card's timing, driven off `elapsed` rather than timers so the
	 * ceremony stays in step with the loop that draws it.
	 *
	 * The match ends, the arena is left alone for `VICTORY_BREATHING_MS`, the
	 * victory card slams in for `VICTORY_HOLD_MS`, and only then may the Play of
	 * the Game begin — the cut from the last frag straight to a full-screen
	 * ceremony was the abruptness the breathing exists to fix. The announce
	 * travels in the same breath as `match-over`, so it is parked in
	 * `pendingPotg` until the window has closed.
	 */
	private victoryMsg: MatchOverMsg | null = null;
	private victoryShowAt: number | null = null;
	private victoryDoneAt: number | null = null;
	private victoryWindowOver = false;
	private pendingPotg: PotgAnnounce | null = null;
	/** The sample drawn this frame, so the camera and the ultimate FX agree on it. */
	private potgSample: ReplaySample | null = null;
	/**
	 * The replay's cast: an entity of its own for **every** fighter in the clip.
	 *
	 * It used to borrow the live fighters and conjure one only for whoever had
	 * left. A borrowed fighter keeps its owner's present — the hero they have
	 * since changed to, the animation clock and the item pose the live match is
	 * still driving underneath — and the live update puts all of it back every
	 * frame. The live ones are hidden instead, and share nothing.
	 */
	private readonly potgActors = new Map<string, FighterEntity>();
	/** Actors with an armed ultimate held on this frame of footage. */
	private readonly potgCharging = new Set<string>();
	/** Holes, storms and ruptures the footage has already announced. */
	private readonly potgOpened = new Set<string>();
	/** The clip, on its way while the victory card is up. */
	private potgFootage: Promise<PotgClip | null> | null = null;
	/** The live match's thrown items, parked while the footage has its own. */
	private potgLiveItems: Set<string> | null = null;
	/** What the replay drew against what was recorded. See `PotgFidelity`. */
	private readonly potgFidelity = {
		fired: 0,
		wrongHero: 0,
		casts: 0,
		world: {} as Record<string, number>,
	};
	/** The replay's own projectile layer, so live bullets can be hidden wholesale. */
	private potgProjectiles: Container | undefined;
	private potgBulletPool: SpritePool | undefined;
	/**
	 * Where the camera went, sampled per phase, for `scripts/potg-probe.ts`.
	 *
	 * The pre-roll's entire job is to move the camera, and nothing else in the
	 * game can see that it did: no metric reads zoom, and a cinematic that
	 * silently degraded into a static shot would still pass every other probe.
	 */
	private readonly potgTrack: PotgTrackEntry[] = [];
	/**
	 * Footage-clock ms of clip animation the replay has drawn for the
	 * protagonist, and the last `anim.elapsedMs` seen per fighter.
	 *
	 * This exists because "the replay's movements look wrong next to the match"
	 * has no metric anywhere else: the footage runs at `rate` (0.35 in the
	 * pre-roll, down to 0.32 at a beat) while a presentation system fed the wall
	 * delta draws legs at full speed under a crawling world. The tally is taken
	 * from what the animation system actually advanced — `elapsedMs` moves only
	 * for the clock-driven clips, and a clip switch resets it, so only positive
	 * deltas count. `scripts/potg-probe.ts` divides its growth by the wall time
	 * times the footage rate and asserts the world runs on the footage clock.
	 */
	private potgAnimActorMs = 0;
	/** Per-frame record of what the replay drew. See `PotgTraceRow`. */
	private readonly potgTrace: PotgTraceRow[] = [];
	private readonly potgAnimSeen = new Map<string, number>();

	/**
	 * Open the victory window: breathing room first, then the card, then the
	 * ceremony. Idempotent — the first caller (whichever of `match-over` and
	 * the announcement lands first) sets the schedule, and the other fills in
	 * the payload.
	 */
	private scheduleVictoryWindow() {
		if (this.victoryShowAt !== null || this.victoryWindowOver) return;
		const now = this.elapsed;
		this.victoryShowAt = now + VICTORY_BREATHING_MS;
		this.victoryDoneAt = now + VICTORY_BREATHING_MS + VICTORY_HOLD_MS;
	}

	/**
	 * Advance the victory window on the game loop's own clock.
	 *
	 * Driven off `elapsed` rather than `setTimeout` for the same reason the
	 * director is driven off a delta: the ceremony is a sequence of moments,
	 * and the loop that draws them should be the one that decides when they
	 * happen. A tab that stalls the loop stalls the card with it, which is
	 * exactly what a timer-based version would not do.
	 */
	private stepVictoryWindow() {
		if (this.victoryShowAt !== null && this.elapsed >= this.victoryShowAt) {
			this.victoryShowAt = null;
			EventBus.emit("victory-show", {
				over: this.victoryMsg,
				myId: this.online?.manager.myId ?? "",
				myTeam: this.local.fighter.team,
			});
		}
		if (this.victoryDoneAt !== null && this.elapsed >= this.victoryDoneAt) {
			this.victoryDoneAt = null;
			this.victoryWindowOver = true;
			// The card takes itself down and — in the same frame, so React sees
			// one transition — the ceremony begins. If no announcement ever came,
			// the podium takes the screen instead.
			EventBus.emit("victory-done", null);
			this.beginPendingPotg();
		}
	}

	/** Start the ceremony if an announcement is waiting for the window to close. */
	private beginPendingPotg() {
		if (!this.pendingPotg) return;
		const msg = this.pendingPotg;
		this.pendingPotg = null;
		this.beginPlayOfTheGame(msg);
	}

	/**
	 * The server picked a play. Put the card up, then go and get the footage.
	 *
	 * The card is up *before* the fetch resolves, deliberately: the announcement
	 * is a datagram that has already arrived and the clip is a few hundred
	 * kilobytes over HTTP. A ceremony that waited for the footage would show
	 * nothing at all on a slow link, and nothing is exactly what a lost fetch
	 * would leave behind.
	 */
	private beginPlayOfTheGame(msg: PotgAnnounce) {
		this.potgAnnounce = msg;
		this.potgTrack.length = 0;
		EventBus.emit("potg-begin", msg);
		console.log(
			`[POTG] ${msg.protagonistName}: ${msg.headline} (${msg.score})`,
		);
		if (!msg.hasClip) {
			// Scored, but the footage did not survive — a play in the opening seconds
			// of a match has almost no lead-in to cut from. The card stands on its
			// own and takes itself down.
			EventBus.emit("potg-cardonly", msg);
			return;
		}
		void this.loadPlayOfTheGame(msg);
	}

	private fetchFootage(msg: PotgAnnounce) {
		// The footage lives on the game server the match ran on — which is not
		// necessarily the host the page came from, once matches span regions.
		return fetchPotgClip(
			msg.roomId,
			httpBaseFor(this.gameServer, window.location.protocol),
		);
	}

	private async loadPlayOfTheGame(msg: PotgAnnounce) {
		const clip = await (this.potgFootage ?? this.fetchFootage(msg));
		// Usually already here, and then the reel would begin before the overlay has
		// taken the victory card down. One frame lets the curtain close over it.
		await new Promise(requestAnimationFrame);
		// The match may have restarted, or the player skipped, while this was in
		// flight. Both clear the announcement, and starting a replay against a
		// match that has moved on is how a cutscene ends up over a live fight.
		if (!clip || this.potgAnnounce !== msg) {
			if (this.potgAnnounce === msg) EventBus.emit("potg-cardonly", msg);
			return;
		}
		this.potgReplay = new PotgReplay(clip);
		this.potgSample = null;
		this.potgOpened.clear();
		this.potgFidelity.fired = 0;
		this.potgFidelity.wrongHero = 0;
		this.potgFidelity.casts = 0;
		this.potgFidelity.world = {};
		this.potgLiveItems = this.itemIdsSeen;
		this.itemIdsSeen = new Set();
		this.clearArenaFx();
		this.potgAnimActorMs = 0;
		this.potgTrace.length = 0;
		this.potgAnimSeen.clear();
		this.ensurePotgLayers();
		// The reel's own theme: the announcement already stung; now the reel
		// really starts, and the music clears the floor for it.
		sound.play("potg");
		sound.duck(DUCK_POTG_MS);
		// The live projectiles belong to a match that is still running underneath
		// this. Hidden as a layer rather than released one by one: the session owns
		// that pool and will keep filling it.
		this.stage.projectiles.visible = false;
		EventBus.emit("potg-start", {
			roomId: clip.roomId,
			durationMs: clip.durationMs,
			frames: clip.frames.length,
		});
	}

	private ensurePotgLayers() {
		if (this.potgProjectiles) return;
		const layer = new Container();
		// Directly above the live projectile layer, so replayed bullets sit in the
		// same place in the draw order the real ones do — in front of the fighters,
		// behind the effects and the nameplates.
		const at = this.stage.shake.getChildIndex(this.stage.projectiles) + 1;
		this.stage.shake.addChildAt(layer, at);
		this.potgProjectiles = layer;
		this.potgBulletPool = new SpritePool(layer, tex(TEX.fireball));
	}

	/**
	 * Advance the replay and pose its cast from recorded state.
	 *
	 * Called *after* the live update, which shows and moves the live fighters, so
	 * this has the last word on what is on screen.
	 */
	private stepReplay(dtMs: number): ReplaySample | null {
		const replay = this.potgReplay;
		if (!replay) return null;

		const sample = replay.step(dtMs);
		if (!sample) {
			this.endPlayOfTheGame();
			return null;
		}
		this.potgSample = sample;

		this.hideLiveFighters();
		for (const actor of this.potgActors.values()) actor.sprite.visible = false;
		this.potgCharging.clear();
		for (const f of sample.fighters) {
			const actor = this.replayActor(f.member, f.hero);
			actor.body = f.state;
			// The drawn position is the body's: the render smoother's offset belongs
			// to a prediction that is not happening.
			actor.renderPos = f.state;
			actor.fighter.hp = f.hp;
			actor.fighter.name = f.member.name;
			actor.fighter.team = f.member.team;
			actor.sprite.visible = true;
			this.potgAims.set(actor.fighter.id, f.aim);
			if (f.charging) this.potgCharging.add(actor.fighter.id);
		}
		for (const events of sample.events) {
			this.drawEvents(events);
			for (const kill of events.kills ?? []) {
				// Named off the footage: the killer may have left, or changed hero.
				this.showKill(kill, (id) => {
					const f = sample.fighters.find((x) => x.member.id === id);
					return {
						name: f?.member.name ?? id,
						team: f?.member.team ?? null,
						hero: f?.hero ?? null,
					};
				});
			}
			this.potgFidelity.fired += countEvents(events);
		}
		if (sample.cast) this.showReplayCast(sample);

		this.syncReplayBullets(sample);
		EventBus.emit("potg-shot", sample.shot);
		return sample;
	}

	/** Where each actor was aiming, by entity id. The live cursor is not in it. */
	private readonly potgAims = new Map<string, number>();

	/** The actor that plays one cast member, as the hero they were just then. */
	private replayActor(member: PotgCastMember, hero?: HeroId): FighterEntity {
		const known = this.potgActors.get(member.id);
		if (known) {
			if (hero && known.fighter.hero !== hero) this.wearHero(known, hero);
			return known;
		}
		const mine = member.id === this.online?.manager.myId;
		const actor = this.spawnFighter(
			ACTOR_PREFIX + member.id,
			mine,
			0,
			0,
			1,
			hero,
		);
		this.potgActors.set(member.id, actor);
		return actor;
	}

	/**
	 * Take the live match off the screen while it carries on underneath.
	 *
	 * Every frame, not once: somebody can join during the ceremony. An invisible
	 * sprite takes its nameplate, shadow and sword with it — the systems ask.
	 */
	private hideLiveFighters() {
		for (const e of [this.local, ...this.remotes.values()]) {
			if (!e.sprite.visible) continue;
			e.sprite.visible = false;
			this.fx.forget(e.fighter.id);
		}
	}

	/** The ultimate's portrait card, for the caster in the footage. */
	private showReplayCast(sample: ReplaySample) {
		const { cast } = sample;
		const caster = sample.fighters.find((f) => f.member.id === cast?.casterId);
		if (!cast || !caster) return;
		this.potgFidelity.casts++;
		EventBus.emit("ultimate-cast", {
			casterId: cast.casterId,
			casterName: caster.member.name,
			hero: caster.hero,
			mine: cast.casterId === this.online?.manager.myId,
			durationMs: cast.remainingMs,
		});
	}

	/**
	 * Wipe every effect off the arena.
	 *
	 * On the way in and on the way out: the live match's smoke has no business in
	 * the footage, and the footage's has none in the live match. Whatever is still
	 * standing is redrawn from the next frame's own list.
	 */
	private clearArenaFx() {
		this.fx.reset();
		this.blackHole.reset();
		this.blossomFx.reset();
		this.ibirikiFx.reset();
		this.dragonFx.reset();
		this.denyFx.reset();
		this.rootedFx.reset();
		this.trapClampFx.reset();
		this.items.reset();
		EventBus.emit("ultimate-clear");
	}

	private syncReplayBullets(sample: ReplaySample) {
		const pool = this.potgBulletPool;
		if (!pool) return;
		const { bullets } = sample.world;
		const sprites = pool.take(bullets.length);
		bullets.forEach((b, i) => {
			const sprite = sprites[i];
			if (!sprite) return;
			const owner = sample.fighters.find((f) => f.member.id === b.ownerId);
			styleBullet(sprite, owner?.member.team ?? null, b.pellet === true, b);
			sprite.position.set(b.x, b.y);
		});
	}

	/**
	 * Accumulate the clip-animation clock the replay is actually drawing.
	 *
	 * Read off the entity's own `anim.elapsedMs` after the animation system ran,
	 * never off the delta the match passed in: instrumentation that measured its
	 * own argument would report the fix instead of the drawing. A clip switch
	 * resets the clock, so the negative delta is skipped and the new clip's
	 * growth is picked up from zero on the next frame.
	 */
	private tallyReplayAnimation(sample: ReplaySample) {
		const actorId = this.potgReplay?.clip.protagonist.id;
		for (const fighter of sample.fighters) {
			const entity = this.replayActor(fighter.member);
			const prev = this.potgAnimSeen.get(fighter.member.id);
			const now = entity.anim.elapsedMs;
			if (prev !== undefined && now > prev && fighter.member.id === actorId) {
				this.potgAnimActorMs += now - prev;
			}
			this.potgAnimSeen.set(fighter.member.id, now);
		}
	}

	/** Append what this frame drew, read off the entities rather than the clip. */
	private traceReplay(sample: ReplaySample) {
		const id = this.potgReplay?.clip.protagonist.id;
		const lead = sample.fighters.find((f) => f.member.id === id);
		if (!lead) return;
		const { body, sprite } = this.replayActor(lead.member);
		// Judged against the clip itself rather than the sample that was drawn from
		// it, so a projector that misread the footage cannot vouch for itself.
		const clip = this.potgReplay?.clip;
		const frame = clip?.frames.filter((f) => f.t <= sample.shot.clipMs).at(-1);
		for (const p of frame?.p ?? []) {
			const id = clip?.cast[p.c]?.id ?? "";
			const drawn = this.potgActors.get(id);
			if (!drawn?.sprite.visible || drawn.fighter.hero !== HERO_IDS[p.k]) {
				this.potgFidelity.wrongHero++;
			}
		}
		for (const [key, value] of Object.entries(sample.world)) {
			const count = Array.isArray(value) ? value.length : value ? 1 : 0;
			const { world } = this.potgFidelity;
			if (count > 0) world[key] = Math.max(world[key] ?? 0, count);
		}
		this.potgTrace.push({
			phase: sample.shot.phase,
			clipMs: sample.shot.clipMs,
			rate: sample.shot.rate,
			x: sprite.position.x,
			y: sprite.position.y,
			// The middle of the shot: a zoom moves the edge without moving the camera.
			camX: this.stage.cameraX + this.view.width / (2 * this.stage.zoom),
			move: body.meleeAction,
			moveMs: body.meleeTimer,
			stance: body.stance,
			heroes: sample.fighters.map(
				(f) => `${f.member.id}:${this.replayActor(f.member).fighter.hero}`,
			),
		});
	}

	/**
	 * Summarise each camera movement as it runs, for `scripts/potg-probe.ts`.
	 *
	 * Ranges rather than a final sample, and that is the whole value of it: a whip
	 * pan *ends* back on its subject, so the last position of the movement says
	 * nothing about whether it swung. `travel` is the furthest the camera got from
	 * where the movement started, which is the only number that can tell a pan
	 * from a static shot.
	 */
	private trackReplayCamera(shot: PotgShot, dtMs: number) {
		const x = this.stage.cameraX;
		const y = this.stage.cameraY;
		const zoom = this.stage.zoom;
		const last = this.potgTrack[this.potgTrack.length - 1];
		if (!last || last.phase !== shot.phase) {
			this.potgTrack.push({
				phase: shot.phase,
				ms: dtMs,
				x0: x,
				y0: y,
				x,
				y,
				travel: 0,
				minZoom: zoom,
				maxZoom: zoom,
				minRate: shot.rate,
				maxRate: shot.rate,
				shakes: shot.shake > 0 ? 1 : 0,
			});
			return;
		}
		last.ms += dtMs;
		last.x = x;
		last.y = y;
		last.travel = Math.max(last.travel, Math.hypot(x - last.x0, y - last.y0));
		last.minZoom = Math.min(last.minZoom, zoom);
		last.maxZoom = Math.max(last.maxZoom, zoom);
		last.minRate = Math.min(last.minRate, shot.rate);
		last.maxRate = Math.max(last.maxRate, shot.rate);
		if (shot.shake > 0) last.shakes++;
	}

	/**
	 * The replay's camera: the director's focus, clamped to the arena at whatever
	 * zoom it asked for.
	 *
	 * The clamp is the only thing this adds, and it is not optional: the director
	 * frames a fighter, and a fighter standing at the left wall would otherwise be
	 * centred by scrolling the camera off the end of the world and drawing a
	 * screen half full of nothing. Wider zooms clamp harder, because the visible
	 * world is `view / zoom`.
	 */
	private applyReplayCamera(shot: PotgShot, dtMs: number) {
		// **Never wider than the world.** The director asks for an establishing shot
		// at 0.82, which on an arena exactly one viewport tall would draw a 656x492
		// world inside an 800x600 canvas and frame the ceremony with a border of
		// void. The floor is the zoom at which the arena still fills the view, so a
		// wide shot is as wide as the level allows and no wider — and on a level
		// that is ever bigger than a screen, the director gets what it asked for.
		const zoom = Math.max(
			shot.zoom,
			this.view.width / this.arena.right,
			this.view.height / this.arena.bottom,
		);
		const halfW = this.view.width / (2 * zoom);
		const halfH = this.view.height / (2 * zoom);
		// **The letterbox bars are allowed to hang off the world.** They are opaque
		// and they cover 8% of the frame each — which, on an arena exactly one
		// viewport tall, is the floor everybody is standing on and the sky above
		// them. Letting the camera pan that far past the top and bottom puts the
		// floor line exactly on the bottom bar's edge instead of behind it, and
		// nothing is revealed because the bar is what is drawn there.
		const margin = (this.view.height * POTG_BAR_FRACTION) / zoom;
		const maxX = Math.max(0, this.arena.right - halfW * 2);
		const maxY = Math.max(-margin, this.arena.bottom - halfH * 2 + margin);
		const centreX = shot.focusX + PLAYER_WIDTH / 2;
		const centreY = shot.focusY + PLAYER_HEIGHT / 2;
		this.stage.setCamera(
			clamp(centreX - halfW, 0, maxX),
			clamp(centreY - halfH, -margin, maxY),
			zoom,
		);
		if (shot.shake > 0) this.stage.startShake(POTG_SHAKE_MS, shot.shake);
		// Recorded here rather than where the shot was produced, because what the
		// probe has to be able to prove is where the camera actually *went* — the
		// clamp above is entirely capable of turning a 400px pan into no pan at all
		// at the edge of a one-screen arena.
		this.trackReplayCamera(shot, dtMs);
	}

	/** Hand the camera and the entities back to the live match. */
	private endPlayOfTheGame() {
		this.potgReplay = undefined;
		this.potgSample = null;
		this.potgAnnounce = null;
		this.potgFootage = null;
		this.clearArenaFx();
		for (const actor of this.potgActors.values()) {
			this.plates.forget(actor.fighter.id);
			this.shadows.forget(actor.fighter.id);
			this.fx.forget(actor.fighter.id);
			actor.sprite.destroy();
			this.world.remove(actor);
		}
		this.potgActors.clear();
		this.potgAims.clear();
		if (this.potgLiveItems) this.itemIdsSeen = this.potgLiveItems;
		this.potgLiveItems = null;
		for (const e of [this.local, ...this.remotes.values()]) {
			e.sprite.visible = true;
		}
		bindFxBodies(this.queries, this.fx);
		this.potgBulletPool?.releaseAll();
		this.stage.projectiles.visible = true;
		// Back to a one-to-one camera before the next frame's follow camera runs,
		// so a live match can never inherit a cinematic's zoom.
		this.stage.setCamera(this.stage.cameraX, this.stage.cameraY, 1);
		EventBus.emit("potg-end", null);
	}

	/** True while the ceremony owns the screen. */
	private get replaying(): boolean {
		return this.potgReplay !== undefined;
	}

	private record(dtMs: number) {
		if (!this.diagnostics.isActive) return;
		this.diagnostics.record({
			t: this.elapsed,
			dt: dtMs,
			physicsSteps: this.diagSteps,
			player: this.local.body,
			// Where the opponent is *drawn*, not where its simulation state sits.
			//
			// The two differ now, and the difference is the point. A remote fighter is
			// predicted from its last known input and corrected on every snapshot, so
			// its raw state legitimately jumps tens of pixels the moment the server
			// reports something no client could have predicted — a hit landing, a
			// respawn. The render smoother exists to turn that into a glide, and
			// measuring the state instead of the sprite reported a pop nobody could
			// see, on a metric that therefore could never reach zero.
			//
			// The correction itself is not hidden: `netSummary.rollback` reports every
			// one of them, with magnitudes. This metric answers the other question —
			// whether what a player *watched* was continuous.
			enemy: this.onlineMode
				? this.primaryRemoteDrawnAt()
				: this.offlineFoe
					? { x: this.offlineFoe.body.x, y: this.offlineFoe.body.y }
					: null,
			// The primary remote's id, so the melee tracker knows when its
			// "remote" subject has changed — comparing fighter A's swing to
			// fighter B's idle is how a switch reads as a broken state machine.
			enemyId: this.online?.primaryRemoteId ?? null,
			// The opponent's state **as the server sent it**, not as this client
			// predicted it.
			//
			// This feeds the melee frame-data tracker, which asks whether a state
			// machine kept the contracts in the MOVES table — and that is only
			// answerable about the authoritative state machine. A remote fighter is
			// predicted now, and prediction being wrong is what prediction *is*: fed
			// the predicted state, the tracker read a mispredicted uppercut as an
			// uncancellable move ending 500ms early, and reported correct netcode as a
			// frame data violation.
			enemyState: this.onlineMode
				? (this.online?.remoteAuthoritativeState ?? null)
				: (this.offlineFoe?.body ?? null),
			bullets: this.onlineMode
				? [...(this.online?.bullets ?? [])]
				: this.bullets.snapshot(),
			// The ultimate's cinematic freeze holds the projectile clock still —
			// see `PhysicsDiagnostics` on why a parked bullet is not a stall.
			frozen: this.online?.frozen ?? false,
			// Camera *scroll*, never the shake offset: shake is cosmetic and would
			// otherwise report every heavy sword impact as camera jitter.
			cameraX: this.stage.cameraX,
			cameraY: this.stage.cameraY,
		});
	}

	/**
	 * Where the primary remote fighter was drawn this frame.
	 *
	 * Read off the entity rather than by calling `renderRemote` again: the smoother
	 * decays on every call, so asking twice in one frame would advance it twice and
	 * report a position nothing was ever drawn at.
	 */
	private primaryRemoteDrawnAt(): { x: number; y: number } | null {
		const id = this.online?.primaryRemoteId;
		if (id === undefined) return null;
		const entity = this.remotes.get(id);
		if (!entity) return null;
		const at = entity.renderPos ?? entity.body;
		return { x: at.x, y: at.y };
	}

	/** Run the fixed-timestep accumulator, calling `step` once per 1/60s. */
	private runFixedSteps(dtSec: number, step: (dt: number) => void): number {
		this.accumulator += dtSec;
		let steps = 0;
		while (this.accumulator >= PHYSICS_DT && steps < MAX_PHYSICS_STEPS) {
			step(PHYSICS_DT);
			this.accumulator -= PHYSICS_DT;
			steps++;
		}
		return steps;
	}

	/**
	 * Build the perception an AI brain reads, from simulation state only.
	 *
	 * The online room is the full picture: the brain gets its own side, every
	 * living enemy and every teammate with positions, plus the charge meter and
	 * the open black holes — the facts the team and ultimate modules reason over.
	 * Offline there is exactly one opponent and none of the rest, which is honest
	 * for a mode with no server and no sides.
	 */
	private perceive(
		self: PlayerPosition,
		foe: PlayerPosition,
		foeHero: HeroId,
		selfHP: number,
		enemyHP: number,
	): AIInput {
		const dx = foe.x - self.x;
		const dy = foe.y - self.y;

		const allies: AllyInfo[] = [];
		const foes: FoeInfo[] = [];
		let selfTeam: TeamId | null = null;
		let selfUltCharge = 0;
		let selfItemCharges = 0;
		let enemyConcealed = false;
		const fields: { x: number; y: number; hostile: boolean }[] = [];
		const traps: { x: number; y: number }[] = [];
		let selfId = "local";
		const enemyGrounded = foe.grounded;

		const session = this.online;
		if (session?.connected) {
			const myId = session.manager.myId;
			selfId = myId;
			selfTeam = session.myTeam;
			selfUltCharge = session.localUlt;
			selfItemCharges = session.localItemCharges;
			for (const [id, fighter] of session.remotes) {
				const d = Math.hypot(
					fighter.state.x - self.x,
					fighter.state.y - self.y,
				);
				const team = session.teamOf(id);
				if (hostile(selfTeam, team)) {
					if (session.aliveOf(id)) {
						// Same concealment rule the renderer's fade uses, answered for
						// *this* bot's view: a fighter hidden in its own side's smoke
						// is invisible, and invisible enemies are not shoot at.
						const concealed = session.smokeClouds.some((c) =>
							smokeHidesFrom(
								c,
								id,
								team,
								session.manager.myId,
								selfTeam,
								fighter.state.x,
								fighter.state.y,
							),
						);
						foes.push({
							id,
							x: fighter.state.x,
							y: fighter.state.y,
							hp: session.hpOf(id),
							distance: d,
							concealed,
						});
					}
				} else {
					allies.push({
						id,
						x: fighter.state.x,
						y: fighter.state.y,
						hp: session.hpOf(id),
						alive: session.aliveOf(id),
						distance: d,
						hero: session.heroOf(id) ?? "lia",
					});
				}
			}
			// The row for the fighter the brain was handed as "the enemy" — the
			// same `state` object the session's `nearestFoe` returned, so identity
			// is exact even when two remotes are equidistant.
			enemyConcealed =
				foes.find((f) => session.remotes.get(f.id)?.state === foe)?.concealed ??
				false;
			const field = session.singularity;
			if (field) {
				fields.push({
					x: field.x,
					y: field.y,
					hostile: fieldAffects(field, myId, selfTeam),
				});
			}
			for (const trap of session.traps) {
				if (trap.ownerId === myId) continue;
				if (!hostile(trap.ownerTeam, selfTeam)) continue;
				traps.push({ x: trap.x, y: trap.y });
			}
		} else if (this.offlineFoe) {
			foes.push({
				id: OFFLINE_FOE_ID,
				x: foe.x,
				y: foe.y,
				hp: enemyHP,
				distance: Math.hypot(dx, dy),
				concealed: false,
			});
		}

		return {
			playerX: foe.x,
			playerY: foe.y,
			selfX: self.x,
			selfY: self.y,
			distanceToPlayer: Math.sqrt(dx * dx + dy * dy),
			playerFacingDirection: foe.facing,
			touchingDown: self.grounded,
			touchingLeft: self.wallTouch === "left",
			touchingRight: self.wallTouch === "right",
			hasLineOfSight:
				!enemyConcealed &&
				hasLineOfSight(self.x, self.y, foe.x, foe.y, 24, this.arena),
			selfHP,
			enemyHP,
			enemyAction: foe.meleeAction,
			enemyPhase: meleePhase(foe),
			enemyBlocking: foe.blocking,
			enemyStunned: foe.stunTimer > 0,
			enemyPlunging: foe.plunging,
			enemyStuck: foe.plungeStuckTimer > 0,
			selfAction: self.meleeAction,
			selfStunned: self.stunTimer > 0,
			selfPlunging: self.plunging,
			selfStuck: self.plungeStuckTimer > 0,
			selfMassiveReady: self.massiveReady,
			selfCharging: self.chargeTimer > 0 || self.massiveReady,
			selfId,
			selfHero: this.hero,
			enemyHero: foeHero,
			enemyConcealed,
			enemyGrounded,
			selfAirJumps: self.airJumps,
			selfUltCharge,
			selfUltCap: ultCap(kitFor(this.hero).ultimate),
			incomingFire: this.localIncomingFire(session),
			enemyVX: foe.vx,
			enemyVY: foe.vy,
			selfTeam,
			roundNumber: session?.matchStatus?.teams?.round ?? 1,
			allies,
			foes,
			fields,
			traps,
			// The map's supply, from the same snapshot the renderer draws.
			packs: (session?.ammoPacks ?? []).map((p) => ({ x: p.x, y: p.y })),
			selfItemCharges,
			// The magazine and the reserve, from the same body the HUD reads:
			// wire-updated online, mirrored onto the body offline. A brain that
			// does not know the gun is dry keeps pressing a trigger nothing
			// answers.
			selfAmmo: self.ammo,
			selfReserveRounds: self.reserveRounds,
			// The line, in a control match — the snapshot's view turned into the
			// module's, exactly as the server's bots get it.
			control: this.controlInfo(selfTeam, session),
			// Ibiriki: the snapshot's view of the axes on the floor and his
			// curse. Any resting axe is claimable, so no owner filter here.
			looseAxes: (session?.axes ?? [])
				.filter((a) => a.resting)
				.map((a) => ({ x: a.x, y: a.y })),
			selfRuptured:
				session?.rupture?.victims.includes(session.manager.myId) ?? false,
			ruptureActive: session?.rupture != null,
			selfThrowCharge: self.throwChargeTimer,
			selfBerserk: self.bloodlust >= 1,
		};
	}

	/**
	 * The five-point line as this client's brain sees it, or `null` elsewhere.
	 *
	 * Read from the snapshot's `TeamStatus.control` — the same server-owned
	 * state the HUD draws — so a client-side bot and a server-side bot walk to
	 * the same point. `capturable` is the adjacency rule applied to the flags
	 * the snapshot carries, never a re-derivation.
	 */
	private controlInfo(
		selfTeam: TeamId | null,
		session: OnlineSession | undefined,
	): ControlInfo | null {
		const status = session?.matchStatus?.teams?.control;
		if (!status || selfTeam === null) return null;
		const points = status.points.map((point, i) => {
			const pad = CONTROL_PADS[i];
			const mine = point.owner === selfTeam;
			return {
				index: i,
				x: pad ? pad.x + pad.w / 2 : 0,
				y: pad ? pad.y + pad.h / 2 : 0,
				owner: point.owner,
				attacker: point.attacker,
				progress: point.progress,
				contested: point.contested,
				capturable: !mine && (point.unlocked[selfTeam] ?? false),
				mine,
			};
		});
		return { points };
	}

	// =========================================================
	//  ONLINE
	// =========================================================

	/**
	 * Is a hostile round heading at the local fighter right now? Same corridor
	 * test the server's bots use, asked of the bullets this client can see —
	 * the server's authoritative stream online, the escape hatch's own bullets
	 * off.
	 */
	private localIncomingFire(session: OnlineSession | undefined): boolean {
		const body = this.local.body;
		const cx = body.x + PLAYER_WIDTH / 2;
		const cy = body.y + PLAYER_HEIGHT / 2;
		const CORRIDOR = 26;
		const REACH_AHEAD = 30;
		// Online: the server's authoritative rounds carry their owner id, so a
		// round is a threat only when it is not the local fighter's own. Offline:
		// the escape hatch's bullets are owned as "player"/"enemy".
		const myId = session?.manager.myId ?? "";
		const rounds = session?.connected
			? session.bulletVectors.map((b) => ({
					x: b.x,
					y: b.y,
					vx: b.vx,
					vy: b.vy,
					mine: b.ownerId === myId,
				}))
			: this.bullets.vectors().map((b) => ({
					x: b.x,
					y: b.y,
					vx: b.vx,
					vy: b.vy,
					mine: b.owner === "player",
				}));
		for (const b of rounds) {
			if (b.mine) continue;
			const dx = cx - b.x;
			const dy = cy - b.y;
			if (dx * b.vx + dy * b.vy < 0) continue;
			const speed = Math.hypot(b.vx, b.vy);
			if (speed < 1) continue;
			const cross = Math.abs(b.vx * dy - b.vy * dx) / speed;
			if (cross > CORRIDOR) continue;
			const along = (dx * b.vx + dy * b.vy) / speed;
			if (along < -REACH_AHEAD) continue;
			return true;
		}
		return false;
	}

	private updateOnline(dtSec: number) {
		const session = this.online;
		if (!session?.connected) return;

		// An ultimate is being cast: the room is frozen, so run **no fixed steps**.
		//
		// Not a rendering pause — a simulation one, and the only one in the game.
		// Skipping the step is what makes it safe: no step means no prediction, no
		// input sent and no remote advanced, which is exactly what the server is
		// doing for the same range of ticks. The accumulator is drained rather than
		// left to fill, or the frame the freeze lifts would fire five steps at once
		// and hand the server a burst of input it never asked for.
		//
		// **The brain is gated on this too.** The server's bots decide inside
		// `fixedTick`, which the cinematic skips entirely, so their holds and
		// releases only ever happen in gaps between freezes. A client brain that
		// kept deciding through the freeze measured the opposite: it held and
		// released an ultimate while no input could leave the client, and every
		// cast was silently swallowed — zero of zero in a room where the bots
		// chained cinematics. Deciding only in the gaps makes the client brain
		// pause its hold mid-freeze and release it the moment inputs flow again.
		if (session.frozen || session.waiting) {
			// A waiting room holds every fighter still: the server runs no ticks
			// and sends no inputs until the host starts the match. Like the
			// cinematic freeze this drains the accumulator, so the first live
			// frame does not fire a burst of steps that were never played.
			this.accumulator = 0;
			this.diagSteps = 0;
			this.local.body = session.predicted.state;
			this.local.fighter.team = session.myTeam;
			// Presentation still runs. `render` knows it is frozen and holds the
			// projectile clock still, so bullets hang in the air with everything
			// else instead of flying on through the cutscene.
			this.local.renderPos = session.render(dtSec);
			this.syncRemotes(session, dtSec);
			return;
		}

		if (this.aiMode && this.localBrain) {
			// The nearest living opponent's full authoritative state, not just a
			// position: the brain has to see what that fighter's sword is doing to
			// block, punish or uppercut a guard. `EnemyBrain` reasons about exactly
			// one enemy, so somebody has to choose which — and in a sixteen-fighter
			// arena "whoever is closest" is the only choice that reads as fighting
			// rather than as commuting.
			const foe = session.nearestFoe(this.local.body);
			if (foe) {
				const output = this.localBrain.decide(
					this.perceive(
						this.local.body,
						foe.state,
						foe.hero,
						this.local.fighter.hp,
						session.remoteHp,
					),
					this.elapsed,
					dtSec * MS_PER_SECOND,
				);
				this.localIntent = intentFromAI(output);
				this.aimAngle = output.aimAngle;
			}
		} else {
			this.aimAngle = this.assistedLocalAim(
				this.input.aimAngle(this.local.body.x, this.local.body.y),
			);
			this.localIntent = this.input.intent(this.aimAngle);
		}

		// The step clock runs a few percent fast or slow to keep the server's
		// input queue topped up and shallow — see `OnlineSession.clockRate`.
		this.diagSteps = this.runFixedSteps(dtSec * session.clockRate, (dt) => {
			// The one-shot dash is delivered here, at the fixed-step boundary,
			// rather than by the rendered frame. A frame can run zero fixed steps
			// — on a 120Hz+ display, roughly half of them — and a gesture consumed
			// into a frame that ran none was silently dropped: the player
			// double-taps and nothing happened, which read as a cooldown far
			// longer than the 250ms lockout. A local AI brain already carries its
			// dash inside `localIntent`, so it wins and the human gesture stays.
			const intent =
				this.localBrain !== undefined
					? this.localIntent
					: Input.withDash(this.localIntent, this.input.consumeDash());
			session.fixedStep(intent, this.aimAngle, dt);
		});

		// The predicted state object is replaced every tick, so the entity has to
		// be re-pointed at the current one rather than holding a stale copy. Same
		// for every remote: `tickPlayer` is pure, so rolling one forward hands back
		// a new object.
		this.local.body = session.predicted.state;
		this.local.renderPos = session.render(dtSec);
		this.local.fighter.team = session.myTeam;
		this.syncRemotes(session, dtSec);
	}

	/**
	 * Re-point every remote entity at its current predicted state.
	 *
	 * Its own method because the cinematic freeze needs it too: the simulation
	 * stands still, but the smoother, the sprites and the nameplates must keep
	 * being fed or fifteen fighters would blink out for the length of the
	 * cutscene.
	 */
	private syncRemotes(session: OnlineSession, dtSec: number) {
		for (const [id, entity] of this.remotes) {
			const fighter = session.remotes.get(id);
			if (!fighter) continue;
			entity.body = fighter.state;
			const at = session.renderRemote(id, dtSec);
			if (at) entity.renderPos = at;
			entity.fighter.hp = session.hpOf(id);
			// Cheap, and it means a name appears the moment the roster names it —
			// including when a bot gives up its seat and a human inherits the slot.
			entity.fighter.name = session.nameOf(id);
			// Straight off the snapshot, every frame. Sides do not change mid-match,
			// but a fighter is drawn before its first snapshot lands, and a colourless
			// frame is better than a wrong one that never corrects itself.
			entity.fighter.team = session.teamOf(id);
			// Same argument, one field over: the hero chooses the strip and the
			// poses, and it arrives on the snapshot like everything else. A hero
			// change swaps the sheet on the next snapshot.
			const hero = session.heroOf(id);
			if (hero !== entity.fighter.hero) {
				this.wearHero(entity, hero);
			}
		}
	}

	// =========================================================
	//  OFFLINE ESCAPE HATCH
	// =========================================================

	private updateOffline(dtSec: number) {
		const foe = this.offlineFoe;
		if (!foe) return;

		this.gatherOfflineIntents(dtSec, foe);

		this.diagSteps = this.runFixedSteps(dtSec, (dt) => {
			if (this.local.fighter.hp > 0) {
				// Same dash-at-the-step-boundary rule as online, so the offline
				// escape hatch behaves like the real game: see `updateOnline`.
				const intent =
					this.localBrain !== undefined
						? this.localIntent
						: Input.withDash(this.localIntent, this.input.consumeDash());
				this.local.body = tickPlayer(
					this.local.body,
					intent,
					dt,
					this.arena,
					null,
					kitFor(this.hero),
				);
			}
			if (foe.fighter.hp > 0) {
				foe.body = tickPlayer(
					foe.body,
					this.remoteIntent,
					dt,
					this.arena,
					null,
					kitFor(this.foeHero()),
				);
			}
			this.bullets.step(dt);
		});

		this.handleOfflineAttacks(foe);
		this.tickReset(dtSec);
	}

	private gatherOfflineIntents(dtSec: number, foe: FighterEntity) {
		const dtMs = dtSec * MS_PER_SECOND;

		if (this.localBrain) {
			const output = this.localBrain.decide(
				this.perceive(
					this.local.body,
					foe.body,
					this.foeHero(),
					this.local.fighter.hp,
					foe.fighter.hp,
				),
				this.elapsed,
				dtMs,
			);
			this.localIntent = intentFromAI(output);
			this.aimAngle = output.aimAngle;
		} else {
			this.aimAngle = this.assistedLocalAim(
				this.input.aimAngle(this.local.body.x, this.local.body.y),
			);
			this.localIntent = this.input.intent(this.aimAngle);
		}

		if (this.remoteBrain) {
			const output = this.remoteBrain.decide(
				this.perceive(
					foe.body,
					this.local.body,
					this.hero,
					foe.fighter.hp,
					this.local.fighter.hp,
				),
				this.elapsed,
				dtMs,
			);
			this.remoteIntent = intentFromAI(output);
			this.remoteBrainAim = output.aimAngle;
		}
	}

	/**
	 * The offline foe's hero: the mirror of the local fighter's, so the escape
	 * hatch always pairs two different kits without needing a server. Jeffs'
	 * mirror is the dagger — a blade against the dagger, a shotgun against
	 * the stream.
	 */
	private foeHero(): HeroId {
		const mirror: Record<HeroId, HeroId> = {
			lia: "anands",
			anands: "lia",
			jeffs: "anands",
			ibiriki: "lia",
		};
		return mirror[this.hero];
	}

	private handleOfflineAttacks(foe: FighterEntity) {
		const now = this.elapsed;
		const localKit = kitFor(this.hero);
		const foeKit = kitFor(this.foeHero());

		// A fighter holds a melee weapon or a ranged one, never both. The rate
		// and the round are the hero's weapon's, exactly as the server decides
		// them — a shotgun fans its pellets here the same way the server fans
		// them, so the escape hatch never becomes a second set of combat rules.
		// The magazine is the same contract: a shot spends one round, and the
		// auto-reload below refills it.
		if (
			this.local.body.stance === "gun" &&
			this.localIntent.attack &&
			this.localAmmo > 0 &&
			canFire(this.localAttackAt, now, localKit.ranged.cooldownMs)
		) {
			this.localAttackAt = now;
			this.localAmmo--;
			const c = bodyCentre(this.local.body.x, this.local.body.y);
			this.bullets.fireFan(c.x, c.y, this.aimAngle, "player", localKit.ranged);
			EventBus.emit("bullet-fired");
		}

		if (
			foe.fighter.hp > 0 &&
			foe.body.stance === "gun" &&
			this.remoteIntent.attack &&
			this.remoteAmmo > 0 &&
			canFire(this.remoteAttackAt, now, foeKit.ranged.cooldownMs)
		) {
			this.remoteAttackAt = now;
			this.remoteAmmo--;
			const c = bodyCentre(foe.body.x, foe.body.y);
			this.bullets.fireFan(
				c.x,
				c.y,
				this.remoteBrainAim,
				"enemy",
				foeKit.ranged,
			);
			EventBus.emit("bullet-fired");
		}

		// The offline reload, mirrored from the server's: the same shared
		// `tickReload` against the same intents, so the escape hatch's guns
		// obey the same magazine as the online ones. The same gates the server
		// applies before calling it apply here too — a dead, frozen or stunned
		// fighter reloads nothing — so the offline magazine never becomes a
		// second set of reload rules.
		this.tickOfflineReload(
			this.localAmmo,
			(ammo) => (this.localAmmo = ammo),
			this.localReserve,
			(reserve) => (this.localReserve = reserve),
			this.localReload,
			(t) => (this.localReload = t),
			this.localIntent.attack,
			localKit,
			now,
			this.local.fighter.hp,
			this.local.body,
		);
		this.tickOfflineReload(
			this.remoteAmmo,
			(ammo) => (this.remoteAmmo = ammo),
			this.remoteReserve,
			(reserve) => (this.remoteReserve = reserve),
			this.remoteReload,
			(t) => (this.remoteReload = t),
			this.remoteIntent.attack,
			foeKit,
			now,
			foe.fighter.hp,
			foe.body,
		);

		this.resolveOfflineMelee(foe);
		this.bullets.resolve(this.bulletTargets(foe));

		// Mirror the escape hatch's magazines onto the bodies, so the
		// animation system's firing detection (an ammo drop) works offline
		// exactly as it does online. The sim never touches `ammo` — the wire
		// and the offline counters are its only writers.
		this.local.body.ammo = this.localAmmo;
		this.local.body.reserveRounds = this.localReserve;
		this.local.body.reloadTimer = this.localReload;
		foe.body.ammo = this.remoteAmmo;
		foe.body.reserveRounds = this.remoteReserve;
		foe.body.reloadTimer = this.remoteReload;
	}

	private localAttackAt = 0;
	private remoteAttackAt = 0;
	private remoteBrainAim = 0;

	/**
	 * Where a fighter aims, for drawing the rifle in their hands: the local
	 * fighter's live aim, a remote's as the last snapshot reported it, and the
	 * offline foe's from its brain. Presentation only.
	 */
	private aimOf(id: string, local: boolean): number | undefined {
		const recorded = this.potgAims.get(id);
		if (recorded !== undefined) return recorded;
		if (local) return this.aimAngle;
		return this.online ? this.online.aimOf(id) : this.remoteBrainAim;
	}

	/**
	 * The nearest living hostile's body, for the deck's aim assist.
	 *
	 * `OnlineSession.nearestFoe` already filters teammates and the dead — it is
	 * the same answer the client AI is given — so a TDM assist can never turn
	 * toward a teammate. The offline escape hatch has exactly one rival.
	 */
	private nearestHostileBody(): { x: number; y: number } | null {
		const session = this.online;
		if (session) return session.nearestFoe(this.local.body)?.state ?? null;
		const foe = this.offlineFoe;
		if (!foe || foe.fighter.hp <= 0) return null;
		return foe.body;
	}

	/**
	 * The local aim, after the deck's gated assist.
	 *
	 * Mouse and gamepad clients never see this: it is gated on a coarse-pointer
	 * device, controller mode, no connected pad, the deck being visible and the
	 * setting being on, and it does nothing for the gun or a live fine-aim drag.
	 * It changes only the angle handed to `tickPlayer` — `face` is an ordinary
	 * input field, so reconciliation replays it exactly like a mouse's angle.
	 */
	private assistedLocalAim(raw: number): number {
		// Mouse aim is a cursor; a gamepad has a right stick. The assist exists
		// for a *thumb on glass*, so a forced-on deck on a desktop, a paired pad,
		// or a mouse scheme must not quietly gain it.
		if (inputSettings.scheme !== "controller" || !inputSettings.touchPrimary) {
			return raw;
		}
		if (this.input.padConnected) return raw;
		if (!inputSettings.deckVisible()) return raw;
		if (inputSettings.assist === "off") return raw;
		const foe = this.nearestHostileBody();
		if (!foe) return raw;
		const me = bodyCentre(this.local.body.x, this.local.body.y);
		const them = bodyCentre(foe.x, foe.y);
		return assistedAim({
			rawAngle: raw,
			shooter: me,
			target: them,
			swordStance: this.local.body.stance === "sword",
			// The guard that is actually up, not merely the button a thumb holds:
			// a stunned, charging or dagger fighter has no guard to turn.
			blocking: this.local.body.blocking,
			attacking: this.input.actionDown("attack"),
			vx: this.local.body.vx,
			fineAiming: this.input.aimReport().overriding,
		});
	}
	/** The escape hatch's own magazines, mirrored from the server's model. */
	private localAmmo = 0;
	private remoteAmmo = 0;
	/** And the reserve behind them — the rest of the life's magazines. */
	private localReserve = 0;
	private remoteReserve = 0;
	private localReload = 0;
	private remoteReload = 0;

	/**
	 * Drive the offline reload for one fighter: a small mutable wrapper around
	 * the shared `tickReload`, since the offline path has no `PlayerPosition`
	 * to mutate in place.
	 *
	 * Gates exactly like the server's own wrapper: a dead, frozen or stunned
	 * fighter reloads nothing and drops any reload in progress.
	 */
	private tickOfflineReload(
		ammo: number,
		setAmmo: (n: number) => void,
		reserve: number,
		setReserve: (n: number) => void,
		reload: number,
		setReload: (t: number) => void,
		attack: boolean,
		kit: HeroKit,
		now: number,
		hp: number,
		body: PlayerPosition,
	) {
		if (hp <= 0 || isFrozen(body) || isStunned(body) || isKnockedDown(body)) {
			setReload(0);
			return;
		}
		const state = {
			ammo,
			reserveRounds: reserve,
			reloadTimer: reload,
			stance: body.stance,
		};
		const dt = Math.min(
			MAX_RELOAD_STEP_SECONDS,
			(now - this.offlineReloadLastAt) / MILLIS_PER_SECOND,
		);
		this.offlineReloadLastAt = now;
		tickReload(state, { attack }, kit, dt);
		setAmmo(state.ammo);
		setReserve(state.reserveRounds);
		setReload(state.reloadTimer);
	}

	private offlineReloadLastAt = 0;

	/**
	 * Judge sword hits without a server. `?offline=true` only.
	 *
	 * Mirrors `GameRoom.resolveMeleeHits` because both call the same simulation
	 * code — the escape hatch must not become a second, divergent set of combat
	 * rules, since it is the one path nobody dogfoods. The dagger's thrust is
	 * swept here the way the server sweeps it, so an offline dagger duel is
	 * the same fight it would be online.
	 */
	private resolveOfflineMelee(foe: FighterEntity) {
		const sides: [FighterEntity, FighterEntity][] = [
			[this.local, foe],
			[foe, this.local],
		];

		for (const [attacker, defender] of sides) {
			if (attacker.fighter.hp <= 0 || defender.fighter.hp <= 0) continue;

			// The thrust's sweep: multi-target, like the server's. The offline
			// room is a duel, so one sweep box against the one defender. Same
			// gate as the server: a dive is immune to melee, thrust included.
			const box = sweptThrustBox(attacker.body);
			if (
				box &&
				!defender.body.plunging &&
				rectsOverlap(box, bodyRect(defender.body.x, defender.body.y))
			) {
				const behind = isBehind(attacker.body, defender.body);
				const damage = applyHitToDefender(defender.body, {
					move: "thrust",
					outcome: behind ? "backstab" : "hit",
					damage: backstabDamage("thrust", behind),
					x: box.x + box.w / 2,
					y: box.y + box.h / 2,
					dir: attacker.body.facing >= 0 ? 1 : -1,
				});
				this.fx.impact(
					{
						move: "thrust",
						outcome: behind ? "backstab" : "hit",
						x: box.x + box.w / 2,
						y: box.y + box.h / 2,
						dir: attacker.body.facing >= 0 ? 1 : -1,
					},
					defender.fighter.id,
				);
				if (damage > 0)
					this.applyOfflineDamage(defender, damage, attacker, "thrust");
				continue;
			}

			const result = resolveMelee(attacker.body, defender.body);
			if (!result) continue;

			const damage = applyMeleeResult(attacker.body, defender.body, result);
			this.fx.impact(result as ImpactEvent, defender.fighter.id);
			if (damage > 0)
				this.applyOfflineDamage(defender, damage, attacker, result.move);
		}
	}

	private bulletTargets(foe: FighterEntity): BulletTarget[] {
		const localRanged = kitFor(this.hero).ranged;
		const foeRanged = kitFor(this.foeHero()).ranged;
		return [
			{
				owner: "enemy",
				x: foe.body.x,
				y: foe.body.y,
				alive: foe.fighter.hp > 0,
				state: foe.body,
				// The round that landed rides the callback so the falloff the
				// server reads at range is read here too — a shotgun pellet
				// that flew 150px hurts the same online and off.
				onHit: (b) =>
					this.applyOfflineDamage(
						foe,
						pelletDamageAt(localRanged, bulletDistanceFromMuzzle(b)),
						this.local,
						"bullet",
					),
			},
			{
				owner: "player",
				x: this.local.body.x,
				y: this.local.body.y,
				alive: this.local.fighter.hp > 0,
				state: this.local.body,
				onHit: (b) =>
					this.applyOfflineDamage(
						this.local,
						pelletDamageAt(foeRanged, bulletDistanceFromMuzzle(b)),
						foe,
						"bullet",
					),
			},
		];
	}

	private applyOfflineDamage(
		victim: FighterEntity,
		damage: number,
		attacker: FighterEntity,
		cause: KillCause,
	) {
		victim.fighter.hp = Math.max(0, victim.fighter.hp - damage);
		const who = victim.fighter.local ? "Player" : "Enemy";
		console.log(`[FIGHT] ${who} hit by ${cause}! HP: ${victim.fighter.hp}`);

		if (victim.fighter.local) {
			this.emitHud(true);
		}

		if (victim.fighter.hp <= 0 && this.resetAt < 0) {
			console.log(`[FIGHT] ${who} defeated!`);
			// The escape hatch is a duel, so it can name the killer straight off
			// the fighter entities — the same shape the online feed emits, so the
			// HUD treats both modes the same way.
			EventBus.emit(HUD_EVENTS.kill, {
				killerId: attacker.fighter.id,
				killer: attacker.fighter.name,
				victimId: victim.fighter.id,
				victim: victim.fighter.name,
				cause,
				hero: attacker.fighter.local ? this.hero : this.foeHero(),
				killerTeam: null,
				victimTeam: null,
				mine: victim.fighter.local || attacker.fighter.local,
			});
			this.resetAt = RESET_DELAY_MS;
		}
	}

	private tickReset(dtSec: number) {
		if (this.resetAt < 0) return;
		this.resetAt -= dtSec * MS_PER_SECOND;
		if (this.resetAt > 0) return;
		this.resetFight();
		console.log("=== FIGHT RESET ===");
	}

	// =========================================================
	//  LIFECYCLE
	// =========================================================

	private resetFight() {
		this.diagnostics.markRoundReset();
		this.resetAt = -1;

		this.local.body = createPlayerState(START_PLAYER_X, START_PLAYER_Y, 1);
		this.local.fighter.hp = this.local.fighter.maxHp;
		this.localIntent = { ...NO_INTENT };
		this.remoteIntent = { ...NO_INTENT };
		// A new life is a new magazine and a fresh reserve, online or off.
		this.localAmmo = kitFor(this.hero).ranged.magazine;
		this.localReserve = reserveRoundsFor(kitFor(this.hero).ranged);
		this.localReload = 0;
		this.remoteAmmo = kitFor(this.foeHero()).ranged.magazine;
		this.remoteReserve = reserveRoundsFor(kitFor(this.foeHero()).ranged);
		this.remoteReload = 0;

		if (this.offlineFoe) {
			this.offlineFoe.body = createPlayerState(
				START_ENEMY_X,
				START_ENEMY_Y,
				-1,
			);
			this.offlineFoe.fighter.hp = this.offlineFoe.fighter.maxHp;
		}

		if (this.localBrain)
			this.localBrain = new EnemyBrain(fightConfig(), this.arena);
		if (this.remoteBrain)
			this.remoteBrain = new EnemyBrain(fightConfig(), this.arena);

		this.bullets.clear();
		this.fx.reset();
		this.blackHole.reset();
		this.blossomFx.reset();
		this.ibirikiFx.reset();
		this.denyFx.reset();
		this.rootedFx.reset();
		this.trapClampFx.reset();
		this.items.reset();
		this.aimLine.reset();
		this.ultAim.reset();
		this.stage.reset();
		this.emitHud(true);
	}

	private toggleAiVsAi() {
		if (this.localBrain) {
			this.localBrain = undefined;
			this.remoteBrain = undefined;
			console.log("=== AI VS AI MODE DISABLED ===");
			return;
		}
		this.localBrain = new EnemyBrain(fightConfig(), this.arena);
		if (!this.onlineMode)
			this.remoteBrain = new EnemyBrain(fightConfig(), this.arena);
		if (!this.onlineMode) this.resetFight();
		console.log("=== AI VS AI MODE ENABLED ===");
		console.log("Press 'P' to exit, or call window.__gameState()");
	}

	destroy() {
		this.nameUnsubscribe?.();
		this.potgSkipUnsubscribe?.();
		this.skyboxUnsubscribe?.();
		this.tilemapUnsubscribe?.();
		window.clearTimeout(this.shareHintTimer);
		this.input.destroy();
		this.skybox?.destroy();
		this.stage.destroy();
		if (window.__skyboxDebug === this.skyboxHook) delete window.__skyboxDebug;
		if (window.__tilemapDebug === this.tilemapHook)
			delete window.__tilemapDebug;
		this.blackHole.destroy();
		this.aimLine.destroy();
		this.ultAim.destroy();
		this.denyFx.destroy();
		this.rootedFx.destroy();
		this.trapClampFx.reset();
		this.items.destroy();
		this.tutorial?.destroy();
		this.training?.destroy();
		this.online?.disconnect();
		// Leaving a match returns the title screen's music to the page even
		// though the page itself never changes — the menu reappears after.
		sound.setMusic("title");
	}
}
