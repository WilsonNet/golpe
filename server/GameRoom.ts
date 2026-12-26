import type { ServerChannel } from "@geckos.io/server";
import {
	type AIConfig,
	randomBotConfig,
} from "../src/game/characters/AIConfig.js";
import { EnemyBrain } from "../src/game/characters/EnemyBrain.js";
import type {
	AIInput,
	AIOutput,
	AllyInfo,
	ControlInfo,
	FoeInfo,
} from "../src/game/characters/types.js";
import { parseNextMatchRequest } from "../src/game/online/nextMatch.js";
import {
	addPingSample,
	medianPing,
	PING_INTERVAL_MS,
	rttFrom,
} from "../src/game/online/ping.js";
import {
	type AmmoPickupMsg,
	type AxeHitMsg,
	type BlockedBulletMsg,
	type DenyEventMsg,
	type ExplosionMsg,
	type GameSnapshot,
	type KillCause,
	type KillEventMsg,
	MAX_PLAYERS,
	type MatchMessage,
	type MatchStatus,
	type MeleeEventMsg,
	type PingsMsg,
	type PlayerInput,
	RELIABLE,
	type RoomConfigMsg,
	type RoomConfigPatch,
	type RootedMsg,
	type RosterMsg,
	type SnapshotCinematic,
	type SnapshotPlayer,
	type TeamStatus,
} from "../src/game/online/types.js";
import {
	packAxe,
	packIntent,
	packState,
	unpackInputs,
} from "../src/game/online/wire.js";
import {
	POTG_ABSORB_BURST,
	POTG_DAMAGE_BURST,
} from "../src/game/potg/scoring.js";
import type { PotgClip } from "../src/game/potg/types.js";
import {
	ammoPackReach,
	ammoPackUseful,
	takeAmmoPack,
} from "../src/game/simulation/AmmoPacks.js";
import {
	buildWorld,
	MAX_SCREENS,
	pickSpawn,
	pickTeamSpawn,
	type SpawnPoint,
	type World,
} from "../src/game/simulation/Arena.js";
import {
	type AxeState,
	axePickable,
	axeTouches,
	dropAxe,
	launchAxe,
	sweepAxesOf,
	tickAxe,
} from "../src/game/simulation/Axes.js";
import {
	buildControlWorld,
	CONTROL_AMMO_PACKS,
	CONTROL_PADS,
	pickControlSpawn,
} from "../src/game/simulation/ControlMap.js";
import {
	type CaptureEvent,
	type ControlPointStates,
	capturableBy,
	controlClockOutcome,
	controlRespawnDelayMs,
	controlRoundWinner,
	controlSpawnScreen,
	controlStatus,
	controlTiebreak,
	initialControlPoints,
	onPad,
	overtimeBonusElapsed,
	stepControlPoints,
} from "../src/game/simulation/ControlPoints.js";
import {
	MATCH_OVER_LINGER_MS,
	type MatchEndReason,
	type MatchPhase,
	matchEndReason,
	matchWinner,
	mvpOf,
	RESPAWN_DELAY_MS,
	SCORE_LIMIT,
	type ScoreEntry,
	TIME_LIMIT_MS,
} from "../src/game/simulation/Deathmatch.js";
import { HEROES } from "../src/game/simulation/Heroes.js";
import { smokeHidesFrom } from "../src/game/simulation/Items.js";
import { applyGuardCrush, isBerserk } from "../src/game/simulation/Melee.js";
import {
	BERSERK_DAMAGE_TAKEN,
	type BloodlustPrey,
	bloodlustFor,
} from "../src/game/simulation/Passive.js";
import {
	aliveCounts,
	balanceTeam,
	balanceTeamFor,
	hostile,
	type MatchMode,
	planAutoBalance,
	ROUND_FREEZE_MS,
	ROUND_RESET_DELAY_MS,
	roundResult,
	TDM_MIN_SCREENS,
	TDM_SCORE_LIMIT,
	type TeamBalanceMember,
	type TeamId,
	teamAhead,
	teamCounts,
	teamMatchWinner,
	teamName,
} from "../src/game/simulation/Teams.js";
import {
	mapKey,
	mapScreens,
	sanitizeTilemap,
	type TilemapSpec,
	worldFromTilemap,
} from "../src/game/simulation/Tilemap.js";
import {
	RUPTURE_CAST_DAMAGE,
	RUPTURE_DURATION_MS,
	RUPTURE_STOMP_MS,
	RUPTURE_TICK_MS,
	type Rupture,
	ruptureBleed,
} from "../src/game/simulation/Ultimate.js";
import type {
	TrainingConfig,
	TrainingConfigMsg,
	TrainingConfigPatch,
	TrainingFighterStats,
	TrainingStateMsg,
} from "../src/game/training/types.js";
import {
	CP_AMMO_PACK_RESPAWN_MS,
	CP_CAPTURE_MS,
	CP_SCORE_LIMIT,
	CP_SCREENS,
	CP_TIME_LIMIT_MS,
	CP_ULT_CHARGE_MULTIPLIER,
} from "../src/tweakables/control.js";
import { BERSERK_HOLD_RANGE_PX } from "../src/tweakables/passive.js";
import {
	AXE_CRUSH_DAMAGE_FRACTION,
	AXE_FULL_HIT_STUN_MS,
	AXE_FULL_KNOCKBACK_VX,
	AXE_HIT_STUN_MS,
	AXE_KNOCKBACK_VX,
	DEGREES_PER_PI_RADIANS,
	pelletDamageAt,
} from "../src/tweakables/ranged.js";
import { botName, sanitiseName, uniqueName } from "./BotNames.js";
import { InputLink } from "./InputLink.js";
import { mapLibrary } from "./MapLibrary.js";
import {
	currentMatch,
	NextMatch,
	type PlayableMatch,
	playableMatches,
} from "./NextMatch.js";
import { PotgRecorder } from "./PlayOfTheGame.js";
import {
	addCharge,
	applyHitToDefender,
	applyKnockdown,
	applyMeleeResult,
	BLOSSOM_DURATION_MS,
	BLOSSOM_TICK_DAMAGE,
	BLOSSOM_TICK_MS,
	type Blossom,
	BULLET_DAMAGE,
	type BulletState,
	backstabDamage,
	blocksBullet,
	blocksUltimate,
	blossomSweeps,
	bodyRect,
	bombBlastFor,
	bombFallHeight,
	bulletDistanceFromMuzzle,
	bulletHitsPlatform,
	bulletHitsPlayer,
	canFire,
	clampSmokePoint,
	createPlayerState,
	DEFAULT_HERO,
	DRAGON_DAMAGE,
	DRAGON_KNOCKBACK_PX_S,
	DRAGON_RIDE_MS,
	DRAGON_SPEED,
	DRAGON_STUN_MS,
	dragonSweptRect,
	dragonVelocity,
	fieldAffects,
	fieldFor,
	type GrenadeState,
	grenadeEnd,
	grenadeTouches,
	HE_GRENADE_RADIUS,
	HERO_IDS,
	type HeGrenadeState,
	type HeroId,
	hasLineOfSight,
	heBlastDamage,
	heGrenadeEnd,
	heGrenadeTouches,
	isBehind,
	isBulletOutOfBounds,
	isFrozen,
	isHeroId,
	isKnockedDown,
	isStunned,
	KNOCKDOWN_SLAM_VY,
	kitFor,
	launchGrenade,
	launchHeGrenade,
	launchSmokeGrenade,
	launchTrapCanister,
	MASSIVE_BLAST_DAMAGE,
	MASSIVE_BLAST_KNOCKBACK_PX_S,
	MASSIVE_BLAST_RADIUS_PX,
	MASSIVE_BLAST_STUN_MS,
	MELEE_IFRAME_MS,
	MOVES,
	MS_PER_SECOND,
	massiveSlamPoint,
	meleePhase,
	PLAYER_HEIGHT,
	PLAYER_WIDTH,
	PLUNGE_CARRY_MS,
	type PlayerIntent,
	type PlayerPosition,
	plungeCatchRect,
	rectsOverlap,
	reserveRoundsFor,
	resolveMelee,
	SINGULARITY_DAMAGE_INTERVAL_MS,
	SINGULARITY_DURATION_MS,
	SINGULARITY_TICK_DAMAGE,
	type Singularity,
	SMOKE_DURATION_MS,
	type SmokeCloud,
	type SmokeGrenadeState,
	singularityGrip,
	smokeGrenadeEnd,
	sweptThrustBox,
	TRAP_ARM_MS,
	TRAP_COLLIDE_R,
	TRAP_DAMAGE,
	type Trap,
	type TrapCanisterState,
	tickBullet,
	tickGrenade,
	tickHeGrenade,
	tickPlayer,
	tickReload,
	tickSmokeGrenade,
	tickTrapArming,
	tickTrapCanister,
	trapCatches,
	trapFor,
	ULT_CHARGE_MELEE_MULTIPLIER,
	ULT_CHARGE_PER_BLOCKED_BULLET,
	ULT_CHARGE_PER_DAMAGE,
	ULT_CHARGE_PER_KILL,
	ULT_CINEMATIC_MS,
	ULT_MAX_CAP,
	ULT_PASSIVE_PER_SEC,
	ultCap,
	ultChargeMultiplier,
	ultReady,
} from "./physics.js";
import { hashPassword, verifyPassword } from "./RoomPassword.js";
import { TrainingDummy } from "./TrainingDummy.js";

/** Per-fighter counters. Only the server sees a bullet connect, or a hit land through invincibility. */
function newStats(): Omit<TrainingFighterStats, "hp"> {
	return {
		bulletsFired: 0,
		shotsFired: 0,
		bulletHits: 0,
		damageDealt: 0,
		damageTaken: 0,
		damageBlocked: 0,
	};
}

/**
 * The snapshot's aim is rounded to 1/100 rad (~0.6 deg): finer than any band
 * the rifle art is drawn at, and every digit dropped is a digit nobody pays
 * for twenty times a second.
 */
const AIM_WIRE_STEPS = 100;

/** The bomb's small horizontal shove off the crater, alongside the knockup. */
const BOMB_KNOCKBACK_VX = 120;

/**
 * One massive blast, awaiting its tick's end.
 *
 * `knockupVy` is zero for the ground slam and negative (up) for a bomb: the
 * blast's whole shape — radius, stun, knockup, damage — is decided here so the
 * resolver applies one stat card per event, not a rule per victim.
 */
interface PendingBlast {
	bomberId: string;
	x: number;
	y: number;
	radiusPx: number;
	damage: number;
	stunMs: number;
	knockupVy: number;
}

interface ConnectedPlayer {
	id: string;
	/** What the scoreboard calls this fighter. Never empty. */
	name: string;
	/** null for a server-hosted bot or a training dummy, which have no channel. */
	channel: ServerChannel | null;
	/** Ready to start, in a room gathering in its waiting room. */
	ready: boolean;
	/** Set only for bots: the fighter logic driving this player. */
	brain: EnemyBrain | null;
	/**
	 * Set only in a training room: the scripted input source driving this player.
	 *
	 * Exactly one of `channel`, `brain` and `dummy` decides where a tick's input
	 * comes from. They are alternatives, not layers — the training room is not a
	 * second pipeline, it is a third input source into the one that exists.
	 */
	dummy: TrainingDummy | null;
	/**
	 * Which side this fighter is on, or `null` in a free-for-all.
	 *
	 * Assigned once when the slot is seated and never reassigned mid-match:
	 * balancing a live match by moving somebody across would hand the round they
	 * are in to the other side. A leaver is replaced by the next joiner going to
	 * whichever team is now smaller, which is where the balance actually comes
	 * from.
	 */
	team: TeamId | null;
	/**
	 * Which hero this fighter plays. Chosen by the client (URL or the Esc menu's
	 * hero select) and fixed until they change it — a hero change resets the
	 * ultimate meter, because ultimates are unique per hero and a free dragon
	 * thrust would be a cheese.
	 */
	hero: HeroId;
	/**
	 * A hero the Esc menu picked mid-life. Takes effect on the next new life —
	 * the next respawn (deathmatch) or the next round (team deathmatch) — never
	 * mid-fight. `null` while nothing is pending.
	 */
	pendingHero: HeroId | null;
	/** Full simulation state — never rebuilt per tick, or wall state is lost. */
	state: PlayerPosition;
	hp: number;
	/** Deathmatch score. */
	kills: number;
	deaths: number;
	/**
	 * Ultimate denies: a kill while the victim held the cast, a guard that
	 * caught the grenade, a thrust or dragon that cut a blossom short, or a
	 * hole that swallowed a dragon ride. All spent the caster's whole meter;
	 * all credit the fighter who stopped it. The scoreboard's DENIES column.
	 */
	denies: number;
	/**
	 * Down and waiting to respawn.
	 *
	 * A dead fighter is still simulated — it is held still by an ordinary stun, so
	 * both sides discard its intent through the same code path — but it cannot be
	 * hit and cannot score.
	 */
	alive: boolean;
	/** ms until this fighter returns to the arena. Only meaningful while dead. */
	respawnTimer: number;
	/** Who last damaged this fighter, for kill credit. */
	lastHurtBy: string | null;
	/**
	 * What last damaged them, alongside the credit: the kill feed's means. Set
	 * every time `damage()` lands, at the one point every weapon passes through,
	 * so a feed entry can never disagree with the frag it narrates.
	 */
	lastHurtCause: KillCause;
	/**
	 * Whether the last damage came from an ultimate.
	 *
	 * The hole pays no charge, and a kill it scores pays no kill bonus either —
	 * the ultimate is the one weapon that cannot feed the ultimate meter. This
	 * flag is how the kill credit knows.
	 */
	lastHurtByUlt: boolean;
	lastAttackTime: number;
	/**
	 * A thrown weapon's release that the cooldown has not let go yet: the
	 * charge it was released at, or null. Thrown the first tick the cooldown
	 * allows, so a quick release is never simply eaten.
	 */
	pendingThrowCharge: number | null;
	/** Inputs received but not yet simulated, in arrival order. */
	queue: PlayerInput[];
	/** Most recent input consumed; repeated when the queue runs dry. */
	lastInput: PlayerInput;
	/**
	 * The aim of the last input simulated for this fighter, human or bot —
	 * sent in the snapshot so every client draws the rifle where the shots
	 * go. Presentation only; nothing simulates with it.
	 */
	aim: number;
	lastSeq: number;
	/** Consecutive ticks with no input available. */
	starvedTicks: number;
	/** What this client's input stream looked like on arrival. See `InputLink`. */
	link: InputLink;
	/**
	 * Recent round trips measured on this fighter's own data channel, ms.
	 *
	 * Bots and the dummy never fill it — they have no channel to echo a probe —
	 * so the scoreboard draws a dash for them. The median of this window is
	 * reported once a second; see `online/ping.ts`.
	 */
	pingSamples: number[];
	/** Fewest inputs left queued at any tick since the last broadcast (`q`). */
	cushion: number;
	/**
	 * The input actually simulated this tick, or null when the player was frozen.
	 *
	 * The dummy's `mirror` and `record` behaviours read this rather than
	 * `lastInput`: recording a frozen tick would record a frame the player never
	 * sent, and a playback of invented frames is not a playback of what they did.
	 */
	tickInput: PlayerInput | null;
	/** What to simulate this tick — including a repeat of `lastInput` when starved. */
	pendingInput: PlayerInput | null;
	/**
	 * The intent this fighter was actually advanced with this tick, for the
	 * snapshot.
	 *
	 * This is what lets every other client roll this fighter forward to the
	 * present instead of drawing it in the past. `null` means it was frozen, which
	 * clients must reproduce rather than paper over.
	 */
	simulatedIntent: PlayerIntent | null;
	/**
	 * Ultimate charge, 0..100. Server-owned; see specs/ultimate.md.
	 *
	 * **Survives death** — carrying an ult through a respawn is what makes it a
	 * plan rather than a lottery ticket. Only a match restart zeroes it, along
	 * with everything else about the match.
	 */
	ult: number;
	/**
	 * Item charges left this life, server-owned like the ultimate's charge.
	 *
	 * Reset to the kit's maximum on respawn and on a round reset — dying is the
	 * price of the second grenade, and a new round starts everybody's items
	 * fresh. Unlike `ult` it never survives anything, because an item is a
	 * *finite* resource by design: the charges are the whole of the item.
	 */
	itemCharges: number;
	/**
	 * Press-edge latch for the item button.
	 *
	 * The item is used on the press, not the release (there is no aim phase to
	 * hold through — the aim angle of the press is the throw), so the held
	 * button travels on the wire like every other and this is the edge that
	 * turns a press into exactly one use.
	 */
	itemHeld: boolean;
	/**
	 * Release-edge detection for the ultimate button.
	 *
	 * Holding R is the *aim phase* — the cast is decided when the button is let
	 * go, not when it goes down. The held button travels on the wire like any
	 * other, and this is the edge that turns a hold into exactly one cast.
	 */
	ultHeld: boolean;
	/** The aim angle of the most recent input that held the ultimate button. */
	ultAimAngle: number;
	stats: ReturnType<typeof newStats>;
	/**
	 * Damage-points banked since the last Play-of-the-Game burst event.
	 *
	 * The reel is fed bursts, not hits: a steady fighter trickles out one
	 * `damageDealt` per `POTG_DAMAGE_BURST` points rather than flooding the
	 * tracker with an event per bullet. Kept off the fighter's `stats` because
	 * those are the scoreboard's numbers, and the reel's are not.
	 */
	potgBurst: { damage: number; absorbed: number };
}

const START_Y = 480;

const TICK_RATE = MS_PER_SECOND / 60;
const BROADCAST_HZ = 20;
const BROADCAST_RATE = MS_PER_SECOND / BROADCAST_HZ;
const RESET_DELAY_MS = 1500;

/** How often each client hears its own input-stream counters (`net`). */
const NET_REPORT_MS = 1000;

/** How often the roster is re-sent even when nothing changed. See `tick`. */
const ROSTER_HEARTBEAT_MS = 2000;

/**
 * Cap on buffered input. A client that floods or lags must not be able to make
 * the server simulate an unbounded backlog in one tick.
 *
 * **Ten, and raising it is a regression.** A deep queue is not free storage: it
 * is *latency*, because the server executes inputs in order, so a ten-deep queue
 * means acting on what the player pressed 166ms ago. This was briefly raised to
 * 24 to make room for the cinematic freeze, and `diagnose.ts` started failing
 * with "combo links thrown airborne" — an AI vs AI client's brain decides "slash,
 * I am on the ground", and 400ms later the server applies it to a fighter that
 * has since jumped. The cap belongs where it was; the freeze gets its own.
 */
const MAX_QUEUED_INPUTS = 10;

/**
 * The cap *while the room is frozen for an ultimate*, and briefly afterwards.
 *
 * The freeze is the one thing that legitimately parks input: the server stops
 * consuming the instant a cast lands and a client keeps sending until the news
 * reaches it, so one-way latency's worth piles up — and dropping any of it would
 * be a permanent divergence, because the client already simulated those ticks.
 *
 * It drains itself, which is why this needs no cleanup. A client freezes when the
 * message reaches it and unfreezes when the next one does, so it is silent for
 * exactly as long *after* the server resumes as it was late in stopping; the
 * server eats the backlog in that window and the queue is back to its ordinary
 * depth. `CINEMATIC_QUEUE_GRACE_MS` is that window, plus margin.
 */
const MAX_QUEUED_INPUTS_FROZEN = 32;
const CINEMATIC_QUEUE_GRACE_MS = 400;
/** A stalled client may be caught up by at most this many ticks in one loop. */
const MAX_CATCH_UP_TICKS = 5;

/** Randomised bot personality, so a solo match is not the same fight every time. */
function botConfig(): AIConfig {
	return randomBotConfig();
}

/**
 * How long a player may be frozen waiting for input before the server gives up
 * and repeats their last intent.
 *
 * Simulating a tick the client did not simulate is the single biggest source of
 * client/server divergence: the client can only replay inputs it knows about,
 * so every invented tick becomes a permanent position error that reconciliation
 * has to yank back — roughly 8px per tick while falling. Freezing for a few
 * ticks instead keeps both sides on the same tick count and is invisible at
 * these timescales, while the cap stops a silent client hanging in mid-air.
 */
const MAX_STARVED_TICKS = 6;

/**
 * HP at or below which a frag counts as a clutch, for the highlight reel.
 *
 * Just under a third of a bar: low enough that the killer was one exchange from
 * losing it, high enough that it happens often enough to be worth naming.
 */
const POTG_CLUTCH_HP = 30;

/** To a tenth: the wire precision of anything a client only draws. */
const WIRE_TENTHS = 10;
function tenth(n: number): number {
	return Math.round(n * WIRE_TENTHS) / WIRE_TENTHS;
}

function idleInput(seq = 0): PlayerInput {
	return {
		seq,
		left: false,
		right: false,
		up: false,
		attack: false,
		block: false,
		uppercut: false,
		swordStance: true,
		face: 0,
		dash: 0,
		ultimate: false,
		item: false,
		aimAngle: 0,
	};
}

/** One ammo pack on the control line: where it floats, and whether it is there. */
interface AmmoPack {
	id: number;
	x: number;
	y: number;
	available: boolean;
	/** ms until it comes back, while taken. */
	respawnTimer: number;
}

export class GameRoom {
	readonly id: string;
	private players = new Map<string, ConnectedPlayer>();
	private bullets: BulletState[] = [];
	private nextBulletId = 0;
	/** Melee impacts accumulated since the last broadcast, for client effects. */
	private meleeEvents: MeleeEventMsg[] = [];
	/**
	 * Massive blasts (ground slam and bomb) waiting for the tick's end.
	 *
	 * Collected while the fighters tick — that is when the swing is seen to
	 * reach the floor and the dive is seen to land — and resolved in one pass
	 * once every fighter is current, because each blast judges the whole room.
	 */
	private pendingBlasts: PendingBlast[] = [];
	/**
	 * Who each fighter's sweeping move has already hit, this cast.
	 *
	 * The thrust and the dragon hit **everyone** in their path, so the
	 * single-hit `hitLatch` does not apply — it would close on the first victim
	 * and let the rest of the line walk away untouched. This is the sweep's own
	 * latch: keyed by the sweeper, cleared the moment their move ends. Server
	 * only, exactly like `pendingBlasts` — the consequence travels in the
	 * victims' state, and a client never needs to know who was caught.
	 *
	 * Two maps, deliberately. Both sweep resolvers used to share one and each
	 * cleared the *other* move's entry every tick — a riding fighter is not
	 * thrusting, so the thrust pass deleted the dragon's latch the tick it was
	 * created, and the dragon's "one hit per cast" became one hit per tick. The
	 * knockback the dragon applies keeps the victim drifting inside the swept
	 * box, so the repeat and the duration were coupled: a dig into the floor
	 * shredded a fighter standing in the path for 30 damage a tick.
	 */
	private thrustSweepLatches = new Map<string, Set<string>>();
	private dragonSweepLatches = new Map<string, Set<string>>();
	/**
	 * Who each diver has already caught, this dive.
	 *
	 * The plunge catch is judged once per victim per dive: the carried victim
	 * stays inside the column for the whole fall (same speed, same line), so
	 * without the latch the server would re-catch — and re-stun — every tick
	 * of the dive, and a timer that keeps resetting would make the client's
	 * replay disagree with the server's by exactly the snapshot interval.
	 * Same shape as the sweep latches: keyed by the bomber, cleared the moment
	 * the dive ends, server only.
	 */
	private plungeCatches = new Map<string, Set<string>>();
	/** Ultimate denies since the last broadcast, for the client's "DENY" splash. */
	private denies: DenyEventMsg[] = [];
	/** Frags since the last broadcast, for the client's kill feed. */
	private killEvents: KillEventMsg[] = [];
	/** Bullets the guard turned away, for the purple sparks. Effects only. */
	private blockedBullets: BlockedBulletMsg[] = [];
	private channelIds: string[] = [];
	/**
	 * Numbers the seats the server fills itself (bots, the dummy), so their ids
	 * are short and never reused in this room. An id is repeated in every
	 * snapshot — the fighter, each of its bullets, traps and melee events — and
	 * the old `bot-<room uuid>-<n>-<ms>` was 57 characters of it: a sixteen-bot
	 * snapshot was a quarter ids. Ids are only ever compared within the room,
	 * and a human's is geckos' random 24-character one, so these cannot collide.
	 */
	private serverSeatSerial = 0;
	private tickAccumulator = 0;
	private broadcastAccumulator = 0;
	private lastTime = 0;
	/**
	 * Monotonic simulation tick. The anchor every client rolls back to.
	 *
	 * Never reset, not even between matches: it is a clock, and a clock that goes
	 * backwards would make every client re-simulate the whole match.
	 */
	private tickCount = 0;
	private resetTimer = -1;
	/** ms of training simulated since the last `reset`, for the report's window. */
	private trainingElapsedMs = 0;
	/** What was last sent as `training-state`, so it can be sent on change only. */
	private trainingSignature = "";
	/** ms since the roster was last sent. */
	private rosterAccumulator = 0;
	/** ms since each client was last sent its `net` report. */
	private netAccumulator = 0;
	/** ms since the last latency probe. See `probeLatency`. */
	private pingAccumulator = 0;

	// ---- the ultimate ----
	//
	// One cinematic and one singularity per room, both nullable, both owned here
	// for the same reason bullets are: only the server may decide that an
	// ultimate happened, and only the server may decide when it is over.
	private cinematic: { casterId: string; msLeft: number } | null = null;
	/**
	 * ms during which input may queue deeper than usual: the freeze itself, plus
	 * the window in which the backlog it parked is still draining. See
	 * `MAX_QUEUED_INPUTS`.
	 */
	private cinematicGraceMs = 0;
	/**
	 * The throw waiting on the far side of the cinematic.
	 *
	 * The grenade is launched when the freeze *ends*, not when the button is
	 * released. That ordering is the whole risk in the ability: the room is told a
	 * black hole is coming and only then does it have to be thrown well — and the
	 * announcement gives the room time to see the arc and dodge. The aim angle is
	 * captured at the release so a caster cannot re-aim during their own cutscene.
	 */
	private pendingThrow: {
		ownerId: string;
		ownerTeam: TeamId | null;
		x: number;
		y: number;
		angle: number;
	} | null = null;
	/**
	 * The dragon waiting on the far side of the cinematic, exactly like the
	 * throw. The ride is launched when the freeze *ends*: the room is told a
	 * dragon is coming, and only then does the rider become cargo on the line.
	 */
	private pendingDragon: { ownerId: string; angle: number } | null = null;
	/**
	 * The storm waiting on the far side of the cinematic, exactly like the
	 * other two. The blossom is launched when the freeze *ends*: the room is
	 * told a Death Blossom is coming, and only then does the caster start
	 * spinning. There is no angle — the storm is radial, so only the caster
	 * rides the pending state.
	 */
	private pendingBlossom: { ownerId: string } | null = null;
	private grenades: GrenadeState[] = [];
	private singularity: Singularity | null = null;
	/** ms since the open singularity last dealt damage. */
	private singularityDamageAcc = 0;
	/**
	 * The open Death Blossom, or null. One storm at a time, like one hole.
	 *
	 * The caster's own channel lives in their `PlayerPosition.blossomTimer`
	 * (both sides tick it); this is the *area* — what the server damages
	 * against and what the clients draw. It ends when its timer runs out, or
	 * the instant the caster dies or is knocked down.
	 */
	private blossom: Blossom | null = null;
	/** ms since the open storm last dealt damage. */
	private blossomDamageAcc = 0;
	/** Ibiriki's Rupture, waiting on the far side of the cinematic. */
	private pendingRupture: { ownerId: string } | null = null;
	/**
	 * The running Rupture, or null — one at a time, like one hole. The bleed
	 * is pure server damage: it moves nobody, so no client simulates it.
	 */
	private rupture: Rupture | null = null;
	/** Each victim's position last tick and the bleed owed since the last payment. */
	private ruptureTrack = new Map<
		string,
		{ x: number; y: number; owed: number }
	>();
	/** ms since the rupture last paid its bleed. */
	private ruptureDamageAcc = 0;
	private nextUltId = 0;

	// ---- Ibiriki's axes ----
	//
	// World objects the server owns, like a trap canister: the throw spends a
	// round only the server counts, and the hit is the server's to judge. They
	// stay where they land until an axe-bearer picks them up — and they leave
	// the world with the thrower's death, because a new life must not find a
	// free quiver on the floor.
	private axes: AxeState[] = [];
	private nextAxeId = 0;
	/** Axe strikes, sticks and pickups since the last broadcast. Effects only. */
	private axeHits: AxeHitMsg[] = [];

	// ---- items ----
	//
	// Owned here for the same reason the ultimate is: only the server may decide
	// that an item was used, and only the server may decide when a trap has
	// caught somebody. Traps are world state (like the singularity) because the
	// client predicts their effect through `tickPlayer`; HE grenades and smoke
	// canisters are server-owned projectiles (like bullets) because a throw is a
	// one-shot the client can never see coming before the snapshot does. Smoke
	// clouds are world state like traps — not fed into `tickPlayer` (they change
	// no simulation state), but the concealment is re-derived from the list
	// every snapshot.
	private traps: Trap[] = [];
	/**
	 * Trap canisters in flight. The trap is *thrown*: a canister arcs out of
	 * the fighter's hand, inheriting their momentum, and plants into an armed
	 * trap where it touches the floor. Server-owned and dead-reckoned by the
	 * client, exactly like an HE grenade.
	 */
	private trapCanisters: TrapCanisterState[] = [];
	private heGrenades: HeGrenadeState[] = [];
	private smokeGrenades: SmokeGrenadeState[] = [];
	private smokeClouds: SmokeCloud[] = [];
	private nextItemId = 0;
	/** HE blasts since the last broadcast, for the client's explosion effects. */
	private explosions: ExplosionMsg[] = [];
	/** Traps that just rooted somebody, for the client's caption. */
	private rootedEvents: RootedMsg[] = [];

	// ---- ammo packs (5CP) ----
	//
	// The map's supply: the guns are a per-life economy, and a push that cannot
	// reload is a push that cannot happen. Server-owned like a trap — the
	// server is the only judge of who touched one — and absent from the
	// snapshot while taken, so the client's whole state is the list.
	private ammoPacks: AmmoPack[] = [];
	/** Packs taken since the last broadcast, for the pickup sound and pop. */
	private ammoPickups: AmmoPickupMsg[] = [];

	// =========================================================
	//  PLAY OF THE GAME
	// =========================================================

	/**
	 * The highlight reel: a ring buffer of broadcast frames, and the running
	 * judgement of which slice of them was the match. See `PlayOfTheGame.ts`.
	 */
	private readonly potg: PotgRecorder;

	/**
	 * The recorder's clock, in ms since the room started.
	 *
	 * Deliberately **not** `matchElapsedMs`. The match clock stops during a team
	 * round's freezetime and cooldown, and footage stamped with a clock that
	 * stands still is footage the replay cannot sample — several hundred frames
	 * would share one timestamp. This one is monotonic and counts every tick the
	 * room ran, including the ones the ultimate's cinematic froze, so a cast
	 * replays as the held beat it actually was.
	 */
	private potgClockMs = 0;

	/** Deathmatch clock and lifecycle. Starts waiting when the host opted in. */
	private phase: MatchPhase = "live";
	private matchElapsedMs = 0;
	private endReason: MatchEndReason = null;
	private winnerId: string | null = null;
	private overTimer = 0;
	private scoreLimit = SCORE_LIMIT;
	private timeLimitMs = TIME_LIMIT_MS;

	// =========================================================
	//  TEAM DEATHMATCH
	// =========================================================
	//
	// A room plays one mode per match; `applyMatch` is the only thing that
	// changes it, and only between two of them. `"ffa"` leaves every field below
	// inert — teams are `null`, `tickTeamRound` returns immediately, and the
	// friendly-fire predicate answers "hostile" for every pair, so the deathmatch
	// path is byte for byte the one that was there before. A waiting room's host
	// may change the mode (and the rest of the rules) before the match starts;
	// once live, the rules are fixed.

	/** Which ruleset this match plays. The creator picks the first one. */
	mode: MatchMode = "ffa";
	/** Rounds won, indexed by team id. */
	private teamScores: number[] = [0, 0];
	/** 1-based, for the HUD's "ROUND N". */
	private roundNumber = 1;
	/** Counting down to the next round's spawn, after a wipe. -1 while live. */
	private roundResetTimer = -1;
	private lastRoundWinner: TeamId | null = null;
	private winnerTeam: TeamId | null = null;
	/**
	 * ms of freezetime left before the round goes live. Room-level, for the HUD
	 * and for the two things that are decided outside `tickPlayer` — a gunshot and
	 * an ultimate cast.
	 *
	 * The *authority* on whether a given fighter is frozen is that fighter's own
	 * `state.freezeTimer`, because that is what both sides simulate and replay.
	 * This is the same number, kept where a fighter-less caller can read it.
	 */
	private roundFreezeMs = 0;
	/**
	 * How long freezetime lasts in this room. `?freezeTime=S`, creator-only.
	 *
	 * Ten seconds is the number the mode is designed around; a probe that had to
	 * sit through ten of them per run is a probe nobody waits for, so it can be
	 * shortened exactly like the score and time limits — and, like them, only by
	 * whoever creates the room.
	 */
	private freezeTimeMs = 0;

	// =========================================================
	//  CONTROL POINTS (5CP)
	// =========================================================
	//
	// The five-point line: TF2's symmetric 5CP. Ownership is server state like
	// the round score, and the rules that move it are pure functions in
	// `simulation/ControlPoints.ts`. `"ffa"` and `"tdm"` leave every field
	// below inert.

	/** The line, left to right. Reset at every round boundary. */
	private controlPoints: ControlPointStates = initialControlPoints();
	/** The clock ran out with a capture in progress. */
	private controlOvertime = false;
	/** Captures this match, for the HUD and the probe. */
	private controlCaptures = 0;
	/**
	 * Per-point capture times for this room, indexed like `controlPoints`.
	 *
	 * `CP_CAPTURE_MS` unless the creator shortened the ladder with `?capTime=S`
	 * — a practice-room flag with the same shape as `?ultCharge`.
	 */
	private captureMs: readonly number[] = CP_CAPTURE_MS;

	/**
	 * How many fighters this room keeps topped up with bots.
	 *
	 * **Zero by default: bots are opt-in.** A room is for the people in it, and
	 * seating seven strangers nobody asked for is a decision, not a default — the
	 * room still holds up to `MAX_PLAYERS` humans either way. Ask for bots with
	 * `?bots=N` (N to play against) or `?fill=N` (this many fighters, whoever they
	 * turn out to be).
	 *
	 * Fixed when the room is created, and editable only by the host while the
	 * room is still in its waiting room. Reading it from each arriving client's
	 * request instead would let the last person through the door resize a match
	 * everybody else was already playing.
	 */
	fillTarget: number;

	/**
	 * The hero the room's bots play, fixed by whoever created the room.
	 *
	 * `null` means random per bot — the default, because a room full of one
	 * hero is a probe's request, not a player's. `?botHero=anands` is how a
	 * probe makes the deathmatch probe exercise the dagger at sixteen fighters.
	 */
	readonly botHero: HeroId | null;

	/**
	 * A probe room: created by a client whose own fighter is brain-driven
	 * (`?ai=true`), so its match exists for measurement, not for people.
	 *
	 * Quick match must never land a stranger in one — a diagnostic running its
	 * sixteenth-fighter test does not need a human joining mid-run. Set once at
	 * creation, from the creator's own `ai` flag; a human joining later does not
	 * clear it, because a probe room is a probe room for its whole life.
	 */
	readonly probe: boolean;

	/**
	 * A private room: unlisted from quick match and any future server listing.
	 *
	 * Set once at creation (`?private=true`), and always set when the room has a
	 * password — a passworded room is private, because a lock a stranger can
	 * rattle from a listing is a lock that advertises itself. The converse is
	 * not true: a private room may have no password at all, and then the link
	 * stays the whole invitation, exactly as before, only undiscoverable. The
	 * room is still joinable by anybody who holds the link.
	 */
	readonly unlisted: boolean;

	/**
	 * The room's password, salted and hashed — or `null` for an unlocked room.
	 *
	 * Server-only: it never travels in a snapshot, and a client learns nothing
	 * from it but "seated" or `room-locked`. Set by the room's creator and fixed
	 * for the room's whole life; see `checkPassword`.
	 */
	private readonly passwordHash: string | null;

	/**
	 * The arena this room plays in: bounds, platforms and spawn points for its
	 * screen count.
	 *
	 * Built when a match's arena is chosen and shared by every fighter in it —
	 * every `tickPlayer`, bullet check, spawn pick and bot brain reads this
	 * object. The client builds the same geometry from the `match` message, so
	 * both sides collide with the same world.
	 */
	world!: World;

	/**
	 * The authored map this room plays on (`?map=`), already sanitised, or null
	 * for the generated arenas. Sent to every client in the `match` message so a
	 * joiner by link builds the same world without ever having seen the map.
	 */
	map: TilemapSpec | null = null;

	/** What the room plays after this match, and who gets to say. */
	private next: NextMatch;
	/** `next` changed since the last broadcast. Coalesces a burst of votes. */
	private nextDirty = false;

	/** The room's creator — the first human to join. Null until someone does. */
	private creatorId: string | null = null;
	/** Who may manage bots, auto-balance and the next match. The creator is always one. */
	private admins = new Set<string>();
	/** Opt-in team auto-balance (humans with humans, bots with bots). */
	private autoBalance: boolean;

	constructor(
		id: string,
		private rules: {
			scoreLimit?: number;
			timeLimitMs?: number;
			fillTarget?: number;
			screens?: number;
			map?: TilemapSpec | null;
			startUltCharge?: number;
			mode?: MatchMode;
			freezeTimeMs?: number;
			capTimeMs?: number;
			botHero?: unknown;
			probe?: boolean;
			password?: string | null;
			unlisted?: boolean;
			autoBalance?: boolean;
			/** `?waiting=true`: hold the room in its waiting room until the host starts. */
			waitingRoom?: boolean;
		} = {},
	) {
		this.id = id;
		this.createdMode = rules.mode ?? "ffa";
		this.phase = rules.waitingRoom === true ? "waiting" : "live";
		this.autoBalance = this.createdMode !== "ffa" && Boolean(rules.autoBalance);
		this.probe = Boolean(rules.probe);
		this.passwordHash =
			rules.password === undefined || rules.password === null
				? null
				: hashPassword(rules.password);
		// A passworded room is unlisted whether its creator said so or not.
		this.unlisted = Boolean(rules.unlisted) || this.passwordHash !== null;
		this.fillTarget = Math.max(0, Math.min(rules.fillTarget ?? 0, MAX_PLAYERS));
		this.botHero = isHeroId(rules.botHero) ? rules.botHero : null;
		this.startUltCharge = Math.max(
			0,
			Math.min(rules.startUltCharge ?? 0, ULT_MAX_CAP),
		);
		this.applyMatch(this.createdMode, rules.map ?? null, rules.screens ?? 1);
		// Training rooms never read this; every other room can change its match.
		this.next = this.nextFromHere();
		// The room is filmed from the moment it exists. Nothing here is optional or
		// opt-in: a highlight cannot be recorded retroactively, so the buffer has to
		// already be running when the moment worth keeping happens.
		this.potg = new PotgRecorder(
			() => ({
				roomId: this.id,
				hz: Math.round(MS_PER_SECOND / TICK_RATE),
				screens: this.world.screens,
			}),
			(id) => this.players.get(id)?.team ?? null,
		);
	}

	/** The mode the room was created in: the one its own limits were written for. */
	private createdMode: MatchMode;

	/** A fresh queue whose "same again" is what the room plays right now. */
	private nextFromHere(): NextMatch {
		const options = playableMatches(
			mapLibrary(),
			this.map,
			this.classicScreens(),
		);
		return new NextMatch(
			options,
			currentMatch(options, this.mode, this.map) ??
				(options[0] as PlayableMatch),
		);
	}

	/**
	 * What the host settled on in the waiting room is what the room was created
	 * with, as far as every later match is concerned.
	 *
	 * Without this the queue still says "same again" about the match the lobby
	 * opened with, and starting would put the host's edits back.
	 */
	private adoptLobbyRules() {
		this.createdMode = this.mode;
		this.rules = {
			...this.rules,
			mode: this.mode,
			map: this.map,
			screens: this.world.screens,
			scoreLimit: this.scoreLimit,
			timeLimitMs: this.timeLimitMs,
			freezeTimeMs: this.freezeTimeMs,
			autoBalance: this.autoBalance,
		};
		this.next = this.nextFromHere();
		this.nextDirty = true;
	}

	/**
	 * Make this room play `mode` on `map` (or a generated arena).
	 *
	 * Everything a match's ruleset and geometry decide is set here and nowhere
	 * else, so the first match and the ninth are built by the same code. Never
	 * called while a match is live: `restartMatch` is the one caller after the
	 * constructor. Before the first match the waiting room edits the same fields
	 * (`applyRoomConfig`), and `adoptLobbyRules` hands them over.
	 */
	private applyMatch(
		mode: MatchMode,
		map: TilemapSpec | null,
		screens: number,
	) {
		this.mode = mode;
		// `?scoreLimit=` and `?timeLimit=` are counted in the created mode's units.
		// Twenty-one frags must not become twenty-one team rounds.
		const own = mode === this.createdMode;
		// Kept even in a free-for-all: the waiting room and the next match can both
		// move to a team mode, and the countdown should survive the trip.
		this.freezeTimeMs = Math.max(0, this.rules.freezeTimeMs ?? ROUND_FREEZE_MS);
		// The first round gets its countdown like every other one. Fighters seated
		// while it runs inherit whatever is left of it, so a bot arriving three
		// seconds in is planted for the remaining seven rather than walking around
		// a room that has not started. A free-for-all has no freezetime.
		this.roundFreezeMs = this.mode === "ffa" ? 0 : this.freezeTimeMs;
		// A frag limit, a round limit and a capture limit are different numbers for
		// different things: 21 frags is a deathmatch, 15 wipe-outs is a team match,
		// 3 full line captures is a control match. Asking for one and getting the
		// other's default is how a TDM room silently became a twenty-one-round
		// marathon.
		this.scoreLimit =
			(own ? this.rules.scoreLimit : undefined) ??
			(this.mode === "tdm"
				? TDM_SCORE_LIMIT
				: this.mode === "5cp"
					? CP_SCORE_LIMIT
					: SCORE_LIMIT);
		this.timeLimitMs =
			(own ? this.rules.timeLimitMs : undefined) ??
			(this.mode === "5cp" ? CP_TIME_LIMIT_MS : TIME_LIMIT_MS);
		// The mode's map. Control points plays its own five-screen line; an
		// authored map plays itself; every other room tiles the classic arena to
		// the requested width.
		this.map = this.mode === "5cp" ? null : map;
		this.world =
			this.mode === "5cp"
				? buildControlWorld()
				: this.map
					? worldFromTilemap(this.map)
					: buildWorld(screens);
		// The line's supply. Only the control mode has packs, and the positions
		// are the map's (`CONTROL_AMMO_PACKS`), so client and server cannot
		// disagree about where one floats.
		this.ammoPacks =
			this.mode === "5cp"
				? CONTROL_AMMO_PACKS.map((spot, i) => ({
						id: i + 1,
						x: spot.x,
						y: spot.y,
						available: true,
						respawnTimer: 0,
					}))
				: [];
		// `?capTime=S` shortens the ladder for practice and probes: the middle
		// point's seconds are the room's, and the other four scale by their ratios
		// so the shape of the ladder (last fastest, middle slowest) survives.
		this.captureMs =
			this.mode === "5cp" && this.rules.capTimeMs
				? CP_CAPTURE_MS.map((ms) =>
						Math.max(
							1,
							Math.round(
								(ms * this.rules.capTimeMs!) / (CP_CAPTURE_MS[2] ?? ms),
							),
						),
					)
				: [...CP_CAPTURE_MS];
		// The mode's ultimate economy: 5CP pays half of every source, so a full
		// meter costs double there. Read by `grantUlt`, the one place charge is
		// paid — a new source cannot forget it.
		this.ultChargeRate = this.mode === "5cp" ? CP_ULT_CHARGE_MULTIPLIER : 1;
	}

	/**
	 * How wide the generated arena is in a free-for-all.
	 *
	 * The width a deathmatch room was created at. Any other room's width was its
	 * mode's or its map's, not a request, so those fall back to one screen — bar
	 * a team room asked for wider than its own floor.
	 */
	private classicScreens(): number {
		const asked = this.rules.screens ?? 1;
		if (this.map || this.mode === "5cp") return 1;
		return this.mode === "tdm" && asked <= TDM_MIN_SCREENS ? 1 : asked;
	}

	/**
	 * Start the next match's ruleset, if it is a different one.
	 *
	 * The players keep their seats, names, heroes and admin rights; only the
	 * match around them changes. Sides carry over between the two team modes and
	 * are dealt afresh, humans first, when a free-for-all becomes one.
	 */
	private changeMatch() {
		const before = this.mode;
		const to = this.next.settle();
		this.nextDirty = true;
		if (to.mode === before && to.map === null && this.map === null) return;
		if (
			to.mode === before &&
			to.map !== null &&
			this.map !== null &&
			mapKey(to.map) === mapKey(this.map)
		) {
			return;
		}
		this.applyMatch(to.mode, to.map, to.screens);
		// A side is a team mode's business; a room created balanced gets it back.
		if (to.mode === "ffa") this.autoBalance = false;
		else if (before === "ffa")
			this.autoBalance = Boolean(this.rules.autoBalance);
		if (to.mode === "ffa") {
			for (const p of this.players.values()) p.team = null;
		} else if (before === "ffa") {
			const seats = [...this.players.values()];
			for (const p of seats.filter((s) => s.channel !== null))
				p.team = this.nextTeam();
			for (const p of seats.filter((s) => s.channel === null))
				p.team = this.nextTeam(true);
		}
		console.log(
			`[MATCH] ${this.id}: now ${to.mode} on ${to.arena} (${this.world.screens} screens)`,
		);
		// Ahead of the reset, so a client has the new geometry before the first
		// spawn in it. Reliable, but not ordered: `Match.onSeated` copes with
		// losing that race.
		for (const p of this.players.values()) {
			p.channel?.emit("match", this.matchMessage(p.id), RELIABLE);
		}
		this.broadcastRoster();
	}

	/** The room as one client needs it to build its world. */
	matchMessage(youId: string): MatchMessage {
		return {
			roomId: this.id,
			playerCount: this.playerCount,
			youId,
			screens: this.world.screens,
			mode: this.mode,
			...(this.map ? { map: this.map } : {}),
		};
	}

	/**
	 * A **floor** on everybody's ultimate charge. Zero in a real match.
	 *
	 * `?ultCharge=N`, creator-only. It exists because the meter takes ~285s of
	 * passive charge to fill, which is unmeasurable in a probe and tedious to
	 * practise a throw against — see `server/index.ts`.
	 *
	 * A floor rather than a starting value, and that is the useful shape: at 100
	 * it is a practice room where the ultimate re-arms the moment it is spent, so
	 * a player can learn the arc in a minute instead of an hour and a probe can
	 * measure two casts in one run. It cannot be used to spam, because a cast is
	 * refused while a hole is already open.
	 */
	private startUltCharge: number;

	/**
	 * How much of every ultimate charge source this room pays.
	 *
	 * **5CP pays half** (`CP_ULT_CHARGE_MULTIPLIER`), so every ultimate in the
	 * mode costs double; every other ruleset pays the spec's rates in full.
	 * Set with the mode itself, in `applyMatch`. It is deliberately
	 * *not* a cap change: the meter, its per-hero targets and the HUD all stay
	 * where they are, and only the rate the meter fills moves.
	 */
	private ultChargeRate = 1;

	get playerCount(): number {
		return this.channelIds.length;
	}

	/** Humans only — a room of nothing but bots should be reaped. */
	get humanCount(): number {
		return [...this.players.values()].filter((p) => p.channel !== null).length;
	}

	get botCount(): number {
		return [...this.players.values()].filter((p) => p.brain !== null).length;
	}

	get isFull(): boolean {
		return this.channelIds.length >= MAX_PLAYERS;
	}

	/**
	 * A room quick match may send a stranger to.
	 *
	 * The whole predicate in one place, so the discovery endpoint and any future
	 * caller cannot disagree about what "open" means:
	 *
	 * - a human is in it (a room of pure bots is reaped anyway, and joining
	 *   nothing is worse than joining nothing), and
	 * - there is a free seat, and
	 * - it is not a probe room (`?ai=true` — a diagnostic is running, and a
	 *   stranger mid-run is the last thing it wants), and
	 * - it is not somebody's practice session, and
	 * - it is not private (`?private=`, or passworded — an unlisted room is for
	 *   the people who hold its link, and a listing has no password field to
	 *   offer them anyway), and
	 * - it is not sitting out the post-match ceremony waiting to restart.
	 */
	get isOpen(): boolean {
		return (
			this.humanCount > 0 &&
			// Bots give up their seats to arriving humans, so a room filled to 32
			// with bots is still open while a human seat remains.
			this.humanCount < MAX_PLAYERS &&
			!this.probe &&
			!this.isTrainingRoom &&
			!this.unlisted &&
			// A waiting room is gathered by link, not sent strangers by quick match.
			this.phase === "live"
		);
	}

	/** Whether the room needs a password at the door. */
	get hasPassword(): boolean {
		return this.passwordHash !== null;
	}

	/**
	 * Whether this join attempt may enter.
	 *
	 * An unlocked room admits everybody. A locked one admits exactly the text
	 * its creator set — compared against the hash server-side, never on the
	 * client and never over the wire in any other direction.
	 */
	checkPassword(raw: unknown): boolean {
		return verifyPassword(raw, this.passwordHash);
	}

	private isAdmin(id: string): boolean {
		return this.admins.has(id);
	}

	/**
	 * The room's rules, as one object. Sent with the `match` message so a
	 * joiner paints the waiting room immediately, and rebroadcast on every host
	 * edit. Includes the count the waiting room's bot stepper shows.
	 */
	roomConfig(): RoomConfigMsg {
		return {
			mode: this.mode,
			screens: this.world.screens,
			map: this.map,
			scoreLimit: this.scoreLimit,
			timeLimitMs: this.timeLimitMs,
			freezeTimeMs: this.freezeTimeMs,
			startUltCharge: this.startUltCharge,
			autoBalance: this.autoBalance,
			bots: this.botCount,
			waiting: this.phase === "waiting",
			private: this.unlisted,
			passworded: this.passwordHash !== null,
		};
	}

	broadcastConfig() {
		this.broadcastReliable("room-config", this.roomConfig());
	}

	/**
	 * Apply a host's edit while the room is still waiting. The host may change
	 * the rules, the arena (mode/width/map) and the bot count freely here, so
	 * the room can be fitted to the people who actually arrived before anyone
	 * fights. Once live this is a no-op: rules are fixed for the match.
	 */
	private applyRoomConfig(raw: unknown): boolean {
		if (this.phase !== "waiting") return false;
		if (raw === null || typeof raw !== "object") return false;
		const patch = raw as RoomConfigPatch;
		const clampInt = (
			value: number,
			lo: number,
			hi: number,
			fallback: number,
		) =>
			Math.max(
				lo,
				Math.min(hi, Number.isFinite(value) ? Math.round(value) : fallback),
			);

		let changed = false;

		if (typeof patch.scoreLimit === "number") {
			const next = clampInt(patch.scoreLimit, 1, 999, this.scoreLimit);
			if (next !== this.scoreLimit) {
				this.scoreLimit = next;
				changed = true;
			}
		}
		if (typeof patch.timeLimitMs === "number") {
			const next = clampInt(
				patch.timeLimitMs,
				5_000,
				3_600_000,
				this.timeLimitMs,
			);
			if (next !== this.timeLimitMs) {
				this.timeLimitMs = next;
				changed = true;
			}
		}
		if (typeof patch.freezeTimeMs === "number") {
			const next = clampInt(patch.freezeTimeMs, 0, 60_000, this.freezeTimeMs);
			if (next !== this.freezeTimeMs) {
				this.freezeTimeMs = next;
				changed = true;
			}
		}
		if (typeof patch.startUltCharge === "number") {
			const next = clampInt(
				patch.startUltCharge,
				0,
				ULT_MAX_CAP,
				this.startUltCharge,
			);
			if (next !== this.startUltCharge) {
				this.startUltCharge = next;
				changed = true;
			}
		}

		const prevMode = this.mode;
		const nextMode: MatchMode =
			patch.mode === "ffa" || patch.mode === "tdm" || patch.mode === "5cp"
				? patch.mode
				: this.mode;
		const modeChanged = nextMode !== prevMode;

		let nextMap = this.map;
		let mapChanged = false;
		if (Object.hasOwn(patch, "map")) {
			let candidate: TilemapSpec | null = null;
			if (patch.map !== null && patch.map !== undefined && nextMode !== "5cp") {
				const sanitized = sanitizeTilemap(patch.map);
				if (sanitized) candidate = sanitized;
				else candidate = this.map;
			}
			if (nextMode === "5cp") candidate = null;
			else if (
				candidate &&
				nextMode === "tdm" &&
				mapScreens(candidate) < TDM_MIN_SCREENS
			) {
				candidate = null;
			}
			if (candidate !== this.map) {
				nextMap = candidate;
				mapChanged = true;
			} else if (candidate === null && this.map !== null) {
				nextMap = null;
				mapChanged = true;
			}
		}

		let nextScreens = this.world.screens;
		if (nextMode === "5cp") {
			nextScreens = CP_SCREENS;
		} else if (nextMap) {
			nextScreens = mapScreens(nextMap);
		} else {
			if (typeof patch.screens === "number") {
				nextScreens = clampInt(
					patch.screens,
					1,
					MAX_SCREENS,
					this.world.screens,
				);
			} else if (modeChanged && prevMode === "5cp") {
				nextScreens = 1;
			}
			if (nextMode === "tdm")
				nextScreens = Math.max(nextScreens, TDM_MIN_SCREENS);
		}

		const geometryChanged =
			modeChanged ||
			mapChanged ||
			nextScreens !== this.world.screens ||
			(nextMode === "5cp" && this.map !== null);

		const nextAutoBalance =
			nextMode === "ffa"
				? false
				: typeof patch.autoBalance === "boolean"
					? patch.autoBalance
					: this.autoBalance;
		const autoBalanceChanged = nextAutoBalance !== this.autoBalance;
		if (autoBalanceChanged) {
			this.autoBalance = nextAutoBalance;
			changed = true;
		} else if (modeChanged && nextMode === "ffa" && this.autoBalance) {
			this.autoBalance = false;
		}

		if (geometryChanged) {
			this.mode = nextMode;
			this.map = nextMode === "5cp" ? null : nextMap;
			this.world =
				this.mode === "5cp"
					? buildControlWorld()
					: this.map
						? worldFromTilemap(this.map)
						: buildWorld(nextScreens);
			if (modeChanged) {
				this.ultChargeRate = this.mode === "5cp" ? CP_ULT_CHARGE_MULTIPLIER : 1;
				this.ammoPacks =
					this.mode === "5cp"
						? CONTROL_AMMO_PACKS.map((spot, i) => ({
								id: i + 1,
								x: spot.x,
								y: spot.y,
								available: true,
								respawnTimer: 0,
							}))
						: [];
				this.controlPoints = initialControlPoints();
				this.controlOvertime = false;
				this.controlCaptures = 0;
				this.teamScores = [0, 0];
				this.roundNumber = 1;
				this.roundResetTimer = -1;
				this.lastRoundWinner = null;
				this.winnerTeam = null;
				this.reassignTeamsForWaiting();
			}
			if (this.mode === "ffa") this.autoBalance = false;
			this.resetPlayers();
			changed = true;
		}

		if (autoBalanceChanged && this.autoBalance && this.mode !== "ffa") {
			this.applyAutoBalance(true);
		}

		if (typeof patch.bots === "number") {
			const human = this.humanCount;
			const wanted = clampInt(
				patch.bots,
				0,
				MAX_PLAYERS - human,
				this.botCount,
			);
			const target = human + wanted;
			if (target !== this.fillTarget || this.botCount !== wanted) {
				this.fillTarget = target;
				this.rebalanceBots(target);
				changed = true;
			}
		}

		// A mode change reassigns sides; the lobby draws those sides from the
		// roster, so it needs the new seats too.
		if (modeChanged) this.broadcastRoster();

		if (changed) {
			console.log(
				`[CONFIG] ${this.id}: ${this.mode}, ${this.world.screens} screens, score ${this.scoreLimit}, time ${Math.round(this.timeLimitMs / MS_PER_SECOND)}s, freeze ${Math.round(this.freezeTimeMs / MS_PER_SECOND)}s, bots ${this.botCount}`,
			);
		}
		return changed;
	}

	/**
	 * In a waiting room every fighter needs a side as soon as the room plays a
	 * team mode. Existing sides are kept; newcomers fill the smaller side, and
	 * opt-in auto-balance settles humans and bots. `resetPlayers` then puts
	 * everybody on their new side's spawn before anyone sees a snapshot.
	 */
	private reassignTeamsForWaiting() {
		if (this.mode === "ffa") {
			for (const p of this.players.values()) p.team = null;
			return;
		}
		const counts: [number, number] = [0, 0];
		for (const p of this.players.values()) {
			if (p.team === 0 || p.team === 1) counts[p.team]++;
			else p.team = null;
		}
		for (const p of this.players.values()) {
			if (p.team === 0 || p.team === 1) continue;
			const team: TeamId = counts[0] <= counts[1] ? 0 : 1;
			p.team = team;
			counts[team]++;
		}
		if (this.autoBalance) this.applyAutoBalance(true, false);
	}

	/** The host started a waiting room: wipe the lobby's state and go live. */
	private startMatchFromWaiting(byId: string) {
		for (const p of this.players.values()) p.ready = false;
		this.adoptLobbyRules();
		console.log(
			`[MATCH] ${this.id}: ${this.players.get(byId)?.name ?? byId} starts the match`,
		);
		this.restartMatch();
		this.broadcastRoster();
		this.broadcastConfig();
	}

	/**
	 * Move a fighter to a new side mid-match.
	 *
	 * The request changes `team` immediately — the snapshot carries it, so every
	 * client's next `tickPlayer` already uses the new friendly-fire rule. A live
	 * fighter is teleported to its new side's spawn (kept alive, kept HP) so a
	 * switch does not hand the old side's round to the new one by carrying the
	 * fighter's old position across, and does not heal or kill them either.
	 *
	 * **A fighter being punished cannot switch out of it.** The teleport clears
	 * the timers it has to clear to place a fighter at a spawn, which turned the
	 * menu into an escape hatch from a trap's root, a stun, a plant or the
	 * dragon ride — the exact counters the game gives those tools. The switch
	 * itself stays allowed (the invariants bless the deliberate, visible
	 * teleport); the state it would break is not.
	 */
	private isTeamSwitchLocked(p: ConnectedPlayer): boolean {
		return (
			p.state.stunTimer > 0 ||
			p.state.rootTimer > 0 ||
			p.state.plungeStuckTimer > 0 ||
			p.state.dragonTimer > 0 ||
			p.state.knockdownTimer > 0 ||
			p.state.knockdownPendingTimer > 0
		);
	}

	private movePlayerToTeam(
		p: ConnectedPlayer,
		team: TeamId,
		teleport: boolean,
	): void {
		p.team = team;
		if (teleport && p.alive) {
			const spawn = this.spawnFor(team);
			p.state.x = spawn.x;
			p.state.y = spawn.y;
			p.state.vx = 0;
			p.state.vy = 0;
			p.state.facing = spawn.facing;
			p.state.stunTimer = 0;
			p.state.blocking = false;
			p.state.meleeAction = "none";
			p.state.meleeTimer = 0;
			p.state.hitLatch = false;
			p.state.chargeTimer = 0;
			p.state.massiveReady = false;
			p.state.parryMassiveTimer = 0;
			p.state.freezeTimer = this.roundFreezeMs;
			p.state.plunging = false;
			p.state.plungeStuckTimer = 0;
			p.state.plungeCarryTimer = 0;
			p.state.dragonTimer = 0;
			p.state.rootTimer = 0;
			p.state.knockdownPendingTimer = 0;
		}
	}

	private balanceMembers(ignoreLocks = false): TeamBalanceMember[] {
		return [...this.players.values()]
			.filter((p) => p.dummy === null)
			.map((p) => ({
				id: p.id,
				team: p.team,
				bot: p.brain !== null,
				alive: p.alive,
				locked: ignoreLocks ? false : this.isTeamSwitchLocked(p),
			}));
	}

	private applyAutoBalance(ignoreLocks = false, teleport = true): boolean {
		if (!this.autoBalance || this.mode === "ffa" || this.isTrainingRoom) {
			return false;
		}
		const moves = planAutoBalance(this.balanceMembers(ignoreLocks));
		if (moves.length === 0) return false;
		let moved = false;
		for (const mv of moves) {
			const p = this.players.get(mv.id);
			if (!p || p.team === mv.to) continue;
			this.movePlayerToTeam(p, mv.to, teleport);
			console.log(`[TEAM] auto-balance ${p.name} ${mv.from} -> ${mv.to}`);
			moved = true;
		}
		if (moved) this.broadcastRoster();
		return moved;
	}

	private switchTeam(playerId: string, team: TeamId): boolean {
		if (this.mode === "ffa" || this.autoBalance) return false;
		const p = this.players.get(playerId);
		if (!p || p.team === team) return false;
		if (this.isTeamSwitchLocked(p)) return false;
		const old = p.team;
		this.movePlayerToTeam(p, team, true);
		console.log(`[TEAM] ${p.name} switches ${old} -> ${team}`);
		this.broadcastRoster();
		return true;
	}

	private addBotOnTeam(team: TeamId | null): boolean {
		if (this.isFull) return false;
		let spawnTeam = team;
		if (this.mode !== "ffa" && (spawnTeam === null || this.autoBalance)) {
			spawnTeam = this.nextTeam(true);
		} else if (this.mode === "ffa") {
			spawnTeam = null;
		}
		const id = `bot-${++this.serverSeatSerial}`;
		this.channelIds.push(id);
		const hero = this.botHeroFor();
		const slot = this.newSlot(
			id,
			botName(this.names),
			this.spawnFor(spawnTeam),
			{ brain: new EnemyBrain(botConfig(), this.world, hero) },
			spawnTeam,
			hero,
		);
		slot.state.freezeTimer = this.roundFreezeMs;
		this.players.set(id, slot);
		if (this.autoBalance) this.applyAutoBalance();
		this.broadcastRoster();
		console.log(
			`[BOTS] added bot ${slot.name} to ${slot.team ?? "ffa"} (now ${this.playerCount})`,
		);
		return true;
	}

	private removeBotOnTeam(team: TeamId | null): boolean {
		let bots = [...this.players.values()].filter((p) => p.brain !== null);
		if (bots.length === 0) return false;
		if (team !== null && this.mode !== "ffa" && !this.autoBalance) {
			// A named side means exactly that side: removing the *other* team's
			// bot because the asked side had none is not what the request said.
			const tBots = bots.filter((p) => p.team === team);
			if (tBots.length === 0) return false;
			bots = tBots;
		} else if (this.mode !== "ffa") {
			if (this.autoBalance) {
				const b0 = bots.filter((p) => p.team === 0).length;
				const b1 = bots.filter((p) => p.team === 1).length;
				const counts = teamCounts(this.members());
				const preferTeam: TeamId | null =
					b0 !== b1
						? b0 > b1
							? 0
							: 1
						: counts[0] !== counts[1]
							? counts[0]! > counts[1]!
								? 0
								: 1
							: null;
				if (preferTeam !== null) {
					const pBots = bots.filter((p) => p.team === preferTeam);
					if (pBots.length > 0) bots = pBots;
				}
			} else {
				// Prefer the larger side, so removal balances rather than empties one side.
				const counts = teamCounts(this.members());
				const larger =
					counts[0] !== counts[1] ? (counts[0]! > counts[1]! ? 0 : 1) : null;
				if (larger !== null) {
					const lBots = bots.filter((p) => p.team === larger);
					if (lBots.length > 0) bots = lBots;
				}
			}
		}
		const victim = bots[0];
		if (!victim) return false;
		this.removePlayer(victim.id);
		console.log(`[BOTS] removed bot ${victim.name} (now ${this.playerCount})`);
		return true;
	}

	/**
	 * The last match's Play of the Game footage, or null.
	 *
	 * Read by the HTTP endpoint in `server/index.ts` — the clip is hundreds of
	 * kilobytes and does not belong on the realtime channel. See
	 * `src/game/potg/types.ts` on why the announcement and the footage travel by
	 * different roads.
	 */
	get playOfTheGame(): PotgClip | null {
		return this.potg.clip;
	}

	get names(): ReadonlySet<string> {
		return new Set([...this.players.values()].map((p) => p.name));
	}

	/** Every field a new slot needs, so the three seating paths cannot drift. */
	private newSlot(
		id: string,
		name: string,
		spawn: SpawnPoint,
		sources: {
			channel?: ServerChannel | null;
			brain?: EnemyBrain | null;
			dummy?: TrainingDummy | null;
		},
		team: TeamId | null = null,
		hero: HeroId = DEFAULT_HERO,
	): ConnectedPlayer {
		return {
			id,
			name,
			ready: false,
			team,
			hero,
			pendingHero: null,
			channel: sources.channel ?? null,
			brain: sources.brain ?? null,
			dummy: sources.dummy ?? null,
			state: {
				...createPlayerState(spawn.x, spawn.y, spawn.facing),
				// The magazine starts full and the rest of the life's magazines
				// sit in the reserve, like the item kit.
				ammo: kitFor(hero).ranged.magazine,
				reserveRounds: reserveRoundsFor(kitFor(hero).ranged),
			},
			hp: HEROES[hero].maxHp,
			kills: 0,
			deaths: 0,
			denies: 0,
			alive: true,
			respawnTimer: 0,
			lastHurtBy: null,
			lastHurtCause: "bullet",
			lastHurtByUlt: false,
			lastAttackTime: 0,
			pendingThrowCharge: null,
			queue: [],
			lastInput: idleInput(),
			aim: 0,
			lastSeq: 0,
			starvedTicks: 0,
			link: new InputLink(),
			pingSamples: [],
			cushion: Number.POSITIVE_INFINITY,
			tickInput: null,
			pendingInput: null,
			simulatedIntent: null,
			ult: Math.min(this.startUltCharge, ultCap(kitFor(hero).ultimate)),
			ultHeld: false,
			ultAimAngle: 0,
			itemCharges: kitFor(hero).item.maxCharges,
			itemHeld: false,
			stats: newStats(),
			potgBurst: { damage: 0, absorbed: 0 },
		};
	}

	/** Where the living currently stand, for spawn selection. */
	private occupiedPoints(): { x: number; y: number }[] {
		return [...this.players.values()]
			.filter((p) => p.alive)
			.map((p) => ({ x: p.state.x, y: p.state.y }));
	}

	/** Every fighter as the team rules see them: a side and whether they stand. */
	private members() {
		return [...this.players.values()].map((p) => ({
			team: p.team,
			alive: p.alive,
		}));
	}

	/**
	 * The side a fighter about to be seated joins: the smaller one.
	 *
	 * `null` in a free-for-all, which is what makes every team rule inert there —
	 * see `hostile`.
	 */
	private nextTeam(isBot = false): TeamId | null {
		if (this.mode === "ffa") return null;
		if (this.autoBalance) {
			return balanceTeamFor(this.balanceMembers(true), isBot);
		}
		return balanceTeam(teamCounts(this.members()));
	}

	/**
	 * Where a team fighter enters, in whichever team mode this room is.
	 *
	 * Team deathmatch spawns at its own end of the arena; control points spawns
	 * on the screen of the side's furthest-forward point — the whole of
	 * "forward spawns".
	 */
	private teamSpawn(
		team: TeamId,
		occupied: readonly { x: number; y: number }[],
	): SpawnPoint {
		if (this.mode === "5cp") {
			const screen = controlSpawnScreen(
				this.controlPoints,
				this.world.screens,
				team,
			);
			return pickControlSpawn(occupied, team, screen);
		}
		return pickTeamSpawn(occupied, this.world, team);
	}

	/**
	 * Where a fighter enters, in whichever mode this room is.
	 *
	 * A free-for-all spawns furthest from everybody; a team match spawns on its
	 * own side, furthest from everybody *there*. Both are the same pure choice —
	 * see `pickTeamSpawn` and `pickControlSpawn`.
	 */
	private spawnFor(team: TeamId | null): SpawnPoint {
		const occupied = this.occupiedPoints();
		return team === null
			? pickSpawn(occupied, this.world)
			: this.teamSpawn(team, occupied);
	}

	addPlayer(
		channel: ServerChannel,
		rawName?: unknown,
		hero?: unknown,
	): boolean {
		// A room full of bots still has room for a human: bots exist to keep the
		// arena busy, not to hold a seat against the people the arena is for.
		if (this.isFull && !this.freeBotSlot()) return false;

		const id = channel.id as string;
		// The hero is a per-client choice: the joining client asked for one in
		// its `join` message (or was handed it by the URL). A bad value falls
		// back to the default rather than failing the seat.
		const chosen = hero ?? DEFAULT_HERO;
		// Deduplicated against the room, exactly as a bot's name is. Two players
		// called `Wilson` on one scoreboard is indistinguishable from a scoring bug,
		// and it happens constantly — people pick the same handle, and two tabs on one
		// machine share the name remembered in `localStorage`.
		const name = uniqueName(
			sanitiseName(rawName, `Player${this.channelIds.length + 1}`),
			this.names,
		);
		this.channelIds.push(id);
		const team = this.nextTeam(false);
		const slot = this.newSlot(
			id,
			name,
			this.spawnFor(team),
			{ channel },
			team,
			isHeroId(chosen) ? chosen : DEFAULT_HERO,
		);
		slot.state.freezeTimer = this.roundFreezeMs;
		this.players.set(id, slot);
		if (this.creatorId === null) {
			this.creatorId = id;
			this.admins.add(id);
		}

		this.nextDirty = true;
		channel.join(this.id);
		channel.userData = { roomId: this.id, hero: slot.hero };

		// The unacknowledged window, redundantly: every copy after the first is
		// a hole the network made being filled. See `InputBundle`.
		//
		// Validated by `unpackInputs` — every field is rebuilt from a bitmask and
		// a finite number, so nothing a client sends reaches `tickPlayer` raw —
		// and budgeted, so a flood costs its sender its own inputs rather than
		// costing the room its tick.
		channel.on("inputs", (data: unknown) => {
			const player = this.players.get(id);
			if (!player || !player.link.admit(Date.now())) return;
			const inputs = unpackInputs(data);
			if (!inputs) return;
			player.link.packets++;
			for (const input of inputs) this.acceptInput(player, input);
		});

		// The Esc menu's hero select. A mid-match change is *queued*, not
		// applied: it takes effect on the fighter's next new life — the next
		// respawn (deathmatch) or the next round (team deathmatch) — so a switch
		// never lands while a fight is live. The kit is a snapshot field, so
		// every client rolls the change back and replays with the new weapons on
		// the snapshot that carries it. Because it always spends the meter and
		// the life's item charges (ultimates and items are unique per hero), the
		// spend happens at the moment the new life actually starts, not when the
		// button is pressed.
		channel.on("hero", (data: unknown) => {
			const player = this.players.get(id);
			const hero = (data as { hero?: unknown } | null)?.hero;
			if (!player || !isHeroId(hero)) return;
			if (hero === player.hero) {
				player.pendingHero = null;
				return;
			}
			// In the waiting room there is no life to protect: apply the pick now
			// so the lineup shows the hero the fighter will actually play.
			if (this.phase === "waiting") {
				player.pendingHero = hero;
				this.applyPendingHero(player);
				this.refillMagazine(player);
				this.broadcastRoster();
				return;
			}
			// Queue it for the next new life. A fresh pick overwrites an older
			// pending one — only the most recent request survives.
			player.pendingHero = hero;
			console.log(
				`[HERO] ${player.name} will switch to ${kitFor(hero).melee.label} / ${kitFor(hero).ranged.label} on the next life`,
			);
		});

		// Waiting-room identity: a player may change their name, pick a hero and
		// mark themselves ready before the host starts the match.
		channel.on("name", (data: unknown) => {
			const player = this.players.get(id);
			if (!player || this.phase !== "waiting") return;
			const raw = (data as { name?: unknown } | null)?.name;
			const clean = sanitiseName(raw, player.name);
			if (clean === player.name) return;
			const others = new Set(
				[...this.players.values()]
					.filter((p) => p.id !== id)
					.map((p) => p.name),
			);
			const next = uniqueName(clean, others);
			if (next === player.name) return;
			console.log(`[NAME] ${player.name} is now ${next}`);
			player.name = next;
			this.broadcastRoster();
		});

		channel.on("ready", (data: unknown) => {
			const player = this.players.get(id);
			if (!player || this.phase !== "waiting") return;
			const ready = (data as { ready?: unknown } | null)?.ready;
			if (typeof ready !== "boolean" || player.ready === ready) return;
			player.ready = ready;
			this.broadcastRoster();
		});

		// Host edits in the waiting room: the server validates, clamps and
		// broadcasts the resulting full config so every client agrees on the room.
		channel.on("room-config", (data: unknown) => {
			if (!this.isAdmin(id) || this.phase !== "waiting") return;
			const name = this.players.get(id)?.name ?? id;
			if (this.applyRoomConfig(data)) {
				console.log(`[CONFIG] applied by ${name}`);
				this.broadcastConfig();
			}
		});

		channel.on("start-match", () => {
			if (!this.isAdmin(id) || this.phase !== "waiting") return;
			this.startMatchFromWaiting(id);
		});

		// The training room's only client→server message. Registered on every
		// channel rather than only in training rooms, because a room learns it is
		// a training room from `join`, which has already been handled by the time
		// the client is in a position to configure anything.
		channel.on("training-config", (data: unknown) => {
			this.applyTrainingConfig(data as TrainingConfigMsg | null);
		});

		// The scoreboard's latency probe, echoed by the client.
		//
		// It rides this channel rather than an HTTP endpoint on purpose: this is
		// the exact path the fight's inputs and snapshots take, it is already
		// open, and a cross-origin fetch would pay CORS (a preflight for anything
		// that is not a simple request) to measure a *different* connection. One
		// tiny unreliable datagram each way per second, and nothing on the
		// snapshot. See `src/game/online/ping.ts`.
		channel.on("pong", (data: unknown) => {
			const player = this.players.get(id);
			const sentAt = (data as { t?: unknown } | null)?.t;
			if (!player || typeof sentAt !== "number") return;
			const rtt = rttFrom(Date.now(), sentAt);
			if (rtt !== null) addPingSample(player.pingSamples, rtt);
		});

		// Team switching: any player in a team room may move themselves. The
		// simulation carries `team` per fighter, so this is load-bearing for
		// friendly fire — the snapshot will carry the new side on its next tick.
		channel.on("team", (data: unknown) => {
			const p = this.players.get(id);
			if (!p || this.mode === "ffa") return;
			const raw = (data as { team?: unknown } | null)?.team;
			if (raw !== 0 && raw !== 1) return;
			this.switchTeam(id, raw as TeamId);
		});

		// Bot management: creator/admins may add or remove server bots mid-match.
		channel.on("bots", (data: unknown) => {
			if (!this.isAdmin(id)) return;
			const msg = data as { op?: unknown; team?: unknown } | null;
			const op = msg?.op;
			if (op === "add") {
				const teamRaw = msg?.team;
				let team: TeamId | null = null;
				if (teamRaw === 0 || teamRaw === 1) team = teamRaw as TeamId;
				if (!this.addBotOnTeam(team)) {
					channel.emit("bots-error", { reason: "full" }, RELIABLE);
				}
			} else if (op === "remove") {
				const teamRaw = msg?.team;
				let team: TeamId | null = null;
				if (teamRaw === 0 || teamRaw === 1) team = teamRaw as TeamId;
				if (!this.removeBotOnTeam(team)) {
					channel.emit("bots-error", { reason: "no-bots" }, RELIABLE);
				}
			}
		});

		// What the room plays next: admins choose or open a ballot, anybody votes.
		// `NextMatch` knows which is which.
		channel.on("next-match", (data: unknown) => {
			if (this.isTrainingRoom || !this.players.has(id)) return;
			const req = parseNextMatchRequest(data);
			if (req && this.next.handle(req, id, this.isAdmin(id)))
				this.nextDirty = true;
		});

		// Admin delegation: only the creator may grant or revoke.
		channel.on("admin", (data: unknown) => {
			if (id !== this.creatorId) return;
			const msg = data as { targetId?: unknown; admin?: unknown } | null;
			const targetId = msg?.targetId;
			const admin = msg?.admin;
			if (typeof targetId !== "string" || typeof admin !== "boolean") return;
			const target = this.players.get(targetId);
			if (!target || target.brain !== null || target.dummy !== null) return;
			if (admin) {
				this.admins.add(targetId);
				console.log(
					`[ADMIN] ${target.name} promoted by ${this.players.get(id)?.name}`,
				);
			} else {
				if (targetId === this.creatorId) return;
				this.admins.delete(targetId);
				console.log(
					`[ADMIN] ${target.name} demoted by ${this.players.get(id)?.name}`,
				);
			}
			this.broadcastRoster();
		});

		// Auto team balance: any admin may toggle on or off mid-match.
		channel.on("auto-balance", (data: unknown) => {
			if (!this.isAdmin(id) || this.mode === "ffa") return;
			const enabled = (data as { enabled?: unknown } | null)?.enabled;
			if (typeof enabled !== "boolean") return;
			if (this.autoBalance === enabled) return;
			this.autoBalance = enabled;
			console.log(
				`[TEAM] auto-balance ${enabled ? "on" : "off"} (by ${this.players.get(id)?.name ?? id})`,
			);
			if (enabled) this.applyAutoBalance();
			this.broadcastRoster();
		});

		channel.onDisconnect(() => {
			this.removePlayer(id);
			// A fill room stays at its target when a human leaves: bots are the
			// ballast for exactly this seat. Skip it once the last human is gone —
			// the server is about to reap the empty room anyway.
			if (this.humanCount > 0) {
				this.rebalanceBots(this.fillTarget);
				if (this.phase === "waiting") this.broadcastConfig();
			}
		});

		if (this.autoBalance) this.applyAutoBalance();
		this.broadcastRoster();
		return true;
	}

	/**
	 * Evict one bot so a human can sit down. Returns false if there was none.
	 *
	 * In a team match the bot comes off the **larger** side, because the human
	 * about to take the seat is assigned to the smaller one — evicting from
	 * either side at random would seat every arriving human on the same team as
	 * the bot that just left, and the room would drift 9v7.
	 */
	private freeBotSlot(): boolean {
		const bots = [...this.players.values()].filter((p) => p.brain !== null);
		const counts = teamCounts(this.members());
		const botCountFor = (t: number) =>
			bots.filter((b) => (b.team ?? 0) === t).length;
		const bot =
			this.mode !== "ffa"
				? [...bots].sort((a, b) => {
						if (this.autoBalance) {
							const bDiff = botCountFor(b.team ?? 0) - botCountFor(a.team ?? 0);
							if (bDiff !== 0) return bDiff;
						}
						return (counts[b.team ?? 0] ?? 0) - (counts[a.team ?? 0] ?? 0);
					})[0]
				: bots[0];
		if (!bot) return false;
		this.removePlayer(bot.id);
		console.log(`[MATCH] ${this.id}: bot ${bot.name} left to seat a human`);
		return true;
	}

	/**
	 * The hero a bot gets. Random by default so a busy room exercises every
	 * kit; `?botHero=` pins it for a probe.
	 */
	private botHeroFor(): HeroId {
		if (this.botHero !== null) return this.botHero;
		return (
			HERO_IDS[Math.floor(Math.random() * HERO_IDS.length)] ?? DEFAULT_HERO
		);
	}

	/**
	 * Fill a slot with a server-hosted bot.
	 *
	 * The bot is an ordinary player from the simulation's point of view — same
	 * state, same tickPlayer, same bullets, same scoreboard row. Only its input
	 * source differs, so a match against bots exercises the entire netcode path
	 * instead of bypassing it. That is what makes a room full of AI a real test.
	 */
	addBot(): boolean {
		return this.addBotOnTeam(null);
	}

	/**
	 * Make the room hold exactly `target` fighters, using bots as the ballast.
	 *
	 * Both directions, which is the part that matters. Filling up only was not
	 * enough: two humans joining a room asked for two fighters got three, because
	 * the bot seated for the first human was never asked to leave — so a test that
	 * wanted a clean duel silently measured a three-way fight.
	 *
	 * Humans are never evicted. A room with more humans than the target keeps all
	 * of them and simply has no bots.
	 */
	rebalanceBots(target: number): number {
		// Zero is a real target, not a missing one: it means "this room has no bots",
		// which is the default. Clamping it up to one would quietly seat a bot in
		// every humans-only room, which is the whole thing being fixed.
		const want = Math.max(0, Math.min(target, MAX_PLAYERS));
		let changed = 0;
		while (this.playerCount > want && this.freeBotSlot()) changed++;
		while (this.playerCount < want && this.addBot()) changed++;
		return changed;
	}

	/**
	 * Fill a slot with a scriptable training dummy instead of a bot.
	 *
	 * Deliberately the same shape as `addBot`: the dummy is an ordinary player to
	 * the simulation, and a training room is an ordinary online match. Everything
	 * a training session exercises — prediction, reconciliation, server-owned
	 * bullets, server-judged hits — is exercised exactly as it is in a real one,
	 * which is the entire reason the dummy is not on the client.
	 */
	addDummy(patch: TrainingConfigPatch = {}): boolean {
		if (this.isFull) return false;

		const id = `dummy-${++this.serverSeatSerial}`;
		const dummy = new TrainingDummy(patch);
		this.channelIds.push(id);
		this.players.set(
			id,
			this.newSlot(
				id,
				"Dummy",
				{ x: 668, y: START_Y, facing: -1 },
				{ dummy },
				null,
				// The dummy plays whatever hero the training config asks for —
				// practising the thrust against a *sword* dummy and the sword
				// against a *dagger* dummy are different drills.
				isHeroId(dummy.config.hero) ? dummy.config.hero : DEFAULT_HERO,
			),
		);
		// Place both fighters where the config asks before anyone sees a snapshot.
		this.resetPlayers(false);
		this.broadcastRoster();
		return true;
	}

	get hasBot(): boolean {
		return [...this.players.values()].some((p) => p.brain !== null);
	}

	get isTrainingRoom(): boolean {
		return this.dummySlot !== undefined;
	}

	private get dummySlot(): ConnectedPlayer | undefined {
		return [...this.players.values()].find((p) => p.dummy !== null);
	}

	private get trainingConfig(): TrainingConfig | null {
		return this.dummySlot?.dummy?.config ?? null;
	}

	/**
	 * Apply a live config change. **No reconnect**, by design: a menu that
	 * required one would be useless, and an agent that had to reconnect between
	 * scenarios could not run a battery.
	 */
	applyTrainingConfig(msg: TrainingConfigMsg | null) {
		const slot = this.dummySlot;
		const dummy = slot?.dummy;
		if (!dummy || !msg) return;

		if (msg.config) {
			dummy.configure(msg.config);
			// The dummy's hero can change live: the kit is read from the slot
			// every tick, so a `dummyHero` patch just swaps the weapons under
			// the same fighter. The meter is the old hero's — reset it.
			if (slot && isHeroId(dummy.config.hero)) {
				slot.hero = dummy.config.hero;
				slot.ult = Math.min(
					this.startUltCharge,
					ultCap(kitFor(slot.hero).ultimate),
				);
			}
		}
		if (msg.clearRecording) dummy.clearRecording();
		if (msg.reset) this.resetTraining();
		// Echo unconditionally: the client's promise is waiting on this, and a
		// no-op patch is still an answer.
		this.emitTrainingState(true);
	}

	/** Respawn both fighters, clear the arena, and zero every counter. */
	private resetTraining() {
		this.dummySlot?.dummy?.reset();
		for (const p of this.players.values()) p.stats = newStats();
		this.trainingElapsedMs = 0;
		this.resetPlayers();
	}

	private trainingState(): TrainingStateMsg | null {
		const slot = this.dummySlot;
		const dummy = slot?.dummy;
		if (!slot || !dummy) return null;

		const player = [...this.players.values()].find((p) => p.channel !== null);
		const stats = (p: ConnectedPlayer | undefined): TrainingFighterStats => ({
			...(p?.stats ?? newStats()),
			hp: p?.hp ?? 0,
		});

		return {
			config: dummy.config,
			status: dummy.status,
			dummy: {
				id: slot.id,
				hp: slot.hp,
				x: slot.state.x,
				y: slot.state.y,
				vx: slot.state.vx,
				vy: slot.state.vy,
				facing: slot.state.facing,
				meleeAction: slot.state.meleeAction,
				phase: meleePhase(slot.state),
				blocking: slot.state.blocking,
				stunned: slot.state.stunTimer > 0,
			},
			stats: { player: stats(player), dummy: stats(slot) },
			elapsedMs: Math.round(this.trainingElapsedMs),
		};
	}

	/**
	 * Send `training-state` when it has actually changed.
	 *
	 * Snapshot-adjacent, not per-tick. Position is deliberately outside the
	 * change signature — it is already in the snapshot, and including it would
	 * turn "on change" into "every broadcast" the moment the dummy walks.
	 */
	private emitTrainingState(force = false) {
		const state = this.trainingState();
		if (!state) return;

		const signature = JSON.stringify([state.config, state.status, state.stats]);
		if (!force && signature === this.trainingSignature) return;
		this.trainingSignature = signature;
		this.broadcastReliable("training-state", state);
	}

	/**
	 * Ask this player's input source what it wants to do this tick.
	 *
	 * One function for both sources on purpose. A bot and a dummy differ only in
	 * *what* decides; they read the same perception, produce the same `AIOutput`
	 * and travel down the same wire format, so there is no second pipeline to
	 * keep in step with the first.
	 */
	private scriptedInput(
		bot: ConnectedPlayer,
		dtMs: number,
		now: number,
	): PlayerInput {
		const foe = this.nearestFoe(bot);
		if (!foe) return idleInput();

		const perception = this.perceive(bot, foe);
		let out: AIOutput;
		if (bot.dummy) {
			// The player's input for *this* tick, which is why the human slot is
			// always consumed first: `mirror` and `record` are defined in terms of
			// what the player actually did, not what they did a tick ago.
			bot.dummy.observe(foe.tickInput, dtMs);
			out = bot.dummy.decide(perception, now, dtMs);
		} else if (bot.brain) {
			out = bot.brain.decide(perception, now, dtMs);
		} else {
			return idleInput();
		}

		return {
			seq: 0,
			left: out.moveLeft,
			right: out.moveRight,
			up: out.jump,
			attack: out.attack,
			block: out.block,
			uppercut: out.uppercut,
			swordStance: out.swordStance,
			face: out.face,
			dash: out.dash,
			ultimate: out.ultimate,
			item: out.item,
			aimAngle: out.aimAngle,
		};
	}

	/**
	 * The living opponent closest to `self`.
	 *
	 * `EnemyBrain` reasons about exactly one enemy, which was the whole world at
	 * two players. At sixteen, somebody has to choose which one — and "the nearest
	 * one still standing" is the choice that makes a bot fight whoever is actually
	 * threatening it rather than sprinting across the arena at a fixed rival.
	 *
	 * **This is the whole of how a bot knows about friendly fire.** The brain has
	 * no team concept and does not need one: it is only ever shown an enemy, so
	 * every decision it makes — approach, block, punish, shoot down a corridor —
	 * is already aimed at somebody it is allowed to hit. A teammate is not a
	 * target it declines; it is a fighter the brain is never told about.
	 */
	private nearestFoe(self: ConnectedPlayer): ConnectedPlayer | undefined {
		let best: ConnectedPlayer | undefined;
		let bestDist = Number.POSITIVE_INFINITY;
		for (const p of this.players.values()) {
			if (p === self || !p.alive) continue;
			if (!hostile(self.team, p.team)) continue;
			const dist = Math.hypot(
				p.state.x - self.state.x,
				p.state.y - self.state.y,
			);
			if (dist < bestDist) {
				bestDist = dist;
				best = p;
			}
		}
		return best;
	}

	/** Everything an input source is allowed to see, built from simulation state only. */
	private perceive(bot: ConnectedPlayer, foe: ConnectedPlayer): AIInput {
		const dx = foe.state.x - bot.state.x;
		const dy = foe.state.y - bot.state.y;

		// The whole room, split into sides. The brain reasons about one enemy at a
		// time for combat, but it needs *everyone* for the team game — how many
		// enemies there are, where a cluster is, whether an ally is being rushed —
		// and those facts are not derivable from the nearest enemy.
		const allies: AllyInfo[] = [];
		const foes: FoeInfo[] = [];
		for (const p of this.players.values()) {
			if (p.id === bot.id) continue;
			const d = Math.hypot(p.state.x - bot.state.x, p.state.y - bot.state.y);
			if (hostile(bot.team, p.team)) {
				if (p.alive) {
					// A fighter standing in its own side's smoke is invisible.
					// The smoke's concealment is a *per view* fact — this bot's
					// view — so it follows the same predicate the renderer's fade
					// uses, and a bot that cannot see a fighter does not aim at
					// its true position.
					const concealed = this.smokeClouds.some((c) =>
						smokeHidesFrom(
							c,
							p.id,
							p.team,
							bot.id,
							bot.team,
							p.state.x,
							p.state.y,
						),
					);
					foes.push({
						id: p.id,
						x: p.state.x,
						y: p.state.y,
						hp: p.hp,
						distance: d,
						concealed,
					});
				}
			} else {
				allies.push({
					id: p.id,
					x: p.state.x,
					y: p.state.y,
					hp: p.hp,
					alive: p.alive,
					distance: d,
					hero: p.hero,
				});
			}
		}

		const primaryConcealed =
			foes.find((f) => f.id === foe.id)?.concealed ?? false;

		return {
			playerX: foe.state.x,
			playerY: foe.state.y,
			selfX: bot.state.x,
			selfY: bot.state.y,
			distanceToPlayer: Math.hypot(dx, dy),
			// Facing lives in the simulation, not beside it. This read `foe.facingDir`
			// — a field removed when facing moved into `PlayerPosition` — so it was
			// silently `undefined`, and `undefined * n` is NaN. Every `playerFacesMe`
			// test was therefore false and the server's bots could never evade.
			// `server/` was outside `tsc` at the time, so nothing caught it.
			playerFacingDirection: foe.state.facing,
			touchingDown: bot.state.grounded,
			touchingLeft: bot.state.wallTouch === "left",
			touchingRight: bot.state.wallTouch === "right",
			hasLineOfSight:
				!primaryConcealed &&
				hasLineOfSight(
					bot.state.x,
					bot.state.y,
					foe.state.x,
					foe.state.y,
					24,
					this.world,
				),
			selfHP: bot.hp,
			enemyHP: foe.hp,
			enemyAction: foe.state.meleeAction,
			enemyPhase: meleePhase(foe.state),
			enemyBlocking: foe.state.blocking,
			enemyStunned: foe.state.stunTimer > 0,
			enemyPlunging: foe.state.plunging,
			enemyStuck: foe.state.plungeStuckTimer > 0,
			selfAction: bot.state.meleeAction,
			selfStunned: bot.state.stunTimer > 0,
			selfPlunging: bot.state.plunging,
			selfStuck: bot.state.plungeStuckTimer > 0,
			selfMassiveReady: bot.state.massiveReady,
			selfCharging: bot.state.chargeTimer > 0 || bot.state.massiveReady,
			selfId: bot.id,
			selfHero: bot.hero,
			enemyHero: foe.hero,
			enemyConcealed: primaryConcealed,
			enemyGrounded: foe.state.grounded,
			selfAirJumps: bot.state.airJumps,
			selfUltCharge: bot.ult,
			selfUltCap: ultCap(kitFor(bot.hero).ultimate),
			incomingFire: this.incomingFire(bot),
			enemyVX: foe.state.vx,
			enemyVY: foe.state.vy,
			selfTeam: bot.team,
			roundNumber: this.roundNumber,
			allies,
			foes,
			selfItemCharges: bot.itemCharges,
			// The magazine and the reserve, so a brain can tell a live gun from
			// a dry one. Both are per-life resources owned by the server; the
			// brain reads them exactly like a human reads the HUD.
			selfAmmo: bot.state.ammo,
			selfReserveRounds: bot.state.reserveRounds,
			// Hostile traps, pre-filtered by the same predicate the simulation
			// uses, so a bot can route around them without re-deriving a rule.
			traps: this.traps
				.filter((t) => t.ownerId !== bot.id && hostile(t.ownerTeam, bot.team))
				.map((t) => ({ x: t.x, y: t.y })),
			// The map's supply, so a dry bot knows where to resupply.
			packs: this.ammoPacks
				.filter((p) => p.available)
				.map((p) => ({ x: p.x, y: p.y })),
			fields: this.singularity
				? [
						{
							x: this.singularity.x,
							y: this.singularity.y,
							hostile: fieldAffects(this.singularity, bot.id, bot.team),
						},
					]
				: [],
			// The line, in a control match. Populated here and nowhere downstream,
			// so `characters/` never has to ask what mode it is in.
			control: this.controlInfoFor(bot),
			// Ibiriki: the resting axes on the floor (where to walk — anybody's,
			// because anybody's is his now), the curse on him, and his throw's
			// charge.
			looseAxes: this.axes
				.filter((a) => a.resting)
				.map((a) => ({ x: a.x, y: a.y })),
			selfRuptured: this.rupture?.victims.includes(bot.id) ?? false,
			ruptureActive: this.rupture !== null || this.pendingRupture !== null,
			selfThrowCharge: bot.state.throwChargeTimer,
			selfBerserk: isBerserk(bot.state),
		};
	}

	/**
	 * The five-point line as this bot sees it, or `null` in any other mode.
	 *
	 * Server-owned state, so the objective module is told where the line is
	 * rather than deriving it — and `capturable` is the same predicate the
	 * capture tick uses, so a bot walks to a point the server would actually
	 * accept.
	 */
	private controlInfoFor(bot: ConnectedPlayer): ControlInfo | null {
		if (this.mode !== "5cp" || bot.team === null) return null;
		const team = bot.team;
		const points = this.controlPoints.map((point, i) => {
			const pad = CONTROL_PADS[i];
			return {
				index: i,
				x: pad ? pad.x + pad.w / 2 : 0,
				y: pad ? pad.y + pad.h / 2 : 0,
				owner: point.owner,
				attacker: point.attacker,
				progress: point.progress,
				contested: point.contested,
				capturable: capturableBy(this.controlPoints, i, team),
				mine: point.owner === team,
			};
		});
		return { points };
	}

	/**
	 * Is a hostile round heading at this fighter right now?
	 *
	 * The read behind the guard's anti-spam play: a bullet fired by a foe
	 * travelling on a line that reaches the fighter's body within a generous
	 * corridor. The corridor is wide because the point is not to promise a hit
	 * (the server owns that) but to tell a bot "you are being shot at" so it
	 * can choose to eat the stream and farm the meter. Only the bot's own
	 * side's shots are ignored — a teammate's round is not a threat.
	 */
	private incomingFire(bot: ConnectedPlayer): boolean {
		const cx = bot.state.x + PLAYER_WIDTH / 2;
		const cy = bot.state.y + PLAYER_HEIGHT / 2;
		const CORRIDOR = 26;
		const REACH_AHEAD = 30;
		for (const b of this.bullets) {
			const owner = this.players.get(b.ownerId);
			if (!owner || owner === bot || !hostile(owner.team, bot.team)) continue;
			// The round must be moving toward the fighter's general line: its
			// velocity and the direction from the round to the fighter must not
			// point the same way (that would be a round already past them).
			const dx = cx - b.x;
			const dy = cy - b.y;
			if (dx * b.vx + dy * b.vy < 0) continue;
			const speed = Math.hypot(b.vx, b.vy);
			if (speed < 1) continue;
			// Distance from the round's line to the fighter's centre.
			const cross = Math.abs(b.vx * dy - b.vy * dx) / speed;
			if (cross > CORRIDOR) continue;
			// And it must be roughly ahead of the round, not behind it.
			const along = (dx * b.vx + dy * b.vy) / speed;
			if (along < -REACH_AHEAD) continue;
			return true;
		}
		return false;
	}

	private removePlayer(id: string) {
		const player = this.players.get(id);
		player?.channel?.leave();
		this.players.delete(id);
		this.channelIds = this.channelIds.filter((c) => c !== id);
		// Admin bookkeeping: leaving admins are removed, and a departing creator
		// passes the crown to the next human so the room never ends up admin-less.
		const wasCreator = id === this.creatorId;
		this.admins.delete(id);
		this.next.drop(id);
		if (player?.channel) this.nextDirty = true;
		if (wasCreator) {
			this.creatorId = null;
			for (const p of this.players.values()) {
				if (p.channel !== null) {
					this.creatorId = p.id;
					this.admins.add(p.id);
					console.log(`[ADMIN] creator left, new creator ${p.name}`);
					break;
				}
			}
		}
		// Bullets outlive their owner's slot otherwise, and one of them would
		// eventually be credited to an id nobody holds. Axes are bound to the
		// thrower's life, so a departing slot takes them off the floor too.
		this.bullets = this.bullets.filter((b) => b.ownerId !== id);
		this.axes = sweepAxesOf(this.axes, id);
		// Per-fighter hit latches are keyed by id: a room with 32-player churn
		// would otherwise keep the last sweep of every fighter that ever left.
		this.thrustSweepLatches.delete(id);
		this.dragonSweepLatches.delete(id);
		this.plungeCatches.delete(id);
		if (this.autoBalance && this.mode !== "ffa" && this.phase === "live") {
			this.applyAutoBalance();
		}
		this.broadcastRoster();
	}

	// =========================================================
	//  DEATHMATCH
	// =========================================================

	private scoreEntries(): ScoreEntry[] {
		return [...this.players.values()].map((p) => ({
			id: p.id,
			name: p.name,
			kills: p.kills,
			deaths: p.deaths,
			damage: p.stats.damageDealt,
			denies: p.denies,
			blocked: p.stats.damageBlocked,
			bot: p.brain !== null,
			team: p.team,
		}));
	}

	private matchStatus(): MatchStatus {
		return {
			phase: this.phase,
			elapsedMs: Math.round(this.matchElapsedMs),
			scoreLimit: this.scoreLimit,
			timeLimitMs: this.timeLimitMs,
			endReason: this.endReason,
			winnerId: this.winnerId,
			nextMatchInMs:
				this.phase === "over" ? Math.max(0, Math.round(this.overTimer)) : 0,
			mode: this.mode,
			teams: this.teamStatus(),
		};
	}

	/** The round scoreboard, or null in a free-for-all. */
	private teamStatus(): TeamStatus | null {
		if (this.mode === "ffa") return null;
		const members = this.members();
		return {
			scores: [...this.teamScores],
			alive: aliveCounts(members),
			seated: teamCounts(members),
			round: this.roundNumber,
			resetInMs:
				this.roundResetTimer > 0 ? Math.round(this.roundResetTimer) : 0,
			freezeMs: this.roundFreezeMs > 0 ? Math.round(this.roundFreezeMs) : 0,
			lastRoundWinner: this.lastRoundWinner,
			winnerTeam: this.winnerTeam,
			control:
				this.mode === "5cp"
					? controlStatus(
							this.controlPoints,
							this.controlOvertime,
							this.controlCaptures,
						)
					: null,
			autoBalance: this.autoBalance,
		};
	}

	/**
	 * Credit a kill and put the victim down.
	 *
	 * Death is expressed as an ordinary stun rather than a flag the simulation
	 * would have to learn about. That is not a shortcut: stun is already the one
	 * legitimate way a fighter's state changes without the client predicting it,
	 * it is already replayed correctly through reconciliation, and it already
	 * discards intent identically on both sides. A `dead` field in
	 * `PlayerPosition` would have needed all of that built again.
	 */
	private killPlayer(victim: ConnectedPlayer) {
		victim.alive = false;
		victim.deaths++;
		// Meaningless in a wipe-out round — nothing counts it down, because a
		// fighter stays down until their whole side does. Control points *does*
		// respawn individuals, and its delay is the comeback mechanic: the side
		// with fewer points gets bodies back sooner (TF2's respawn advantage),
		// asked here, at the moment of death, so it is a fact about the line the
		// fighter fell on. Still set in every mode, so a mode that ever mixed the
		// lifecycles would not read an uninitialised timer.
		const respawnDelay =
			this.mode === "5cp" && victim.team !== null
				? controlRespawnDelayMs(this.controlPoints, victim.team)
				: RESPAWN_DELAY_MS;
		victim.respawnTimer = respawnDelay;
		victim.hp = 0;
		victim.state.stunTimer = respawnDelay;
		victim.state.blocking = false;
		victim.state.meleeAction = "none";
		victim.state.meleeTimer = 0;
		victim.state.plunging = false;
		victim.state.plungeStuckTimer = 0;
		victim.state.throwChargeTimer = 0;
		victim.pendingThrowCharge = null;
		// Every axe names the life that threw it, and that life just ended. The
		// whole quiver leaves with him — flying, falling or resting. Otherwise
		// each death would leave three more free axes on the floor for whoever
		// respawns next, and the last Ibiriki standing would fight over a
		// stockpile nobody earned. The same rule the traps and smoke follow:
		// a new life does not inherit the last one's leftovers.
		this.axes = sweepAxesOf(this.axes, victim.id);
		// A dead victim is freed from the rupture.
		if (this.rupture) {
			this.rupture.victims = this.rupture.victims.filter(
				(v) => v !== victim.id,
			);
			this.ruptureTrack.delete(victim.id);
		}

		const killer =
			victim.lastHurtBy && victim.lastHurtBy !== victim.id
				? this.players.get(victim.lastHurtBy)
				: undefined;
		if (killer) {
			killer.kills++;
			// The kill bonus is a weapon's payment, and the ultimate is the one
			// weapon that does not pay: a hole that kills somebody fed nobody.
			if (!victim.lastHurtByUlt) {
				this.grantUlt(killer, ULT_CHARGE_PER_KILL);
			}
		}
		// The ultimate survives death — except the one death that is a deny.
		// Holding the button is the aim phase, the moment of maximum
		// commitment, and dying in it throws the whole meter away. The killer
		// gets the "DENY" splash; a fighter who dies holding with no killer to
		// credit (a fall, the arena) still loses the meter, they just deny
		// themselves in silence.
		if (victim.ultHeld) {
			victim.ult = 0;
			if (killer) {
				console.log(
					`[DENY] ${killer.name} denied ${victim.name}'s ultimate by killing them mid-hold`,
				);
				this.denies.push({
					denierId: killer.id,
					x: killer.state.x + PLAYER_WIDTH / 2,
					y: killer.state.y + PLAYER_HEIGHT / 2,
				});
				killer.denies++;
			}
		}
		// The highlight reel, before the credit fields are cleared: every question
		// the scoring asks is about state that is true *now* and about to stop
		// being — who dealt the last blow, with what, and how close they were to
		// losing the exchange themselves.
		//
		// Modifiers are emitted **before** the frag they describe, so they carry the
		// same chain multiplier it does rather than the next one's — see
		// `scorePlay`. Everything shares one timestamp, which is what makes them one
		// moment instead of six.
		if (killer) {
			const t = this.potgClockMs;
			const actor = { id: killer.id, name: killer.name };
			const target = { id: victim.id, name: victim.name };
			if (victim.lastHurtByUlt) {
				// Which ult it was is the killing blow's cause — hole, dragon or
				// blossom are the only non-paying damage in the room, so the
				// cause is one of the three whenever this branch runs. The
				// headline reads it; the score never does.
				const cause = victim.lastHurtCause;
				const ult =
					cause === "dragon" || cause === "blossom" || cause === "hole"
						? cause
						: undefined;
				this.potg.note(t, "ultimateKill", actor, target, undefined, ult);
			}
			if (
				killer.state.meleeAction === "slash3" ||
				killer.state.meleeAction === "massive" ||
				killer.state.meleeAction === "thrust" ||
				// A bomb kill: the killer is planted in the ground the blast just
				// made — the finisher of the sword game's heaviest move.
				killer.state.plungeStuckTimer > 0
			) {
				this.potg.note(t, "finisherKill", actor, target);
			}
			if (!victim.state.grounded) this.potg.note(t, "airKill", actor, target);
			if (killer.hp > 0 && killer.hp <= POTG_CLUTCH_HP) {
				this.potg.note(t, "clutchKill", actor, target);
			}
			// The frag that emptied a side. Asked here rather than where the round is
			// actually scored, because that happens on the next tick and by then
			// nothing knows whose blow did it.
			if (this.mode === "tdm" && roundResult(this.members())?.kind === "win") {
				this.potg.note(t, "wipeKill", actor, target);
			}
			if (victim.ultHeld) this.potg.note(t, "deny", actor, target);
			this.potg.note(t, "kill", actor, target);
		}

		// The kill feed's entry. Effects only, like the melee events: the frag
		// itself already travels in the score. Pushed before the credit fields
		// below are cleared, because `lastHurtCause` is about to stop being true.
		this.killEvents.push({
			killerId: killer?.id ?? null,
			victimId: victim.id,
			cause: victim.lastHurtCause ?? "bullet",
		});

		victim.lastHurtBy = null;
		victim.lastHurtByUlt = false;

		console.log(
			`[FRAG] ${killer?.name ?? "the arena"} killed ${victim.name} (${killer?.kills ?? 0})`,
		);
	}

	/** What dealt the damage, for the charge economy: the sword pays double. */
	private damage(
		victim: ConnectedPlayer,
		amount: number,
		sourceId: string,
		paysCharge = true,
		source: "melee" | "bullet" | "singularity" | "dragon" = "bullet",
		cause: KillCause = "bullet",
	) {
		if (!victim.alive || amount <= 0) return;
		// Scores are frozen once the podium is decided; the fight is allowed to
		// keep going, because freezing the simulation is what desyncs it.
		if (this.phase === "over") return;
		// **No friendly fire, at the one point every weapon passes through.** Each
		// of them already declines to hit a teammate at its own hitbox — a sword
		// swing passes through, a bullet flies on, the hole ignores them — and this
		// is the backstop that makes those three an optimisation rather than the
		// rule. A weapon added later cannot forget it.
		const from = this.players.get(sourceId);
		if (from && from !== victim && !hostile(from.team, victim.team)) return;

		// A berserk Ibiriki shrugs off a quarter of everything: the resistance
		// that lets the predator stay in the fight it smelled. Asked of the
		// state the passive produced, never of the hero.
		if (isBerserk(victim.state)) {
			amount = Math.max(1, Math.round(amount * BERSERK_DAMAGE_TAKEN));
		}
		victim.lastHurtBy = sourceId;
		// The means, beside the credit: the kill feed's icon is the weapon that
		// actually killed them, and "actually" is decided here at the one point
		// every weapon asks the same question.
		victim.lastHurtCause = cause;
		// The ultimate is the one weapon that does not feed the ultimate meter.
		// The hole is already a reward — a held enemy is a free window for
		// everyone else's weapons — and a caster whose own hole paid them charge
		// would never have to land a sword hit again. `lastHurtByUlt` carries the
		// distinction into the kill credit, so a hole that scores nobody either.
		victim.lastHurtByUlt = !paysCharge;
		victim.hp = Math.max(0, victim.hp - amount);
		victim.stats.damageTaken += amount;

		if (from && from !== victim) {
			from.stats.damageDealt += amount;
			// The Overwatch economy, in one line: charge is what you are paid for
			// participating. Paid here rather than in each weapon's code path so a
			// sword hit and a bullet agree per point — and a weapon added later
			// cannot forget to pay. The one weapon that does not pay passes
			// `paysCharge: false` and this line skips it.
			if (paysCharge) {
				// The sword pays double per point: it is the closer, riskier weapon
				// and this game's heart, so a melee fighter arms their ultimate
				// first. The multiplier is the whole of "slashes charge more than
				// shots", and it lives in the simulation beside the base rate. The
				// kit's and the room's own multipliers are `grantUlt`'s business.
				const rate =
					source === "melee"
						? ULT_CHARGE_PER_DAMAGE * ULT_CHARGE_MELEE_MULTIPLIER
						: ULT_CHARGE_PER_DAMAGE;
				this.grantUlt(from, amount * rate);
				// The reel's own economy rides the same gate: the ultimate is the
				// one weapon that feeds nothing — not the meter, not the highlight.
				// Banked in bursts so the tracker hears about a health bar's worth
				// of pressure at a time, never every bullet.
				from.potgBurst.damage += amount;
				if (from.potgBurst.damage >= POTG_DAMAGE_BURST) {
					this.potg.note(
						this.potgClockMs,
						"damageDealt",
						{ id: from.id, name: from.name },
						{ id: victim.id, name: victim.name },
						from.potgBurst.damage,
					);
					from.potgBurst.damage = 0;
				}
			}
		}

		if (victim.hp <= 0) this.killPlayer(victim);
	}

	private tickRespawns(dt: number) {
		for (const player of this.players.values()) {
			if (player.alive) continue;
			player.respawnTimer -= dt * MS_PER_SECOND;
			if (player.respawnTimer > 0) continue;
			this.respawn(player);
		}
	}

	/**
	 * Fold a queued hero change into a fighter at the start of a new life.
	 *
	 * Called from `respawn` (deathmatch) and `resetPlayers` (the team round
	 * boundary) — the two places a new life actually begins. Does nothing when
	 * nothing is pending. The switch spends the old kit's ultimate meter and
	 * item charges *now*, exactly as an immediate change always did, but only
	 * once the new kit is real — so a mid-fight pick never costs the meter or
	 * the charges a fighter is still holding.
	 */
	private applyPendingHero(player: ConnectedPlayer) {
		const hero = player.pendingHero;
		if (!hero || hero === player.hero) {
			player.pendingHero = null;
			return;
		}
		player.hero = hero;
		player.pendingHero = null;
		// Only ever applied to a fresh life, so the new body arrives whole.
		player.hp = HEROES[hero].maxHp;
		// A different hero, a different ultimate: the meter is the old one's.
		player.ult = Math.min(this.startUltCharge, ultCap(kitFor(hero).ultimate));
		player.ultHeld = false;
		// And a different melee weapon: cancel the move that belonged to the
		// old one, and any charge a sword was building.
		player.state.meleeAction = "none";
		player.state.meleeTimer = 0;
		player.state.hitLatch = false;
		player.state.blocking = false;
		player.state.chargeTimer = 0;
		player.state.massiveReady = false;
		player.state.parryMassiveTimer = 0;
		// A different item: the new kit's charges are the new kit's. The traps
		// the old hero left on the floor stay for whoever placed them — a hero
		// who leaves their traps behind is their own fault, but the charges
		// cannot travel across kits. The caller refills the magazine against
		// the (now new) hero, so no refill happens here.
		player.itemCharges = kitFor(hero).item.maxCharges;
		player.itemHeld = false;
		// The old kit's axes stay where they stuck, like any trap it left on the
		// floor: they are ground now, and whoever carries axes can claim them.
		// The new kit's hand refills with the new kit's charges below.
		player.pendingThrowCharge = null;
		console.log(
			`[HERO] ${player.name} is now ${kitFor(hero).melee.label} / ${kitFor(hero).ranged.label}`,
		);
	}

	/**
	 * Put one fighter back in the arena.
	 *
	 * Announced, never inferred — the same rule the round reset follows. The
	 * message races the snapshot that carries the respawned state, so a client
	 * must also treat a correction past the teleport threshold as a discontinuity;
	 * the announcement is what lets it drop this fighter's rollback history
	 * immediately rather than a frame late.
	 */
	private respawn(player: ConnectedPlayer) {
		// A hero change queued in the Esc menu lands here: a respawn is a new
		// life, and the new life plays the new hero. The spend (meter, item
		// charges) happens now, at the moment the new kit actually starts.
		this.applyPendingHero(player);
		const occupied = this.occupiedPoints().filter(
			(p) => p.x !== player.state.x || p.y !== player.state.y,
		);
		const spawn =
			player.team === null
				? pickSpawn(occupied, this.world)
				: this.teamSpawn(player.team, occupied);
		player.state = createPlayerState(spawn.x, spawn.y, spawn.facing);
		player.hp = HEROES[player.hero].maxHp;
		player.alive = true;
		player.respawnTimer = 0;
		player.lastHurtBy = null;
		player.lastHurtCause = "bullet";
		this.discardQueue(player);
		player.pendingInput = null;
		player.tickInput = null;
		player.simulatedIntent = null;
		// Charge is *not* reset here — an ultimate survives death, deliberately.
		// The floor only applies in a room that asked for one (`?ultCharge=N`),
		// where it is there so a probe or a practising player gets more than one
		// throw per run.
		player.ult = Math.min(
			Math.max(player.ult, this.startUltCharge),
			ultCap(kitFor(player.hero).ultimate),
		);
		// Items, though, are a per-life resource: dying is the price of the
		// second grenade, so a respawn grants the full kit again — and takes
		// the dead fighter's traps off the floor with them, so a player cannot
		// stack a fresh three on top of the three that just got them killed.
		player.itemCharges = kitFor(player.hero).item.maxCharges;
		player.itemHeld = false;
		this.refillMagazine(player);
		this.traps = this.traps.filter((t) => t.ownerId !== player.id);
		// A throw in flight leaves with the thrower too: the canister is part of
		// the life that spent the charge, and a dead fighter's arc landing a
		// fresh mine after the respawn would be the same stacking the floor
		// rule exists to stop.
		this.trapCanisters = this.trapCanisters.filter(
			(c) => c.ownerId !== player.id,
		);
		// The dead fighter's clouds leave the floor with them, exactly like
		// their traps: a respawn is a new life, and a new life does not stack
		// yesterday's concealment on top of today's two charges.
		this.smokeClouds = this.smokeClouds.filter((c) => c.ownerId !== player.id);
		// A dead blossom caster is not a spinning one: the storm leaves with
		// whoever was spinning, whether they respawn or stay dead.
		if (this.blossom?.ownerId === player.id) this.blossom = null;
		// The reel's burst buckets, though, are a life's worth of pressure: a
		// play is a run of moments, and the moment ended at death.
		player.potgBurst = { damage: 0, absorbed: 0 };
		this.broadcast("respawn", { id: player.id, t: Date.now() });
	}

	/**
	 * Bank damage the sword guard turned away, and hand the reel a burst of
	 * `damageAbsorbed` once a health bar's worth has piled up.
	 *
	 * The defender is the *actor* of the event — it is their play — and the
	 * attacker whose hit was stopped rides in the victim slot, so the card can
	 * say whose blows were turned. Deliberately the cheapest thing the reel
	 * scores: blocking well is true but reads as nothing on a screen, so it may
	 * colour a play that was already won and must almost never win one that was
	 * not.
	 */
	private absorbPotg(
		defender: ConnectedPlayer,
		amount: number,
		attacker: { id: string; name: string } | null,
	) {
		if (amount <= 0) return;
		// The scoreboard's BLOCKED column, counted at the one chokepoint every
		// guard-turn passes through — a melee block and a bullet block must not
		// disagree about what blocking is worth.
		defender.stats.damageBlocked += amount;
		defender.potgBurst.absorbed += amount;
		if (defender.potgBurst.absorbed < POTG_ABSORB_BURST) return;
		this.potg.note(
			this.potgClockMs,
			"damageAbsorbed",
			{ id: defender.id, name: defender.name },
			{ id: attacker?.id ?? "", name: attacker?.name ?? "" },
			defender.potgBurst.absorbed,
		);
		defender.potgBurst.absorbed = 0;
	}

	private tickMatchClock(dt: number) {
		if (this.phase === "waiting") return;
		if (this.phase === "over") {
			this.overTimer -= dt * MS_PER_SECOND;
			if (this.overTimer <= 0) this.restartMatch();
			return;
		}

		// The match clock measures *fighting*, not the room being open. Fifteen
		// rounds of freezetime and cooldown is two and a half minutes of a
		// five-minute match, so counting them would mean the timer decided almost
		// every team match — and a countdown that ate your clock would punish the
		// mode's own pacing.
		//
		// **Overtime holds the clock, and that is not a figure of speech.** A
		// clock that kept running through overtime would make the 60s capture
		// bonus a subtraction from an already-overshot number: a long push would
		// buy nothing, and a completed capture could leave `elapsed` still past
		// the limit — awarding the round a second time on the whistle. The clock
		// stops while `controlOvertime`, and `creditCapture` restarts it a full
		// minute below the limit.
		//
		// **The clock is paused, the win condition is not.** Returning early here
		// instead cost a whole extra round: the deciding wipe set the cooldown, the
		// score went unchecked for five seconds, and by the time it was read the
		// arena had already reset and started a round nobody was playing.
		const paused =
			this.mode !== "ffa" &&
			(this.roundFreezeMs > 0 ||
				this.roundResetTimer > 0 ||
				this.controlOvertime);
		if (!paused) this.matchElapsedMs += dt * MS_PER_SECOND;

		const reason =
			this.mode === "tdm"
				? this.teamMatchEnd()
				: this.mode === "5cp"
					? this.controlMatchEnd()
					: matchEndReason(
							this.scoreEntries(),
							this.matchElapsedMs,
							this.scoreLimit,
							this.timeLimitMs,
						);
		if (reason) this.endMatch(reason);
	}

	/**
	 * Has a control match ended?
	 *
	 * Rounds first, the clock second — and the clock is the interesting one. A
	 * clock that runs out while a capture is in progress does **not** end
	 * anything: it stops and declares overtime, and the push that was underway
	 * gets to finish. Only when the last bar has reverted to empty does time run
	 * out for real; nothing in progress at all means the round is decided on
	 * points held, and then the match on rounds won.
	 */
	private controlMatchEnd(): MatchEndReason {
		if (teamMatchWinner(this.teamScores, this.scoreLimit) !== null) {
			return "score";
		}
		const outcome = controlClockOutcome(
			this.controlPoints,
			this.matchElapsedMs,
			this.timeLimitMs,
			this.controlOvertime,
		);
		if (outcome === "none") return null;
		if (outcome === "overtime") {
			this.controlOvertime = true;
			console.log(
				`[CP] ${this.id}: overtime — round ${this.roundNumber} still being taken`,
			);
			this.broadcastReliable("control-overtime", { round: this.roundNumber });
			return null;
		}
		// The whistle, at last: with nothing in progress — or after overtime's
		// push fully reverted — the round is decided on points held, and the
		// match on the round it just decided. A capture that completed in
		// overtime paid its minute back already (`creditCapture`), so reaching
		// here in overtime means every bar is empty and it is genuinely over.
		this.awardControlRound(controlTiebreak(this.controlPoints), "time");
		return "time";
	}

	/**
	 * Has a team deathmatch ended?
	 *
	 * Rounds, not frags — a fighter with thirty kills has won nothing if their
	 * side never took a round. Score before time, exactly as `matchEndReason`
	 * does it, so a round won on the final second reads as a won match.
	 */
	private teamMatchEnd(): MatchEndReason {
		if (teamMatchWinner(this.teamScores, this.scoreLimit) !== null) {
			return "score";
		}
		return this.matchElapsedMs >= this.timeLimitMs ? "time" : null;
	}

	private endMatch(reason: MatchEndReason) {
		const standings = this.scoreEntries();
		const winner = matchWinner(standings);
		this.phase = "over";
		this.endReason = reason;
		this.winnerId = winner?.id ?? null;
		this.overTimer = MATCH_OVER_LINGER_MS;
		// The side that took it: the one at the limit, or whoever is ahead when the
		// clock runs out. `null` is a genuine draw, which only a timed match can
		// produce and which the podium says out loud rather than inventing a winner.
		this.winnerTeam =
			this.mode === "ffa"
				? null
				: (teamMatchWinner(this.teamScores, this.scoreLimit) ??
					teamAhead(this.teamScores));

		if (this.mode !== "ffa") {
			// The MVP is the side's most valuable fighter by weighted whole-match
			// stats, not necessarily the frags leader — the same `mvpOf` the client
			// uses, so the log and the ceremony cannot disagree.
			const mvp = mvpOf(standings);
			console.log(
				`[MATCH] ${this.id} over by ${reason}: ${teamName(this.winnerTeam) || "nobody"} wins ${this.teamScores.join("-")} (MVP ${mvp?.name ?? "nobody"})`,
			);
		} else {
			console.log(
				`[MATCH] ${this.id} over by ${reason}: ${winner?.name ?? "nobody"} wins with ${winner?.kills ?? 0}`,
			);
		}
		// Play of the Game, decided **before** the podium is announced and sent
		// first, because that is the order it is watched in: the reel, then the
		// standings. It is a separate message rather than a field on `match-over`
		// for the same reason the clip is fetched rather than pushed — a room where
		// nobody scored has no play, and a podium that carried an empty one would
		// have to say so.
		const potg = this.potg.finish();
		if (potg) {
			console.log(
				`[POTG] ${this.id}: ${potg.protagonistName} — ${potg.headline} (${potg.score}, clip ${potg.hasClip ? "cut" : "lost"})`,
			);
			this.broadcastReliable("potg", potg);
		}

		// The full standings, once, with names attached. The scoreboard rebuilds
		// this from the snapshot every frame; the podium is a one-shot announcement
		// and should not depend on a client having kept up.
		this.broadcastReliable("match-over", {
			reason,
			winnerId: this.winnerId,
			standings,
			winnerTeam: this.winnerTeam,
			...(this.mode === "ffa" ? {} : { teamScores: [...this.teamScores] }),
		});
	}

	/**
	 * The wipe-out round: a side is out when its last fighter falls.
	 *
	 * **This replaces individual respawns entirely** in a team match. A dead
	 * fighter stays dead, which is what makes the last member of a side worth
	 * watching — everyone else on their team is watching them too. The reward is a
	 * round, the whole arena resets, and the score is the number of times a side
	 * has been wiped out.
	 *
	 * Scored from `roundResult`, a pure function of who is alive, so the server
	 * and a test agree on what "wiped" means. Both sides gone on the same tick is
	 * a draw and scores nobody — a black hole makes that perfectly possible.
	 */
	private tickTeamRound(dt: number) {
		// Freezetime. Nobody can act — every fighter's own `freezeTimer` is doing
		// that inside `tickPlayer` — so there is nothing to score and no round to
		// end until it runs out.
		if (this.roundFreezeMs > 0) {
			this.roundFreezeMs = Math.max(0, this.roundFreezeMs - dt * MS_PER_SECOND);
			if (this.roundFreezeMs === 0) {
				console.log(`[ROUND] ${this.id}: round ${this.roundNumber} live`);
				// Announced, so the banner lands at the same moment on every client
				// rather than each one racing its own copy of the countdown to zero.
				this.broadcastReliable("round-live", { round: this.roundNumber });
			}
			return;
		}

		if (this.roundResetTimer > 0) {
			this.roundResetTimer -= dt * MS_PER_SECOND;
			if (this.roundResetTimer <= 0) {
				this.roundResetTimer = -1;
				// Only if the match is still running. A wipe that decided the match
				// must leave the arena as it stands — otherwise the podium goes up
				// over a freshly respawned round nobody is playing, and the scoreboard
				// counts a round that was never fought.
				if (this.phase === "live") {
					this.roundNumber++;
					this.resetPlayers();
				}
			}
			return;
		}

		const result = roundResult(this.members());
		if (result === null) return;

		this.roundResetTimer = ROUND_RESET_DELAY_MS;
		if (result.kind === "draw") {
			this.lastRoundWinner = null;
			console.log(`[ROUND] ${this.id}: round ${this.roundNumber} drawn`);
		} else {
			this.lastRoundWinner = result.team;
			this.teamScores[result.team] = (this.teamScores[result.team] ?? 0) + 1;
			console.log(
				`[ROUND] ${this.id}: ${teamName(result.team)} takes round ${this.roundNumber} (${this.teamScores.join("-")})`,
			);
		}
		// Announced rather than inferred, like every other discontinuity. The
		// snapshot carries the same numbers, so a lost datagram costs a banner and
		// never the score.
		this.broadcastReliable("round-won", {
			team: result.kind === "win" ? result.team : null,
			round: this.roundNumber,
			scores: [...this.teamScores],
			resetInMs: ROUND_RESET_DELAY_MS,
		});
	}

	/**
	 * The control round: the same freeze → fight → cooldown shape as TDM, but a
	 * different ending and a different life.
	 *
	 * - **Individuals respawn.** Control points has no wipe-out: a wipe is a push
	 *   the enemy paid for with bodies, not a round. The delay is the coming-back
	 *   side's advantage, decided at the moment of death.
	 * - **The round ends when a side holds the enemy's last point**, and the whole
	 *   line resets for the next one.
	 * - The clock is not checked here; `tickMatchClock` owns it, so the overtime
	 *   rules live in one place.
	 */
	private tickControlRound(dt: number) {
		// The ceremony owns the arena from the moment the match is decided. Without
		// this a five-point line keeps being captured under the replay.
		if (this.phase === "over") return;

		if (this.roundFreezeMs > 0) {
			this.roundFreezeMs = Math.max(0, this.roundFreezeMs - dt * MS_PER_SECOND);
			if (this.roundFreezeMs === 0) {
				console.log(`[ROUND] ${this.id}: round ${this.roundNumber} live`);
				this.broadcastReliable("round-live", { round: this.roundNumber });
			}
			return;
		}

		if (this.roundResetTimer > 0) {
			this.roundResetTimer -= dt * MS_PER_SECOND;
			if (this.roundResetTimer <= 0) {
				this.roundResetTimer = -1;
				if (this.phase === "live") {
					this.roundNumber++;
					this.resetPlayers();
				}
			}
			return;
		}

		// Capture first, then respawn: a fighter coming back on the tick a point
		// falls should arrive on the *new* front line, not the one that stood a
		// tick ago.
		this.tickControlCaptures(dt);
		this.tickRespawns(dt);

		const winner = controlRoundWinner(this.controlPoints);
		if (winner !== null) this.awardControlRound(winner, "capture");
	}

	/**
	 * Who is standing on what, and what that does to the line.
	 *
	 * Presence is read from the simulation — a living fighter's body centre
	 * inside a pad's rectangle — and the pads come from the map, so the drawn pad
	 * and the capture zone cannot disagree. Nothing here writes to a fighter:
	 * the capture tick reads the simulation and writes only control state.
	 */
	private tickControlCaptures(dt: number) {
		const present: number[][] = [
			new Array<number>(this.controlPoints.length).fill(0),
			new Array<number>(this.controlPoints.length).fill(0),
		];
		for (const player of this.players.values()) {
			if (!player.alive || player.team === null) continue;
			const row = present[player.team];
			if (!row) continue;
			this.controlPoints.forEach((_, i) => {
				const pad = CONTROL_PADS[i];
				if (
					pad &&
					onPad(
						pad,
						player.state.x,
						player.state.y,
						PLAYER_WIDTH,
						PLAYER_HEIGHT,
					)
				) {
					row[i] = (row[i] ?? 0) + 1;
				}
			});
		}
		const events = stepControlPoints(
			this.controlPoints,
			present,
			dt * MS_PER_SECOND,
			this.controlOvertime,
			this.captureMs,
		);
		for (const event of events) this.creditCapture(event);
	}

	/**
	 * A point changed hands.
	 *
	 * **A capture during overtime is what overtime exists for**: it pays the
	 * round's time back and the match resumes. That is why the check is here and
	 * not at the round end — every completed capture during the held clock buys
	 * the round another minute, whether or not it was the last point.
	 */
	private creditCapture(event: CaptureEvent) {
		this.controlCaptures++;
		if (this.controlOvertime) {
			// The clock was held at the limit for the whole overtime; the bonus
			// is a fresh minute measured *from the limit*, not a subtraction from
			// an overshot clock. Relative subtraction let a long overtime eat its
			// own payback and left `elapsed` still past the limit, which awarded
			// the round again on the next tick.
			this.matchElapsedMs = overtimeBonusElapsed(this.timeLimitMs);
			this.controlOvertime = false;
			console.log(
				`[CP] ${this.id}: point ${event.point} taken in overtime — clock paid back`,
			);
		}
		console.log(
			`[CP] ${this.id}: ${teamName(event.team)} takes point ${event.point}${event.last ? " (LAST — round)" : ""}`,
		);
		this.broadcastReliable("control-captured", {
			point: event.point,
			team: event.team,
			fromNeutral: event.fromNeutral,
			last: event.last,
		});
	}

	/**
	 * Score a round and start the cooldown.
	 *
	 * `via` is a capture or the whistle. A capture is announced — the room reacts
	 * to it; a whistle-awarded round ends the match on the same tick, and the
	 * victory card is its announcement.
	 */
	private awardControlRound(team: TeamId | null, via: "capture" | "time") {
		this.lastRoundWinner = team;
		if (team === null) {
			console.log(`[CP] ${this.id}: round ${this.roundNumber} drawn on points`);
		} else {
			this.teamScores[team] = (this.teamScores[team] ?? 0) + 1;
			console.log(
				`[CP] ${this.id}: ${teamName(team)} takes round ${this.roundNumber} by ${via} (${this.teamScores.join("-")})`,
			);
		}
		this.roundResetTimer = ROUND_RESET_DELAY_MS;
		if (via === "capture") {
			this.broadcastReliable("round-won", {
				team,
				round: this.roundNumber,
				scores: [...this.teamScores],
				resetInMs: ROUND_RESET_DELAY_MS,
			});
		}
	}

	private restartMatch() {
		this.changeMatch();
		for (const player of this.players.values()) {
			player.kills = 0;
			player.deaths = 0;
			player.stats = newStats();
			// A new match starts everybody at zero. Charge survives a death but not a
			// scoreboard wipe — carrying one over would hand the previous match's
			// winner an ultimate before the new one has begun.
			player.ult = Math.min(
				this.startUltCharge,
				ultCap(kitFor(player.hero).ultimate),
			);
			player.ultHeld = false;
			player.ultAimAngle = 0;
			player.itemHeld = false;
			// A fresh personality per match, so sixteen bots do not replay the same
			// fight every five minutes.
			if (player.brain)
				player.brain = new EnemyBrain(botConfig(), this.world, player.hero);
		}
		this.phase = "live";
		this.matchElapsedMs = 0;
		this.endReason = null;
		this.winnerId = null;
		this.overTimer = 0;
		// The round score is the match score in TDM, so it is wiped with everything
		// else — carrying it over would start a new match at 14-13.
		this.teamScores = [0, 0];
		this.roundNumber = 1;
		this.roundResetTimer = -1;
		this.roundFreezeMs = this.mode === "ffa" ? 0 : this.freezeTimeMs;
		this.lastRoundWinner = null;
		this.winnerTeam = null;
		// A new match starts on a fresh line, and the captures counter is a
		// match's, not a room's.
		this.controlCaptures = 0;
		this.controlOvertime = false;
		this.controlPoints = initialControlPoints();
		// The reel belongs to the match that produced it. A new one starts with an
		// empty buffer, or the first thirty seconds of it would be footage of a
		// fight that is already on the scoreboard of nobody.
		this.potg.reset();
		console.log(`[MATCH] ${this.id}: new match`);
		this.resetPlayers();
	}

	// =========================================================
	//  SNAPSHOT
	// =========================================================

	get snapshot(): GameSnapshot {
		const playerArr: SnapshotPlayer[] = [];
		for (const p of this.players.values()) {
			playerArr.push({
				id: p.id,
				hp: p.hp,
				lastSeq: p.lastSeq,
				// The input cushion its client steers its clock on. Not while a
				// cinematic's parked backlog drains: that depth is the freeze,
				// not the client running fast.
				...(Number.isFinite(p.cushion) && this.cinematicGraceMs <= 0
					? { q: p.cushion }
					: {}),
				// Packed rather than sent as an object: sixteen verbatim
				// `PlayerPosition` objects is ~6KB a snapshot, which is both a lot of
				// bandwidth and a datagram nobody's MTU wants. See `online/wire.ts`.
				state: packState(p.state),
				input: p.simulatedIntent ? packIntent(p.simulatedIntent) : null,
				kills: p.kills,
				deaths: p.deaths,
				damage: p.stats.damageDealt,
				denies: p.denies,
				blocked: p.stats.damageBlocked,
				alive: p.alive,
				// Beside `hp` rather than in the roster: teams are an argument to the
				// client's own `tickPlayer` — see `SnapshotPlayer`.
				team: p.team,
				// The hero rides the snapshot for the same reason the team does:
				// it is an argument to the client's `tickPlayer`.
				hero: p.hero,
				// Rounded: the HUD draws a bar, and a fractional trickle would make
				// every snapshot differ in a digit nobody can see.
				ult: Math.round(p.ult),
				// Presentation only: the rifle in a remote's hands follows it.
				aim: Math.round(p.aim * AIM_WIRE_STEPS) / AIM_WIRE_STEPS,
				// Charges are whole numbers by construction — each use spends one.
				itemCharges: p.itemCharges,
			});
		}
		const cinematic: SnapshotCinematic | null = this.cinematic
			? {
					casterId: this.cinematic.casterId,
					remainingMs: Math.max(0, Math.round(this.cinematic.msLeft)),
					totalMs: ULT_CINEMATIC_MS,
				}
			: null;
		return {
			t: Date.now(),
			tick: this.tickCount,
			players: playerArr,
			// Projectiles are drawn, never simulated, by a client — dead-reckoned
			// from first sight — so they travel to a tenth of a pixel. Sixteen
			// decimal places of a bullet's position was a fifth of a snapshot.
			bullets: this.bullets.map((b) => ({
				id: b.id,
				ownerId: b.ownerId,
				x: tenth(b.x),
				y: tenth(b.y),
				vx: tenth(b.vx),
				vy: tenth(b.vy),
				pellet: b.pellet ?? false,
			})),
			melee: this.meleeEvents.slice(),
			denies: this.denies.slice(),
			kills: this.killEvents.slice(),
			match: this.matchStatus(),
			grenades: this.grenades.map((g) => ({
				id: g.id,
				ownerId: g.ownerId,
				ownerTeam: g.ownerTeam,
				x: tenth(g.x),
				y: tenth(g.y),
				vx: tenth(g.vx),
				vy: tenth(g.vy),
			})),
			// Sent in full every snapshot rather than announced once. It is what every
			// client feeds into `tickPlayer`, so a lost datagram must never be able to
			// leave one pulling fighters into a hole that has closed.
			singularity: this.singularity ? { ...this.singularity } : null,
			// The storm, in full for the same reason: the renderer draws the ring
			// from this and the channel (which the client already predicts) agrees
			// with it.
			blossom: this.blossom ? { ...this.blossom } : null,
			cinematic,
			axes: this.axes.map(packAxe),
			rupture: this.rupture
				? {
						id: this.rupture.id,
						ownerId: this.rupture.ownerId,
						ownerTeam: this.rupture.ownerTeam,
						remainingMs: Math.max(0, Math.round(this.rupture.remainingMs)),
						totalMs: RUPTURE_DURATION_MS,
						victims: this.rupture.victims.slice(),
					}
				: null,
			axeHits: this.axeHits.slice(),
			// Traps are fed into `tickPlayer` the same way the singularity is, so
			// they travel in full every snapshot too. The canisters in flight
			// dead-reckon like bullets — position and velocity, anchored by the
			// client on first sight.
			traps: this.traps.map((t) => ({ ...t })),
			trapCanisters: this.trapCanisters.map((c) => ({
				...c,
				x: tenth(c.x),
				y: tenth(c.y),
				vx: tenth(c.vx),
				vy: tenth(c.vy),
			})),
			heGrenades: this.heGrenades.map((g) => ({
				id: g.id,
				ownerId: g.ownerId,
				ownerTeam: g.ownerTeam,
				x: tenth(g.x),
				y: tenth(g.y),
				vx: tenth(g.vx),
				vy: tenth(g.vy),
			})),
			// Smoke canisters dead-reckon like bullets; the clouds travel in full
			// every snapshot because the concealment is re-derived from the list.
			smokeGrenades: this.smokeGrenades.map((g) => ({
				id: g.id,
				ownerId: g.ownerId,
				ownerTeam: g.ownerTeam,
				x: tenth(g.x),
				y: tenth(g.y),
				vx: tenth(g.vx),
				vy: tenth(g.vy),
			})),
			smokeClouds: this.smokeClouds.map((c) => ({ ...c })),
			// The map's supply: only the packs that are there, in full every
			// snapshot — a client that loses one datagram still draws the same
			// floor on the next.
			ammoPacks: this.ammoPacks
				.filter((p) => p.available)
				.map((p) => ({ id: p.id, x: p.x, y: p.y })),
			// One-shot effects, drained every snapshot like `melee` and `denies`.
			ammoPickups: this.ammoPickups.slice(),
			explosions: this.explosions.slice(),
			rooted: this.rootedEvents.slice(),
			blockedBullets: this.blockedBullets.slice(),
		};
	}

	private roster(): RosterMsg {
		return {
			players: [...this.players.values()].map((p) => ({
				id: p.id,
				name: p.name,
				bot: p.brain !== null,
				team: p.team,
				admin: this.admins.has(p.id),
				creator: this.creatorId === p.id,
				hero: p.hero,
				...(this.phase === "waiting" ? { ready: p.ready } : {}),
			})),
		};
	}

	private broadcastRoster() {
		this.rosterAccumulator = 0;
		this.broadcast("roster", this.roster());
	}

	/**
	 * Ask every human to echo a timestamp.
	 *
	 * Bots and the training dummy have no channel, so they are skipped — the
	 * scoreboard draws a dash for them instead of inventing a latency. The same
	 * `t` goes to everybody: the server's clock is the only one involved, and a
	 * client cannot move the number by lying about its own time.
	 */
	private probeLatency() {
		const t = Date.now();
		for (const player of this.players.values()) {
			player.channel?.emit("ping", { t });
		}
	}

	/**
	 * Say the latest median round trips, once a second.
	 *
	 * Its own message rather than a `SnapshotPlayer` field: a ping is
	 * presentation, it changes once a second, and sixteen of them at 20Hz would
	 * spend twenty times the bandwidth on a number the scoreboard cannot read
	 * that fast. Nothing simulates with it, so a dropped summary costs a stale
	 * column for one second and no game state at all.
	 */
	private broadcastPings() {
		const pings: Record<string, number> = {};
		for (const player of this.players.values()) {
			if (player.channel === null) continue;
			const ping = medianPing(player.pingSamples);
			if (ping !== null) pings[player.id] = ping;
		}
		if (Object.keys(pings).length === 0) return;
		const msg: PingsMsg = { pings };
		this.broadcast("pings", msg);
	}

	tick(time: number) {
		if (this.lastTime === 0) this.lastTime = time;
		const elapsed = time - this.lastTime;
		this.lastTime = time;
		this.tickAccumulator += elapsed;
		this.broadcastAccumulator += elapsed;

		// Bound catch-up so a stalled process cannot spiral.
		if (this.tickAccumulator > TICK_RATE * MAX_CATCH_UP_TICKS) {
			this.tickAccumulator = TICK_RATE * MAX_CATCH_UP_TICKS;
		}

		while (this.tickAccumulator >= TICK_RATE) {
			this.fixedTick(TICK_RATE / MS_PER_SECOND, time);
			this.film();
			this.tickAccumulator -= TICK_RATE;
		}

		if (this.broadcastAccumulator >= BROADCAST_RATE) {
			this.broadcastAccumulator = 0;
			this.broadcastState();
		}

		// Names are sent on change *and* on a slow heartbeat.
		//
		// On change alone is not enough: these are unreliable datagrams, so a lost
		// roster leaves a client showing raw ids on its scoreboard for the rest of
		// the match with nothing to trigger a retry. Sixteen names every two seconds
		// is ~300 B/s — cheap enough that self-healing is the obvious trade.
		this.rosterAccumulator += elapsed;
		if (this.rosterAccumulator >= ROSTER_HEARTBEAT_MS) this.broadcastRoster();

		// Each client's own input stream, as the server saw it. Unreliable and
		// cumulative, so a lost one is healed by the next.
		this.netAccumulator += elapsed;
		if (this.netAccumulator >= NET_REPORT_MS) {
			this.netAccumulator = 0;
			for (const player of this.players.values()) {
				player.channel?.emit("net", player.link.report());
			}
		}

		// Publish the last round of measurements, then start the next one. The
		// summary goes out before the probes so a client sees the round trip the
		// previous second actually took, never a half-filled one.
		this.pingAccumulator += elapsed;
		if (this.pingAccumulator >= PING_INTERVAL_MS) {
			this.pingAccumulator = 0;
			this.broadcastPings();
			this.probeLatency();
		}
	}

	/**
	 * Queue one input in seq order, once.
	 *
	 * **In seq order, not arrival order.** Datagrams are unordered, and the
	 * queue used to be appended as they landed: two inputs swapped by the
	 * network were *simulated* swapped, and the ack went backwards between
	 * them. With 20ms of jitter that was a third of every input stream.
	 */
	private acceptInput(player: ConnectedPlayer, input: PlayerInput) {
		const { queue } = player;
		// Already simulated — a redundant copy, or one that came too late.
		if (input.seq <= player.lastSeq) {
			player.link.duplicates++;
			return;
		}
		// Nearly always appended: search from the back.
		let at = queue.length;
		while (at > 0 && (queue[at - 1] as PlayerInput).seq > input.seq) at--;
		if (at > 0 && (queue[at - 1] as PlayerInput).seq === input.seq) {
			player.link.duplicates++;
			return;
		}
		queue.splice(at, 0, input);
		player.link.accepted++;
		const cap =
			this.cinematicGraceMs > 0 ? MAX_QUEUED_INPUTS_FROZEN : MAX_QUEUED_INPUTS;
		if (queue.length > cap) {
			player.link.overflow += queue.length - cap;
			queue.splice(0, queue.length - cap);
		}
	}

	/**
	 * Throw the queued input away — a respawn, a round reset — and count it as
	 * consumed. Acknowledging it is what stops the redundant copies already in
	 * flight from queueing it all over again on the new life.
	 */
	private discardQueue(player: ConnectedPlayer) {
		const newest = player.queue[player.queue.length - 1];
		if (newest && newest.seq > player.lastSeq) player.lastSeq = newest.seq;
		player.queue.length = 0;
	}

	/**
	 * Take the next input for a player. Returns null when the player should be
	 * frozen this tick because no input has arrived yet.
	 */
	private consumeInput(player: ConnectedPlayer): PlayerInput | null {
		const next = player.queue.shift();
		if (next) {
			if (next.seq > player.lastSeq + 1 && player.lastSeq > 0) {
				player.link.lost += next.seq - player.lastSeq - 1;
			}
			player.link.sampleDepth(player.queue.length);
			player.cushion = Math.min(player.cushion, player.queue.length);
			player.lastInput = next;
			player.lastSeq = next.seq;
			player.starvedTicks = 0;
			player.tickInput = next;
			return next;
		}

		player.starvedTicks++;
		player.cushion = -1;
		if (player.starvedTicks <= MAX_STARVED_TICKS) {
			player.link.starved++;
			player.tickInput = null;
			return null;
		}
		player.link.repeated++;
		// Given up waiting: hold the previous intent, but do not re-acknowledge a
		// sequence we have already applied. Nor is a repeated intent a frame the
		// player sent, so it is not offered to the dummy's recorder.
		player.tickInput = null;
		return player.lastInput;
	}

	private fixedTick(dt: number, now: number) {
		this.tickCount++;

		// The waiting room holds every fighter at their spawn until the host
		// starts the match. No input is consumed, no clock advances and no
		// highlight is filmed — the snapshot still goes out at 20Hz, which is
		// how the lobby sees names, heroes, readiness and config changes.
		if (this.phase === "waiting") return;

		// Before the cinematic's early return, on purpose: the recorder's clock is
		// the *footage* clock, and a freeze is 1100ms of footage in which nothing
		// moves. Stopping this here would collapse the whole cast onto one
		// timestamp and make the replay skip the most cinematic second in the game.
		this.potgClockMs += dt * MS_PER_SECOND;
		this.potg.tick(this.potgClockMs);

		// The ultimate's cinematic freeze, and the only thing in the game that gets
		// to stop the simulation. Everything below is skipped: no input is consumed,
		// no fighter is advanced, no bullet moves, the match clock does not run and
		// nobody's respawn gets closer. See `tickCinematic` for why that is safe
		// here and nowhere else.
		if (this.tickCinematic(dt)) return;

		// Human slots first, so a dummy's `mirror` and `record` see the player's
		// input for *this* tick. The map is in insertion order and the human is
		// always seated before the dummy, but relying on that would make a
		// recording silently one tick stale the day the seating order changes.
		for (const player of this.players.values()) {
			if (!player.brain && !player.dummy) {
				player.pendingInput = this.consumeInput(player);
			}
		}

		// Ibiriki's bloodlust: the server's reading of the room, written into the
		// state both sides' `tickPlayer` reads, before anybody moves this tick.
		this.updateBloodlust();

		for (const player of this.players.values()) {
			const input =
				player.brain || player.dummy
					? this.scriptedInput(player, dt * MS_PER_SECOND, now)
					: player.pendingInput;
			if (!input) {
				// Frozen. Recorded as frozen, so every other client freezes it too
				// rather than inventing a tick of motion for it.
				player.simulatedIntent = null;
				continue;
			}

			player.simulatedIntent = input;
			player.aim = input.aimAngle;
			// What the fighter was doing before this tick, for the blast judge:
			// whether a massive's swing crossed the end of its active window and
			// whether a dive was in the air. Both are transitions only this side
			// of `tickPlayer` can see.
			const prevThrowCharge = player.state.throwChargeTimer;
			const prev = {
				action: player.state.meleeAction,
				timer: player.state.meleeTimer,
				plunging: player.state.plunging,
				dragonTimer: player.state.dragonTimer,
				dragonX: player.state.x,
				dragonY: player.state.y,
			};
			// The hole this fighter is in, if any — already filtered for friendly
			// fire, so the caster is handed null and walks through their own field.
			// The kit is the hero's weapons: an argument, never state, so the two
			// sides cannot disagree about which table a move belongs to. The traps
			// are the same shape of argument — filtered by the same `trapFor` the
			// client's prediction uses — because the root is a timer both sides
			// simulate. Without them the *server* never sets `rootTimer` and the
			// first snapshot after a spring erases the root the client predicted.
			player.state = tickPlayer(
				player.state,
				input,
				dt,
				this.world,
				fieldFor(this.singularity, player.id, player.team),
				kitFor(player.hero),
				trapFor(this.traps, player.id, player.team),
			);
			// A hostile hole is the one counter to a dragon ride: being caught
			// cancels the ride and the hold takes over on the same tick, in
			// `tickPlayer` on both sides. The cancel itself is silent state —
			// this is the loud part, the DENY the room sees. Only a held grip
			// counts, so a ride that simply expired or slammed into a wall
			// earns nothing.
			if (
				prev.dragonTimer > 0 &&
				player.state.dragonTimer <= 0 &&
				this.singularity
			) {
				const mine = fieldFor(this.singularity, player.id, player.team);
				if (
					mine &&
					singularityGrip(mine, prev.dragonX, prev.dragonY) === "held"
				) {
					this.creditDeny(
						this.singularity.ownerId,
						player.id,
						"hole-caught-dragon",
					);
				}
			}
			this.noteBlasts(player, prev);

			// A release edge, not a press edge: `ultimate` is held button state on
			// the wire like every other button, but the hold is the *aim phase* — the
			// cast is decided when the button is let go, at the angle the player
			// released on. Edge-detecting here rather than on the client is the same
			// rule attack and jump follow.
			if (input.ultimate) player.ultAimAngle = input.aimAngle;
			if (!input.ultimate && player.ultHeld) this.tryCastUltimate(player);
			player.ultHeld = input.ultimate;

			// The item is used on the press, not the release — the aim angle of
			// the press *is* the throw, so there is no aim phase to hold through.
			if (input.item && !player.itemHeld) this.tryUseItem(player);
			player.itemHeld = input.item;

			// A fighter holds a melee weapon or a ranged one, never both: firing
			// is gated on the stance the simulation says they are actually in,
			// and the stat card is the hero's ranged weapon — the machine gun
			// fires four times as often as the pistol, per its own cooldown.
			const kit = kitFor(player.hero);
			// A thrown weapon fires on the **release** of a charge, read off the
			// shared timer the tick it drops back to zero: the charge both sides
			// drew is exactly the charge the axe is thrown at.
			if (
				kit.ranged.thrown === true &&
				// The frenzy takes the axes out of his hands: a release on the
				// tick the berserk began is not a throw.
				!isBerserk(player.state) &&
				prevThrowCharge > 0 &&
				player.state.throwChargeTimer === 0 &&
				!input.attack
			) {
				player.pendingThrowCharge = prevThrowCharge;
			}
			if (player.pendingThrowCharge !== null) {
				this.tryThrowAxe(player, input.aimAngle, now);
			}
			if (
				kit.ranged.thrown !== true &&
				player.alive &&
				// Decided out here rather than in `tickPlayer`, so it needs the same
				// gate the intent already got: a frozen fighter's neutral intent never
				// reaches this branch, but `input` is the raw one.
				!isFrozen(player.state) &&
				player.state.stance === "gun" &&
				input.attack &&
				// An empty magazine cannot fire. The round is spent here, on the
				// server, and the reload below is what brings it back.
				player.state.ammo > 0 &&
				canFire(player.lastAttackTime, now, kit.ranged.cooldownMs)
			) {
				player.lastAttackTime = now;
				player.state.ammo--;
				const muzzleX = player.state.x + PLAYER_WIDTH / 2;
				const muzzleY = player.state.y + PLAYER_HEIGHT / 2;
				// A shotgun fires a deterministic fan of pellets: fixed angles at
				// even steps across the cone, so both sides always spawn the same
				// pattern from the same aim. The fan is what makes the weapon's
				// range — the cone is fixed at the muzzle, so distance *is* the
				// miss. A weapon with no fan fires one ordinary shot.
				const pellets = kit.ranged.pellets ?? 1;
				const halfSpread =
					((kit.ranged.spreadDeg ?? 0) * Math.PI) / DEGREES_PER_PI_RADIANS;
				const step = pellets > 1 ? (halfSpread * 2) / (pellets - 1) : 0;
				for (let i = 0; i < pellets; i++) {
					const angle =
						input.aimAngle + (pellets > 1 ? -halfSpread + step * i : 0);
					this.bullets.push({
						id: this.nextBulletId++,
						ownerId: player.id,
						x: muzzleX,
						y: muzzleY,
						// The muzzle, kept for the damage falloff: a shotgun
						// pellet is judged by how far it has flown, and
						// distance needs a place it started from.
						originX: muzzleX,
						originY: muzzleY,
						vx: Math.cos(angle) * kit.ranged.speed,
						vy: Math.sin(angle) * kit.ranged.speed,
						pellet: pellets > 1,
					});
				}
				player.stats.bulletsFired += pellets;
				player.stats.shotsFired++;
			}

			// The auto-reload, on the same input that just fired. Server-ticked:
			// the client draws `ammo` and `reloadTimer` off the wire and never
			// simulates them, exactly like the ultimate meter.
			this.tickReload(player, input, dt);
		}

		// Counted down here rather than in `tickCinematic`, which stops running the
		// moment the freeze is over — this is the window *after* it, while the
		// parked backlog is still draining.
		this.cinematicGraceMs = Math.max(
			0,
			this.cinematicGraceMs - dt * MS_PER_SECOND,
		);

		this.resolveBlasts();
		this.resolveMeleeHits();
		this.resolvePlungeCatches();
		this.resolveThrusts();
		this.resolveDragonHits();
		this.tickBullets(dt);
		this.tickAxes(dt);
		this.tickUltimate(dt);
		this.tickBlossom(dt);
		this.tickRupture(dt);
		this.tickItems(dt);
		this.tickAmmoPacks(dt);
		this.applyTrainingRules(dt);

		// A training session is not a deathmatch. It keeps the old round lifecycle:
		// the scenario is the unit of measurement, and a scenario that respawned one
		// fighter mid-run while the other kept its score would measure nothing.
		if (this.isTrainingRoom) {
			this.tickTrainingRound(dt);
			return;
		}

		// Three lifecycles, one per family, and never two at once: a deathmatch
		// respawns individuals on a timer; a control match does the same but its
		// rounds end on captures; a wipe-out team match respawns nobody until a
		// side is gone. Running the FFA respawn in a TDM room would refill the
		// team that was two seconds from losing the round.
		if (this.mode === "tdm") this.tickTeamRound(dt);
		else if (this.mode === "5cp") this.tickControlRound(dt);
		else this.tickRespawns(dt);
		this.tickMatchClock(dt);
	}

	private tickTrainingRound(dt: number) {
		if (this.resetTimer > 0) {
			this.resetTimer -= dt * MS_PER_SECOND;
			if (this.resetTimer <= 0) this.resetPlayers();
			return;
		}

		if (this.trainingConfig?.disableRoundReset) return;

		for (const player of this.players.values()) {
			if (player.hp <= 0) {
				this.resetTimer = RESET_DELAY_MS;
				break;
			}
		}
	}

	/**
	 * Invincibility, applied after damage has been counted.
	 *
	 * Order is the whole point: `stats.damageDealt` is incremented where the hit
	 * is resolved, and the HP bar is refilled here. A report taken from an
	 * invincible practice session therefore still says exactly what landed —
	 * which is what makes "did that uppercut beat the guard?" answerable without
	 * having to turn the training wheels off first.
	 */
	private applyTrainingRules(dt: number) {
		const cfg = this.trainingConfig;
		if (!cfg) return;

		this.trainingElapsedMs += dt * MS_PER_SECOND;
		for (const player of this.players.values()) {
			if (player.dummy) {
				if (cfg.dummyInvincible) {
					player.hp = cfg.dummyHp ?? HEROES[player.hero].maxHp;
				}
			} else if (cfg.playerInvincible) {
				player.hp = HEROES[player.hero].maxHp;
			}
		}
	}

	/**
	 * Notice the two ways a massive reaches the floor, during the fighter's own
	 * tick.
	 *
	 * The ground slam happens the tick the swing's active window closes — the
	 * blade's travel is over, so the blade has arrived. The bomb happens the
	 * tick a dive's floor contact lands it. Both are transitions the shared
	 * `tickPlayer` produces identically on every client; only the *damage* is
	 * this side's business.
	 */
	private noteBlasts(
		player: ConnectedPlayer,
		prev: {
			action: PlayerPosition["meleeAction"];
			timer: number;
			plunging: boolean;
		},
	) {
		const s = player.state;
		if (!player.alive) return;

		// The ground slam. If a guard intercepted the swing, the guard break
		// already ended the move on the tick it was judged, so a move reaching
		// this boundary is proof the sword was not stopped.
		const activeEnd = MOVES.massive.startupMs + MOVES.massive.activeMs;
		if (
			prev.action === "massive" &&
			prev.timer < activeEnd &&
			s.meleeAction === "massive" &&
			s.meleeTimer >= activeEnd
		) {
			const point = massiveSlamPoint(s);
			this.pendingBlasts.push({
				bomberId: player.id,
				x: point.x,
				y: point.y,
				radiusPx: MASSIVE_BLAST_RADIUS_PX,
				damage: MASSIVE_BLAST_DAMAGE,
				stunMs: MASSIVE_BLAST_STUN_MS,
				knockupVy: 0,
			});
		}

		// The bomb. `tickPlayer` planted the fighter the same tick it landed, so
		// "was diving, now grounded" is exactly the landing — and the fall
		// height, and therefore the whole blast, is derived from state both
		// sides already agreed on.
		if (prev.plunging && !s.plunging && s.grounded) {
			const blast = bombBlastFor(bombFallHeight(s.plungeOriginY, s.y));
			this.pendingBlasts.push({
				bomberId: player.id,
				x: s.x + PLAYER_WIDTH / 2,
				y: s.y + PLAYER_HEIGHT / 2,
				radiusPx: blast.radiusPx,
				damage: blast.damage,
				stunMs: blast.stunMs,
				knockupVy: blast.knockupVy,
			});
		}
	}

	/**
	 * Apply every massive blast collected this tick, to everyone it reaches.
	 *
	 * A blast is the one sword hit with no swing to dodge: it ignores a guard
	 * entirely — that is the entire point of the back-massive and the bomb —
	 * and the stun goes through it the same way. It breaks a stuck bomber free
	 * like any melee hit, and it never, ever touches the fighter who made it.
	 */
	private resolveBlasts() {
		for (const blast of this.pendingBlasts) {
			const bomber = this.players.get(blast.bomberId);
			if (!bomber) continue;

			// One boom per blast, whoever it catches — or nobody. The area of
			// effect *is* the move: a whiffed massive still has to erupt, so the
			// event is pushed once per blast with the first victim's id (or
			// none) and the blast's own radius, and the damage loop only adds
			// the hurt.
			let firstVictim = "";
			for (const victim of this.players.values()) {
				if (victim === bomber || !victim.alive) continue;
				if (!hostile(bomber.team, victim.team)) continue;
				const cx = victim.state.x + PLAYER_WIDTH / 2;
				const cy = victim.state.y + PLAYER_HEIGHT / 2;
				if (Math.hypot(cx - blast.x, cy - blast.y) > blast.radiusPx) {
					continue;
				}

				if (!firstVictim) firstVictim = victim.id;

				const v = victim.state;
				v.stunTimer = Math.max(v.stunTimer, blast.stunMs);
				v.iframeTimer = MELEE_IFRAME_MS;
				if (blast.knockupVy !== 0) {
					if (v.plungeCarryTimer > 0) {
						// A fighter the dive carried to the floor is **pinned**, not
						// launched: the bomb's knockup is traded for a knockdown for
						// the blast's whole stun, so the victim ends face-down in
						// the crater instead of thrown back up. The carry's tail is
						// what says "carried" here — the timer still outlives the
						// landing, and once it is spent there is no carry left to
						// spare.
						v.plungeCarryTimer = 0;
						v.knockdownTimer = Math.max(v.knockdownTimer, blast.stunMs);
					} else {
						// The bomb's launch: upward, plus a small shove off the crater.
						v.vy = blast.knockupVy;
						v.grounded = false;
						v.vx += (Math.sign(cx - blast.x) || 1) * BOMB_KNOCKBACK_VX;
					}
				} else {
					// The ground slam shoves away from the slam point, so the fight
					// separates instead of standing in the crater.
					v.vx += (Math.sign(cx - blast.x) || 1) * MASSIVE_BLAST_KNOCKBACK_PX_S;
				}
				// A blast interrupts what the victim was doing, like any sword hit,
				// and breaks a stuck bomber free — it is an animation punishment.
				v.plungeStuckTimer = 0;
				v.meleeAction = "none";
				v.meleeTimer = 0;
				v.hitLatch = false;
				v.blocking = false;
				v.comboStep = 0;
				v.comboTimer = 0;

				this.damage(
					victim,
					blast.damage,
					bomber.id,
					true,
					"melee",
					blast.knockupVy !== 0 ? "bomb" : "massive",
				);
			}

			this.meleeEvents.push({
				attackerId: bomber.id,
				victimId: firstVictim,
				move: "massive",
				outcome: blast.knockupVy !== 0 ? "bomb" : "blast",
				x: blast.x,
				y: blast.y,
				dir: bomber.state.facing,
				radiusPx: blast.radiusPx,
			});
		}
		this.pendingBlasts.length = 0;
	}

	/**
	 * Judge every live melee hitbox against every other fighter.
	 *
	 * This is the half of sword combat a client never gets to decide. Whether a
	 * swing connected, was blocked, was parried or landed from behind depends on
	 * *both* fighters, and only the server sees both authoritatively — so the
	 * client predicts the swing's timing and nothing about its outcome.
	 *
	 * Quadratic in fighters, which at sixteen is 240 hitbox tests a tick — but
	 * `resolveMelee` early-outs on "this fighter has no live hitbox", so all but a
	 * handful cost one null check. A swing still hits at most one fighter, because
	 * `hitLatch` closes it on the first connection; that is a combat rule, not an
	 * optimisation, and it is why the iteration order below does not change who
	 * gets hit by more than which of two simultaneous overlaps wins.
	 */
	private resolveMeleeHits() {
		for (const attacker of this.players.values()) {
			if (!attacker.alive) continue;

			for (const defender of this.players.values()) {
				if (defender === attacker || !defender.alive) continue;
				// A blade passes through a teammate: no damage, no stun, no knockback,
				// and no `hitLatch` spent — the swing is still live for the enemy
				// standing behind them. A guard that closed on a friendly body would
				// make a crowded push worse than swinging alone.
				if (!hostile(attacker.team, defender.team)) continue;

				const result = resolveMelee(attacker.state, defender.state);
				if (!result) continue;

				// A guard that turned a swing away is damage the defender *didn't*
				// take. Banked for the reel before `applyMeleeResult` mutates
				// anything, because the move's table is the only record of what
				// the hit would have been worth.
				if (result.outcome === "parried") {
					this.absorbPotg(defender, MOVES[result.move].damage, attacker);
				} else if (result.outcome === "chipped") {
					// A frenzy ground through the guard: what the guard held back
					// is still blocked damage, the chip is not.
					this.absorbPotg(
						defender,
						MOVES[result.move].damage - result.damage,
						attacker,
					);
				}
				// Any blow that cuts a blossom short denies it: the shoryuken
				// and the uppercut at the launch, the finisher at the slam.
				// Which moves those are is `applyHitToDefender`'s to say.
				const hadBlossom = defender.state.blossomTimer > 0;
				const damage = applyMeleeResult(attacker.state, defender.state, result);
				if (hadBlossom && defender.state.blossomTimer <= 0) {
					this.creditDeny(
						attacker.id,
						defender.id,
						`${result.move}-denied-blossom`,
					);
				}

				this.damage(defender, damage, attacker.id, true, "melee", result.move);

				this.meleeEvents.push({
					attackerId: attacker.id,
					victimId: defender.id,
					move: result.move,
					outcome: result.outcome,
					x: result.x,
					y: result.y,
					dir: result.dir,
				});
			}
		}
	}

	/**
	 * Judge every dive's grab against every other fighter.
	 *
	 * The plunge bomb's second weapon is the dive itself: a midair foe inside
	 * the bomber's column is caught, carried down at the dive's own speed, and
	 * pinned into the ground by the landing blast instead of launched. The
	 * catch is a hit — server-only, like every hit — and its consequence
	 * (the carry) travels in the victim's `PlayerPosition` for both sides to
	 * simulate, exactly like the dragon ride.
	 *
	 * The reach is the shared `plungeCatchRect` (a body's width past the
	 * bomber on every side), the grab is midair-only, and `plungeCatches`
	 * keeps it to one victim per dive: a carried fighter stays in the column
	 * for the whole fall (same speed, same line), so without the latch the
	 * server would re-catch — and re-stun — every tick, and a timer that kept
	 * resetting would make the client's replay disagree by exactly the
	 * snapshot interval. The blast is immune to the guard like every blast;
	 * so is the grab.
	 */
	private resolvePlungeCatches() {
		for (const bomber of this.players.values()) {
			if (!bomber.alive) continue;
			const diving = bomber.state.plunging;
			if (!diving) {
				this.plungeCatches.delete(bomber.id);
				continue;
			}
			const box = plungeCatchRect(bomber.state);
			let latched = this.plungeCatches.get(bomber.id);
			if (!latched) {
				latched = new Set();
				this.plungeCatches.set(bomber.id, latched);
			}
			for (const victim of this.players.values()) {
				if (victim === bomber || !victim.alive) continue;
				if (!hostile(bomber.team, victim.team)) continue;
				if (latched.has(victim.id)) continue;
				// Midair only: a fighter on the floor gets the landing blast,
				// not the ride.
				if (victim.state.grounded) continue;
				if (!rectsOverlap(box, bodyRect(victim.state.x, victim.state.y))) {
					continue;
				}
				latched.add(victim.id);

				const v = victim.state;
				// The grab is the ride's whole shape: the carry pins the body
				// in `tickPlayer`, the stun makes the ride helpless (and reads
				// as a hit in reconciliation, like any stun), and the tail the
				// carry leaves past the landing is what tells the blast
				// "carried" from "launched".
				v.plungeCarryTimer = PLUNGE_CARRY_MS;
				v.stunTimer = Math.max(v.stunTimer, PLUNGE_CARRY_MS);
				v.iframeTimer = MELEE_IFRAME_MS;
				v.meleeAction = "none";
				v.meleeTimer = 0;
				v.hitLatch = false;
				v.blocking = false;
				v.comboStep = 0;
				v.comboTimer = 0;
			}
		}
	}

	/**
	 * Judge every live thrust sweep against every other fighter.
	 *
	 * The dagger thrust is the one melee move that hits **everyone** in its
	 * path — the move's whole identity is that a line of fighters is a line of
	 * knockdowns — so it cannot go through `resolveMelee`, whose `hitLatch`
	 * closes on the first connection. Instead the swept box (the path the dash
	 * has covered so far, derivable from state alone) is tested against every
	 * foe, and `thrustSweepLatches` keeps each fighter at one hit per cast. The
	 * latch clears the moment the thrust ends, so a second thrust is a fresh
	 * sweep.
	 */
	private resolveThrusts() {
		for (const attacker of this.players.values()) {
			if (!attacker.alive) continue;
			const moving = attacker.state.meleeAction === "thrust";
			if (!moving || meleePhase(attacker.state) !== "active") {
				if (!moving) this.thrustSweepLatches.delete(attacker.id);
				continue;
			}
			const box = sweptThrustBox(attacker.state);
			if (!box) continue;
			let latched = this.thrustSweepLatches.get(attacker.id);
			if (!latched) {
				latched = new Set();
				this.thrustSweepLatches.set(attacker.id, latched);
			}
			for (const defender of this.players.values()) {
				if (defender === attacker || !defender.alive) continue;
				if (!hostile(attacker.team, defender.team)) continue;
				// A dive cannot be anti-aired, thrust included: the plunge is
				// immune to melee, and the sweep is melee. `resolveMelee` gets
				// the same gate for the swings that go through it.
				if (defender.state.plunging) continue;
				if (latched.has(defender.id)) continue;
				if (!rectsOverlap(box, bodyRect(defender.state.x, defender.state.y))) {
					continue;
				}
				latched.add(defender.id);
				// A thrust that cuts a Death Blossom short denies it: the
				// knockdown is the storm's one interrupt, and the meter was
				// already spent at the release, so ending the channel is ending
				// the ultimate. Effects only — the channel already ended in
				// state — the splash, the counter and the reel note.
				const hadBlossom = defender.state.blossomTimer > 0;
				// The sweep judges each victim's side separately: a thrust that
				// passes *through* a fighter catches them from wherever it came
				// from, so a victim facing the other way pays the dagger's
				// backstab price too. One `isBehind` per victim, never per cast.
				const behind = isBehind(attacker.state, defender.state);
				const damage = applyHitToDefender(defender.state, {
					move: "thrust",
					outcome: behind ? "backstab" : "hit",
					damage: backstabDamage("thrust", behind),
					x: box.x + box.w / 2,
					y: box.y + box.h / 2,
					dir: attacker.state.facing >= 0 ? 1 : -1,
				});
				if (hadBlossom && defender.state.blossomTimer <= 0) {
					this.creditDeny(attacker.id, defender.id, "thrust-denied-blossom");
				}
				this.damage(defender, damage, attacker.id, true, "melee", "thrust");
				this.meleeEvents.push({
					attackerId: attacker.id,
					victimId: defender.id,
					move: "thrust",
					outcome: behind ? "backstab" : "hit",
					x: box.x + box.w / 2,
					y: box.y + box.h / 2,
					dir: attacker.state.facing >= 0 ? 1 : -1,
				});
			}
		}
	}

	/**
	 * Judge the dragon-thrust ride against every other fighter.
	 *
	 * Same shape as `resolveThrusts` — a swept box, a per-cast latch, everyone
	 * on the line hit once — with two differences that make it an *ultimate*:
	 * the sweep is the whole flight (any direction, not just along facing), and
	 * the hit is an area knockback along the dragon's line plus the thrust's
	 * own knockdown. Nothing blocks it: the dragon ignores guards by design,
	 * and the only thing that stops the *rider* is a hostile black hole,
	 * handled in `tickPlayer`.
	 */
	private resolveDragonHits() {
		for (const rider of this.players.values()) {
			if (!rider.alive) continue;
			const riding = rider.state.dragonTimer > 0;
			if (!riding) {
				this.dragonSweepLatches.delete(rider.id);
				continue;
			}
			const box = dragonSweptRect(rider.state);
			if (!box) continue;
			let latched = this.dragonSweepLatches.get(rider.id);
			if (!latched) {
				latched = new Set();
				this.dragonSweepLatches.set(rider.id, latched);
			}
			const nx = rider.state.dragonVX / DRAGON_SPEED;
			const ny = rider.state.dragonVY / DRAGON_SPEED;
			// The dragon knocks down for the thrust's own duration, by
			// construction: the ride is the thrust's full expression, so the
			// floor time is read off the thrust's table rather than written
			// down twice.
			const dragonKnockdownMs = MOVES.thrust.knockdownMs ?? 1500;
			for (const victim of this.players.values()) {
				if (victim === rider || !victim.alive) continue;
				if (!hostile(rider.team, victim.team)) continue;
				if (latched.has(victim.id)) continue;
				if (!rectsOverlap(box, bodyRect(victim.state.x, victim.state.y))) {
					continue;
				}
				latched.add(victim.id);
				const v = victim.state;
				const hadBlossom = v.blossomTimer > 0;
				// The knockback is the move: a shove along the dragon's line,
				// hard enough to bowl a fighter over, plus the thrust's
				// knockdown so the sweep reads as a knockdown like the thrust
				// does. Directional, like a blast, so a line of fighters is
				// swept rather than scattered. `applyKnockdown` is the one
				// place that ends a Death Blossom, so the storm ends here on
				// the same tick both sides simulate.
				v.stunTimer = Math.max(v.stunTimer, DRAGON_STUN_MS);
				applyKnockdown(v, dragonKnockdownMs);
				v.vy = Math.max(v.vy, KNOCKDOWN_SLAM_VY);
				v.iframeTimer = MELEE_IFRAME_MS;
				v.vx += nx * DRAGON_KNOCKBACK_PX_S;
				v.vy += ny * DRAGON_KNOCKBACK_PX_S;
				if (ny < 0) v.grounded = false;
				v.meleeAction = "none";
				v.meleeTimer = 0;
				v.hitLatch = false;
				v.blocking = false;
				v.comboStep = 0;
				v.comboTimer = 0;
				v.plungeStuckTimer = 0;
				// A dragon that cuts a Death Blossom short denies it, exactly
				// like the thrust does: the meter was spent at the release,
				// the channel is over, and the rider gets the splash, the
				// counter and the reel note.
				if (hadBlossom && v.blossomTimer <= 0) {
					this.creditDeny(rider.id, victim.id, "dragon-denied-blossom");
				}
				// The ultimate pays nobody — the dragon feeds no meter, like the
				// hole.
				this.damage(victim, DRAGON_DAMAGE, rider.id, false, "dragon", "dragon");
				this.meleeEvents.push({
					attackerId: rider.id,
					victimId: victim.id,
					move: "thrust",
					outcome: "hit",
					x: box.x + box.w / 2,
					y: box.y + box.h / 2,
					dir: nx >= 0 ? 1 : -1,
				});
			}
		}
	}

	private tickBullets(dt: number) {
		// Compact in place: advance every bullet, keep the survivors at the front,
		// then truncate. Splicing mid-iteration meant the loop index and the array
		// length were changing together, which is exactly the sort of thing that
		// works until someone adds a second removal path.
		let kept = 0;
		for (const b of this.bullets) {
			tickBullet(b, dt);

			if (
				isBulletOutOfBounds(b, this.world) ||
				bulletHitsPlatform(b, this.world)
			)
				continue;

			let consumed = false;
			const shooter = this.players.get(b.ownerId);
			// The bullet's damage is the shooter's weapon's — a machine gun round
			// is worth half a pistol round, however fast the stream arrives. A
			// shotgun's pellet is read at the distance it has flown: the falloff
			// is why the weapon dies by a hundred px. A weapon without a falloff
			// (the rifle, the machine gun) deals its flat card damage anywhere.
			const shotDamage = shooter
				? pelletDamageAt(
						kitFor(shooter.hero).ranged,
						bulletDistanceFromMuzzle(b),
					)
				: BULLET_DAMAGE;
			for (const player of this.players.values()) {
				if (b.ownerId === player.id || !player.alive) continue;
				// Straight through a teammate, and *not* consumed: a shot that stopped
				// on the friendly in front of you would make a firing line impossible
				// and turn every corridor into a queue.
				if (shooter && !hostile(shooter.team, player.team)) continue;
				if (!bulletHitsPlayer(b, player.state)) continue;

				// A guard covers the side you face, bullets included. The shot is
				// consumed either way — it hit something — but an absorbed one deals
				// nothing and is not counted as a hit against the shooter. The
				// defender is paid a little meter for it: eating bullets is the
				// guard's anti-spam job, and a read guard against a stream is the
				// one time blocking actually feeds an ultimate.
				if (blocksBullet(player.state, b.vx)) {
					this.absorbPotg(player, shotDamage, shooter ?? null);
					this.grantUlt(player, ULT_CHARGE_PER_BLOCKED_BULLET);
					this.blockedBullets.push({
						victimId: player.id,
						x: b.x,
						y: b.y,
					});
					consumed = true;
					break;
				}

				// A client never learns why a projectile vanished, so this counter is
				// the only honest source for the training report's bullet numbers.
				const owner = this.players.get(b.ownerId);
				if (owner) owner.stats.bulletHits++;
				this.damage(player, shotDamage, b.ownerId);
				consumed = true;
				break;
			}

			if (!consumed) this.bullets[kept++] = b;
		}
		this.bullets.length = kept;
	}

	// =========================================================
	//  THE ULTIMATE
	// =========================================================

	/**
	 * Pay a fighter ultimate charge, through every multiplier it has earned.
	 *
	 * **The one place charge is credited.** There are two multipliers now — the
	 * kit's own (`ultChargeMultiplier`, the blossom's cheap meter) and the
	 * mode's economy (`ultChargeRate`, 5CP's half pay) — and a charge source
	 * added later must not be able to pay through one and forget the other.
	 * Callers pass their raw amount; the clamp to the ultimate's own cap lives
	 * in `addCharge`.
	 */
	private grantUlt(player: ConnectedPlayer, amount: number): void {
		const ultimate = kitFor(player.hero).ultimate;
		player.ult = addCharge(
			player.ult,
			amount * ultChargeMultiplier(ultimate) * this.ultChargeRate,
			ultCap(ultimate),
		);
	}

	/**
	 * Count the cinematic down. Returns true while the room must not simulate.
	 *
	 * **This is the only frame freeze the game allows, and the reason it is safe
	 * is that it is nothing like hitstop.** Hitstop is a local decision one client
	 * makes about an impact it drew; this is the server declaring a range of ticks
	 * in which *nobody* — server included — advances anything. A client that sees
	 * `cinematic` in the snapshot stops running fixed steps, so it also stops
	 * sending input and stops predicting remotes. It freezes when the message
	 * reaches it and unfreezes when the next one does, so it is exactly as far
	 * ahead of the server on the far side as it was on the near side, and the
	 * handful of inputs already in flight simply wait in the queue. Nothing is
	 * dropped, so nothing diverges.
	 *
	 * `tickCount` still advances: it is a clock and the rollback anchor, and a
	 * clock that stalls would make every client's `leadTicks` arithmetic lie.
	 */
	private tickCinematic(dt: number): boolean {
		if (!this.cinematic) return false;

		// Every fighter is frozen, and says so. Without this the previous tick's
		// intent would still be in the snapshot and every other client would predict
		// motion for a fighter the server is holding perfectly still.
		for (const player of this.players.values()) player.simulatedIntent = null;

		this.cinematic.msLeft -= dt * MS_PER_SECOND;
		this.cinematicGraceMs = CINEMATIC_QUEUE_GRACE_MS;
		if (this.cinematic.msLeft > 0) return true;

		this.cinematic = null;
		this.releasePendingThrow();
		this.releasePendingDragon();
		this.releasePendingBlossom();
		this.releasePendingRupture();
		return true;
	}

	/**
	 * Try to cast. Silently refused when the conditions are not met.
	 *
	 * Silent on purpose: every refusal is a state the player can already see —
	 * an empty meter, being stunned, somebody else's cinematic on screen. A
	 * rejection message would be a second, unreliable channel telling them
	 * something the first one already did.
	 */
	/**
	 * Try to cast, on the release of the ultimate button. Silently refused when
	 * the conditions are not met.
	 *
	 * Silent on purpose: every refusal is a state the player can already see —
	 * an empty meter, being stunned, somebody else's cinematic on screen. A
	 * rejection message would be a second, unreliable channel telling them
	 * something the first one already did.
	 */
	private tryCastUltimate(player: ConnectedPlayer) {
		if (!ultReady(player.ult, ultCap(kitFor(player.hero).ultimate))) return;
		if (!player.alive || this.phase !== "live") return;
		if (isFrozen(player.state)) return;
		if (isStunned(player.state) || isKnockedDown(player.state)) return;
		// One cinematic at a time, and one black hole at a time: two holes
		// would have to argue about which way a fighter between them is pulled.
		// The dragon is a fast streak, not a field — a dragon can be cast into
		// an open hole (the hole is its one counter), so the singularity check
		// belongs to the black hole only.
		if (
			this.cinematic ||
			this.pendingThrow ||
			this.pendingDragon ||
			this.pendingBlossom ||
			this.pendingRupture
		)
			return;
		if (kitFor(player.hero).ultimate === "black-hole" && this.singularity) {
			return;
		}
		// One storm at a time, like one hole: two blossoms would argue about
		// whose radius a fighter inside both is being shredded by.
		if (kitFor(player.hero).ultimate === "death-blossom" && this.blossom) {
			return;
		}
		// One curse at a time: a second rupture would double-bleed every step.
		if (kitFor(player.hero).ultimate === "rupture" && this.rupture) return;

		// Spent at the release, before anything happens. A caster who
		// disconnects mid-cast must not come back still armed.
		player.ult = 0;
		// Casting is one of the two things that cancel a charge — "don't switch
		// weapons or ult" — the other being a stance switch, both in `tickMelee`.
		player.state.chargeTimer = 0;
		player.state.massiveReady = false;
		player.state.parryMassiveTimer = 0;

		this.cinematic = { casterId: player.id, msLeft: ULT_CINEMATIC_MS };
		// The aim angle is the last input that held the button, not the release
		// input itself: the release frame is the moment the button came up, and
		// the aim that matters is the one it was held at. They are the same for
		// a human — the cursor has not moved between two frames — and they
		// differ only for scripted input, whose release frame may carry no
		// angle at all.
		if (kitFor(player.hero).ultimate === "dragon-thrust") {
			// Anands' ultimate: the same freeze the black hole gets, then the
			// release *is* the launch. The rider becomes cargo on the dragon's
			// line: velocity pinned to the release angle, gravity suppressed,
			// and the ride ends at the first obstacle (or a hostile black
			// hole). Whatever move the rider was making stays frozen for the
			// ride and dies with it, in `tickPlayer`, on both sides of the
			// wire.
			this.pendingDragon = {
				ownerId: player.id,
				angle: player.ultAimAngle,
			};
			console.log(`[ULT] ${player.name} casts Dragon Thrust`);
			return;
		}

		if (kitFor(player.hero).ultimate === "death-blossom") {
			// Jeffs' ultimate: the same freeze, then the release *is* the
			// storm. The caster's channel (`blossomTimer`) is set on release in
			// shared state both sides tick; the area field the server damages
			// against is opened here and closed in `tickBlossom`.
			this.pendingBlossom = { ownerId: player.id };
			console.log(`[ULT] ${player.name} casts Death Blossom`);
			return;
		}

		if (kitFor(player.hero).ultimate === "rupture") {
			// Ibiriki's ultimate: the same freeze, then the stomp *is* the
			// curse. No aim — it is global.
			this.pendingRupture = { ownerId: player.id };
			console.log(`[ULT] ${player.name} casts Rupture`);
			return;
		}

		this.pendingThrow = {
			ownerId: player.id,
			ownerTeam: player.team,
			x: player.state.x + PLAYER_WIDTH / 2,
			y: player.state.y + PLAYER_HEIGHT / 2,
			angle: player.ultAimAngle,
		};
		console.log(`[ULT] ${player.name} casts Black Hole`);
	}

	/** The freeze is over: throw the grenade the caster paid for. */
	private releasePendingThrow() {
		const t = this.pendingThrow;
		this.pendingThrow = null;
		if (!t) return;
		this.grenades.push(
			launchGrenade(
				this.nextUltId++,
				t.ownerId,
				t.x,
				t.y,
				t.angle,
				t.ownerTeam,
			),
		);
	}

	/**
	 * The freeze is over: launch the dragon the caster paid for.
	 *
	 * The caster was frozen for the whole cinematic, so their state is exactly
	 * where it was at the cast — the ride's launch position is the state's own,
	 * and the velocity comes from the angle captured at the release.
	 */
	private releasePendingDragon() {
		const d = this.pendingDragon;
		this.pendingDragon = null;
		if (!d) return;
		const rider = this.players.get(d.ownerId);
		if (!rider) return;
		const velocity = dragonVelocity(d.angle);
		rider.state.dragonVX = velocity.vx;
		rider.state.dragonVY = velocity.vy;
		rider.state.dragonTimer = DRAGON_RIDE_MS;
		rider.state.vx = 0;
		rider.state.vy = 0;
		this.dragonSweepLatches.delete(rider.id);
		this.thrustSweepLatches.delete(rider.id);
	}

	/**
	 * The freeze is over: start the storm the caster paid for.
	 *
	 * The channel is shared state — `blossomTimer` in the caster's
	 * `PlayerPosition`, ticked identically by every client — and this field is
	 * the area the server damages against and the clients draw. The caster's
	 * position at release is the storm's centre for its whole life.
	 */
	private releasePendingBlossom() {
		const b = this.pendingBlossom;
		this.pendingBlossom = null;
		if (!b) return;
		const caster = this.players.get(b.ownerId);
		if (!caster?.alive) return;
		caster.state.blossomTimer = BLOSSOM_DURATION_MS;
		this.blossom = {
			id: this.nextUltId++,
			ownerId: caster.id,
			ownerTeam: caster.team,
			x: caster.state.x + PLAYER_WIDTH / 2,
			y: caster.state.y + PLAYER_HEIGHT / 2,
			remainingMs: BLOSSOM_DURATION_MS,
		};
		this.blossomDamageAcc = 0;
		console.log(
			`[ULT] blossom ${this.blossom.id} at ${Math.round(this.blossom.x)},${Math.round(this.blossom.y)}`,
		);
	}

	// =========================================================
	//  IBIRIKI — bloodlust, axes, rupture (specs/ibiriki.md)
	// =========================================================

	/**
	 * Write every fighter's bloodlust into their state: each living hostile is
	 * prey, its lure is its HP share times its proximity share, and the
	 * strongest lure in the room wins. Only a kit with the passive gets a
	 * value; everybody else is pinned to zero, so the field the simulation
	 * reads is inert for them by construction.
	 */
	private updateBloodlust() {
		for (const player of this.players.values()) {
			if (kitFor(player.hero).passive !== "bloodlust" || !player.alive) {
				player.state.bloodlust = 0;
				continue;
			}
			const selfX = player.state.x + PLAYER_WIDTH / 2;
			const selfY = player.state.y + PLAYER_HEIGHT / 2;
			const prey: BloodlustPrey[] = [];
			for (const foe of this.players.values()) {
				if (foe === player || !foe.alive || foe.hp <= 0) continue;
				if (!hostile(player.team, foe.team)) continue;
				const dx = foe.state.x + PLAYER_WIDTH / 2 - selfX;
				const dy = foe.state.y + PLAYER_HEIGHT / 2 - selfY;
				prey.push({
					fraction: foe.hp / HEROES[foe.hero].maxHp,
					distancePx: Math.hypot(dx, dy),
				});
			}
			// Already berserk: the hold range keeps a foe knocked just out of
			// reach from flickering the frenzy (and the forced stance) off.
			const holdRange =
				player.state.bloodlust >= 1 ? BERSERK_HOLD_RANGE_PX : undefined;
			player.state.bloodlust = bloodlustFor(prey, holdRange);
		}
	}

	/**
	 * Throw the axe a release asked for, once the cooldown allows. Silently
	 * dropped when the fighter can no longer throw — dead, frozen, stunned, out
	 * of the gun stance or out of axes — exactly like a refused cast.
	 */
	private tryThrowAxe(player: ConnectedPlayer, aimAngle: number, now: number) {
		const charge = player.pendingThrowCharge;
		if (charge === null) return;
		const s = player.state;
		const kit = kitFor(player.hero);
		// No stance check: the charge that is being released only ever fills
		// with the axe out, and a release that swaps to the sword on the same
		// tick (a quick Q) must still throw the axe that was already drawn back.
		if (
			!player.alive ||
			isFrozen(s) ||
			isStunned(s) ||
			s.ammo <= 0 ||
			kit.ranged.thrown !== true
		) {
			player.pendingThrowCharge = null;
			return;
		}
		if (!canFire(player.lastAttackTime, now, kit.ranged.cooldownMs)) return;
		player.pendingThrowCharge = null;
		player.lastAttackTime = now;
		s.ammo--;
		this.axes.push(
			launchAxe(
				this.nextAxeId++,
				player.id,
				player.team,
				s.x + PLAYER_WIDTH / 2,
				s.y + PLAYER_HEIGHT / 3,
				aimAngle,
				charge,
			),
		);
		player.stats.bulletsFired++;
		player.stats.shotsFired++;
	}

	/**
	 * Fly the axes, judge their hits, and let any axe-bearer pick the resting
	 * ones up. An axe that hits a body drops at the victim's feet; one that
	 * meets a front guard is turned away — unless it was a full charge, which
	 * punches through for half its damage and crushes the guard like the
	 * Sunder does.
	 */
	private tickAxes(dt: number) {
		if (this.axes.length === 0) return;
		for (const axe of this.axes) {
			if (axe.resting) continue;
			if (tickAxe(axe, dt, this.world)) {
				this.axeHits.push({
					ownerId: axe.ownerId,
					victimId: null,
					outcome: "stuck",
					x: axe.x,
					y: axe.y,
					full: axe.full,
				});
				continue;
			}
			if (axe.dropped) continue;
			for (const player of this.players.values()) {
				if (!player.alive) continue;
				if (
					!axeTouches(
						axe,
						player.id,
						player.team,
						player.state.x,
						player.state.y,
					)
				) {
					continue;
				}
				const owner = this.players.get(axe.ownerId);
				const dir = axe.vx >= 0 ? 1 : -1;
				let outcome: AxeHitMsg["outcome"] = "hit";
				let damage = axe.damage;
				if (blocksBullet(player.state, axe.vx)) {
					if (axe.full) {
						// The full axe punches through the guard: half its damage
						// and the same mini stun the Sunder leaves, at the axe's
						// own fraction rather than the melee crush's.
						outcome = "crushed";
						damage = Math.round(axe.damage * AXE_CRUSH_DAMAGE_FRACTION);
						applyGuardCrush(player.state, dir);
					} else {
						outcome = "blocked";
						damage = 0;
						this.absorbPotg(player, axe.damage, owner ?? null);
					}
				} else {
					// A hit staggers like a heavy blow: the stun scales with the
					// charge, a tap a flinch and a full axe a reel.
					const v = player.state;
					v.stunTimer = Math.max(
						v.stunTimer,
						axe.full ? AXE_FULL_HIT_STUN_MS : AXE_HIT_STUN_MS,
					);
					v.vx += dir * (axe.full ? AXE_FULL_KNOCKBACK_VX : AXE_KNOCKBACK_VX);
					v.meleeAction = "none";
					v.meleeTimer = 0;
					v.hitLatch = false;
					v.blocking = false;
					v.plungeStuckTimer = 0;
				}
				dropAxe(axe);
				this.axeHits.push({
					ownerId: axe.ownerId,
					victimId: player.id,
					outcome,
					x: axe.x,
					y: axe.y,
					full: axe.full,
				});
				if (damage > 0) {
					if (owner) owner.stats.bulletHits++;
					this.damage(player, damage, axe.ownerId, true, "bullet", "axe");
				}
				break;
			}
		}

		// Pickups: any axe-bearer standing on any resting axe takes it — ownership
		// ended when the axe stuck. First come, first served.
		for (const player of this.players.values()) {
			if (!player.alive) continue;
			const ranged = kitFor(player.hero).ranged;
			if (ranged.thrown !== true) continue;
			if (player.state.ammo >= ranged.magazine) continue;
			for (let i = 0; i < this.axes.length; i++) {
				const axe = this.axes[i];
				if (!axe) continue;
				if (!axePickable(axe, player.state.x, player.state.y)) {
					continue;
				}
				player.state.ammo = Math.min(ranged.magazine, player.state.ammo + 1);
				this.axeHits.push({
					ownerId: player.id,
					victimId: null,
					outcome: "pickup",
					x: axe.x,
					y: axe.y,
					full: false,
				});
				this.axes.splice(i, 1);
				i--;
				if (player.state.ammo >= ranged.magazine) break;
			}
		}
	}

	/**
	 * The freeze is over: Ibiriki stomps, and every hostile alive is ruptured.
	 * The stomp is shared state (`stompTimer`, both sides root it); the curse
	 * is the server's alone, because its whole effect is damage.
	 */
	private releasePendingRupture() {
		const r = this.pendingRupture;
		this.pendingRupture = null;
		if (!r) return;
		const caster = this.players.get(r.ownerId);
		if (!caster?.alive) return;
		caster.state.stompTimer = RUPTURE_STOMP_MS;
		caster.state.vx = 0;
		const victims: string[] = [];
		this.ruptureTrack.clear();
		for (const p of this.players.values()) {
			if (p === caster || !p.alive) continue;
			if (!hostile(caster.team, p.team)) continue;
			victims.push(p.id);
			this.ruptureTrack.set(p.id, { x: p.state.x, y: p.state.y, owed: 0 });
		}
		this.rupture = {
			id: this.nextUltId++,
			ownerId: caster.id,
			ownerTeam: caster.team,
			remainingMs: RUPTURE_DURATION_MS,
			victims,
		};
		this.ruptureDamageAcc = 0;
		// The cut on application: the cast lands as a hit on everyone.
		for (const id of victims) {
			const v = this.players.get(id);
			if (v)
				this.damage(
					v,
					RUPTURE_CAST_DAMAGE,
					caster.id,
					false,
					"bullet",
					"rupture",
				);
		}
		console.log(
			`[ULT] rupture ${this.rupture.id} on ${victims.length} fighters`,
		);
	}

	/**
	 * Bleed the ruptured: every pixel a victim's body travelled since last tick
	 * is owed, and the debt is paid in whole HP every `RUPTURE_TICK_MS`.
	 */
	private tickRupture(dt: number) {
		const r = this.rupture;
		if (!r) return;
		r.remainingMs -= dt * MS_PER_SECOND;
		for (const id of r.victims) {
			const v = this.players.get(id);
			const track = this.ruptureTrack.get(id);
			if (!v || !track || !v.alive) continue;
			track.owed += ruptureBleed(v.state.x - track.x, v.state.y - track.y);
			track.x = v.state.x;
			track.y = v.state.y;
		}
		this.ruptureDamageAcc += dt * MS_PER_SECOND;
		const payday =
			this.ruptureDamageAcc >= RUPTURE_TICK_MS || r.remainingMs <= 0;
		if (payday) {
			this.ruptureDamageAcc = 0;
			for (const id of r.victims.slice()) {
				const v = this.players.get(id);
				const track = this.ruptureTrack.get(id);
				if (!v || !track) continue;
				const whole = Math.floor(track.owed);
				if (whole <= 0) continue;
				track.owed -= whole;
				// The curse pays nobody, like every ultimate.
				this.damage(v, whole, r.ownerId, false, "bullet", "rupture");
			}
		}
		r.victims = r.victims.filter((id) => this.players.get(id)?.alive === true);
		if (r.remainingMs <= 0 || r.victims.length === 0) {
			this.rupture = null;
			this.ruptureTrack.clear();
		}
	}

	/**
	 * Credit an ultimate deny: the DENY splash, the scoreboard counter and
	 * the Play-of-the-Game note, in one place.
	 *
	 * A deny is anytime one fighter's action ends another's ultimate early
	 * with the meter already spent — a guard catching the grenade, a kill
	 * mid-hold, a knockdown or dragon cutting a blossom short, a hole swallowing
	 * a dragon ride. The consequence (meter gone, channel over) already
	 * travelled in state; this is the loud part, effects only like a melee
	 * event. A dropped datagram costs a caption, never a fact.
	 */
	private creditDeny(denierId: string, victimId: string, reason: string) {
		const denier = this.players.get(denierId);
		const victim = this.players.get(victimId);
		if (!denier || !victim) return;
		console.log(
			`[DENY] ${denier.name} denied ${victim.name}'s ultimate (${reason})`,
		);
		this.potg.note(
			this.potgClockMs,
			"deny",
			{ id: denier.id, name: denier.name },
			{ id: victim.id, name: victim.name },
		);
		this.denies.push({
			denierId: denier.id,
			x: denier.state.x + PLAYER_WIDTH / 2,
			y: denier.state.y + PLAYER_HEIGHT / 2,
		});
		denier.denies++;
	}

	/**
	 * Try to use the item, on the press of the item button. Silently refused
	 * when the conditions are not met, exactly like `tryCastUltimate` — every
	 * refusal is a state the player can already see.
	 */
	private tryUseItem(player: ConnectedPlayer) {
		const item = kitFor(player.hero).item;
		if (player.itemCharges <= 0) return;
		if (!player.alive || this.phase !== "live") return;
		if (isFrozen(player.state)) return;
		if (isStunned(player.state) || isKnockedDown(player.state)) return;
		if (this.cinematic) return;

		// The charge is spent up front, so a player who disconnects mid-throw
		// does not come back armed. The item is a finite resource on purpose.
		player.itemCharges--;
		console.log(
			`[ITEM] ${player.name} uses ${item.id} (${player.itemCharges} left)`,
		);

		if (item.id === "he-grenade") {
			this.heGrenades.push(
				launchHeGrenade(
					this.nextItemId++,
					player.id,
					player.state.x + PLAYER_WIDTH / 2,
					player.state.y + PLAYER_HEIGHT / 2,
					player.lastInput.aimAngle,
					player.team,
				),
			);
			return;
		}

		// The smoke canister arcs like the HE and blooms where its fuse ends.
		// Unlike the HE it never detonates on a fighter or on geometry — the
		// throw is a lob, the fuse is the bloom, and the cloud does the work.
		if (item.id === "smoke-grenade") {
			this.smokeGrenades.push(
				launchSmokeGrenade(
					this.nextItemId++,
					player.id,
					player.state.x + PLAYER_WIDTH / 2,
					player.state.y + PLAYER_HEIGHT / 2,
					player.lastInput.aimAngle,
					player.team,
				),
			);
			return;
		}

		// The trap is *thrown*, from the air as happily as from the floor: a
		// canister arcs out of the hand under its own gravity — inheriting the
		// thrower's momentum, so a throw out of a dash or a fall carries — and
		// plants into an armed trap where it touches the ground. Aiming the
		// landing patch is the skill; the arc is the counterplay, because
		// everybody gets to watch it come down.
		this.trapCanisters.push(
			launchTrapCanister(
				this.nextItemId++,
				player.id,
				player.state.x + PLAYER_WIDTH / 2,
				player.state.y + PLAYER_HEIGHT / 2,
				player.lastInput.aimAngle,
				player.state.vx,
				player.state.vy,
				player.team,
			),
		);
	}

	/**
	 * Advance one fighter's auto-reload, given the input that was just
	 * simulated.
	 *
	 * The state (`ammo`, `reloadTimer`) rides the wire so every client draws
	 * it, but only this side ticks it — the fire that spends a round is this
	 * side's decision, so the reload is too. The rule is the shared pure
	 * `tickReload`; this is the one gate that function cannot know about,
	 * because it lives here with the fighter, not in the state: a dead,
	 * frozen or disabled fighter reloads nothing.
	 */
	private tickReload(player: ConnectedPlayer, input: PlayerInput, dt: number) {
		const s = player.state;
		if (!player.alive || isFrozen(s) || isStunned(s) || isKnockedDown(s)) {
			s.reloadTimer = 0;
			return;
		}
		tickReload(s, input, kitFor(player.hero), dt);
	}

	/**
	 * The magazine and the reserve are a per-life resource: refilled on every
	 * new life, so a dry gun is dry only until death.
	 */
	private refillMagazine(player: ConnectedPlayer) {
		const ranged = kitFor(player.hero).ranged;
		player.state.ammo = ranged.magazine;
		player.state.reserveRounds = reserveRoundsFor(ranged);
		player.state.reloadTimer = 0;
	}

	/**
	 * The map's supply: respawn the taken packs, and let anybody standing on an
	 * available one take it.
	 *
	 * The server is the only judge, exactly like a hit. A pack is consumed only
	 * when it would *do* something — a full fighter leaves it for somebody who
	 * needs it — and the loaded magazine is untouched: the reserve refills and
	 * the auto-reload pulls from it, the same rule a death follows.
	 */
	private tickAmmoPacks(dt: number) {
		if (this.ammoPacks.length === 0) return;
		// A ceremony owns the arena; nobody is shopping through it.
		if (this.phase !== "live") return;
		const dtMs = dt * MS_PER_SECOND;
		for (const pack of this.ammoPacks) {
			if (!pack.available) {
				pack.respawnTimer -= dtMs;
				if (pack.respawnTimer <= 0) {
					pack.available = true;
					pack.respawnTimer = 0;
				}
				continue;
			}
			for (const player of this.players.values()) {
				if (!player.alive || player.hp <= 0) continue;
				if (!ammoPackReach(pack, player.state.x, player.state.y)) continue;
				const kit = kitFor(player.hero);
				// The loaded magazine is not part of the pack's business: it
				// refills the reserve and the charges, and the auto-reload pulls
				// from the reserve exactly as after a death.
				const current = {
					reserveRounds: player.state.reserveRounds,
					itemCharges: player.itemCharges,
				};
				if (!ammoPackUseful(current, kit.ranged, kit.item)) continue;
				const gain = takeAmmoPack(current, kit.ranged, kit.item);
				player.state.reserveRounds = gain.reserveRounds;
				player.itemCharges = gain.itemCharges;
				pack.available = false;
				pack.respawnTimer = CP_AMMO_PACK_RESPAWN_MS;
				this.ammoPickups.push({
					playerId: player.id,
					x: pack.x,
					y: pack.y,
				});
				console.log(
					`[PACK] ${player.name} takes ammo (${player.state.reserveRounds} reserve, ${player.itemCharges} items)`,
				);
				break;
			}
		}
	}

	/** Advance HE grenades, smoke canisters, the clouds, the traps and the canisters in flight. */
	private tickItems(dt: number) {
		this.tickHeGrenades(dt);
		this.tickSmokeGrenades(dt);
		this.tickSmokeClouds(dt);
		// The spring runs before the planting: a canister that lands this tick
		// becomes an armed trap only for the *next* tick's `tickPlayer`, so the
		// fighter standing on it gets the lock first and the spring (damage,
		// destruction) follows it — never the other way around, which would
		// destroy a trap on the same tick it planted without ever locking
		// anybody.
		this.tickTraps(dt);
		this.tickTrapCanisters(dt);
	}

	private tickHeGrenades(dt: number) {
		if (this.heGrenades.length === 0) return;

		// Compact in place, exactly like the bullets: a grenade that ends this
		// tick is removed by not being kept.
		let kept = 0;
		for (const g of this.heGrenades) {
			tickHeGrenade(g, dt, this.world);

			let touched = false;
			for (const player of this.players.values()) {
				if (!player.alive) continue;
				if (
					!heGrenadeTouches(
						g,
						player.id,
						player.state.x,
						player.state.y,
						player.team,
					)
				) {
					continue;
				}
				touched = true;
				break;
			}

			// The HE is not deniable: a direct hit on a hostile fighter goes off
			// on them. Geometry is a bounce, never a detonation — the fuse is
			// what a bounced throw spends.
			if (!heGrenadeEnd(g, touched)) {
				this.heGrenades[kept++] = g;
				continue;
			}
			this.explodeHeGrenade(g);
		}
		this.heGrenades.length = kept;
	}

	private explodeHeGrenade(g: HeGrenadeState) {
		this.explosions.push({ x: g.x, y: g.y, radius: HE_GRENADE_RADIUS });
		console.log(
			`[ITEM] HE grenade ${g.id} detonates at ${Math.round(g.x)},${Math.round(g.y)}`,
		);
		for (const player of this.players.values()) {
			if (!player.alive) continue;
			// The friendly-fire rule, asked the same way every weapon asks it.
			// The thrower and their teammates walk out of their own blast.
			if (player.id === g.ownerId) continue;
			if (!hostile(g.ownerTeam, player.team)) continue;
			const dx = g.x - (player.state.x + PLAYER_WIDTH / 2);
			const dy = g.y - (player.state.y + PLAYER_HEIGHT / 2);
			const dist = Math.hypot(dx, dy);
			const damage = heBlastDamage(dist);
			if (damage <= 0) continue;
			// The HE feeds the meter like a bullet: it is an ordinary weapon, not
			// an ultimate, and the Overwatch economy pays for participation.
			this.damage(player, damage, g.ownerId, true, "bullet", "grenade");
		}
	}

	/**
	 * Advance the smoke canisters in flight. The canister never detonates — it
	 * bounces until its fuse runs out, and then it **blooms**: a cloud is
	 * anchored at wherever it is, clamped into the arena.
	 */
	private tickSmokeGrenades(dt: number) {
		if (this.smokeGrenades.length === 0) return;

		let kept = 0;
		for (const g of this.smokeGrenades) {
			tickSmokeGrenade(g, dt, this.world);
			if (!smokeGrenadeEnd(g)) {
				this.smokeGrenades[kept++] = g;
				continue;
			}
			const point = clampSmokePoint(g.x, g.y, this.world);
			this.smokeClouds.push({
				id: g.id,
				ownerId: g.ownerId,
				ownerTeam: g.ownerTeam,
				x: point.x,
				y: point.y,
				remainingMs: SMOKE_DURATION_MS,
			});
			console.log(
				`[ITEM] smoke ${g.id} blooms at ${Math.round(point.x)},${Math.round(point.y)}`,
			);
		}
		this.smokeGrenades.length = kept;
	}

	/**
	 * Count the clouds down. A cloud affects vision only — nothing here is fed
	 * into any `tickPlayer` — so its whole server life is a timer and a place.
	 * A cloud is never consumed by a fighter standing in it; it expires when
	 * its clock runs out, or when its owner leaves the match.
	 */
	private tickSmokeClouds(dt: number) {
		if (this.smokeClouds.length === 0) return;
		let kept = 0;
		for (const c of this.smokeClouds) {
			c.remainingMs -= dt * MS_PER_SECOND;
			if (c.remainingMs > 0 && this.players.has(c.ownerId)) {
				this.smokeClouds[kept++] = c;
			}
		}
		this.smokeClouds.length = kept;
	}

	/**
	 * The storm: count it down, and every `BLOSSOM_TICK_MS` deal the interval
	 * damage to every hostile fighter inside the ring with line of sight.
	 *
	 * The caster's own channel lives in their `PlayerPosition.blossomTimer`,
	 * which both sides tick — so the *area* can trust it: when that timer hits
	 * zero (a knockdown — the one interrupt), the field is over on the same
	 * tick every client predicted. Death ends it too: a dead caster is not a
	 * spinning one, and their storm leaves with them.
	 */
	private tickBlossom(dt: number) {
		const field = this.blossom;
		if (!field) return;

		const caster = this.players.get(field.ownerId);
		if (!caster?.alive || caster.state.blossomTimer <= 0) {
			this.blossom = null;
			return;
		}

		field.remainingMs -= dt * MS_PER_SECOND;
		if (field.remainingMs <= 0) {
			this.blossom = null;
			return;
		}

		this.blossomDamageAcc += dt * MS_PER_SECOND;
		if (this.blossomDamageAcc < BLOSSOM_TICK_MS) return;
		this.blossomDamageAcc -= BLOSSOM_TICK_MS;

		for (const player of this.players.values()) {
			if (!player.alive) continue;
			// The friendly-fire rule and the "is it in the ring with a
			// corridor" test both come from the shared module, so the damage
			// can never disagree with the ring the client predicted.
			if (
				!blossomSweeps(
					field,
					player.id,
					player.team,
					player.state.x,
					player.state.y,
					this.world,
				)
			) {
				continue;
			}
			// The storm feeds nobody — `paysCharge: false` skips the caster's
			// charge and marks the kill credit non-paying too, exactly like the
			// hole.
			this.damage(
				player,
				BLOSSOM_TICK_DAMAGE,
				field.ownerId,
				false,
				"bullet",
				"blossom",
			);
		}
	}

	/**
	 * Spring the traps. A trap catches the hostile fighters whose feet cross
	 * its patch; the lock itself was already set by the shared `tickPlayer` —
	 * this is the *consequence*, which only the server may own: the trap is
	 * destroyed, the little bit of damage is dealt, and the caption is sent.
	 * A trap is single-use, so springing removes it from the world.
	 */
	private tickTraps(dt: number) {
		if (this.traps.length === 0) return;
		// Compact in place: a sprung trap is destroyed by not being kept.
		let kept = 0;
		for (const trap of this.traps) {
			// On the one tick it springs, a trap catches everyone standing in it
			// — anyone who "stepped in" that moment.
			let sprung = false;
			for (const player of this.players.values()) {
				if (!player.alive) continue;
				// Same filter `tickPlayer` was handed: never the owner, never a
				// teammate. The overlap test is the same shared function, so the
				// server's trigger can never disagree with the lock the client
				// predicted.
				if (trapFor([trap], player.id, player.team).length === 0) continue;
				if (!trapCatches(trap, player.state.x, player.state.y)) continue;
				sprung = true;
				this.rootedEvents.push({
					victimId: player.id,
					ownerId: trap.ownerId,
					x: player.state.x,
					y: player.state.y,
				});
				this.damage(player, TRAP_DAMAGE, trap.ownerId, true, "bullet", "trap");
			}
			if (sprung) {
				console.log(`[ITEM] trap ${trap.id} springs and is spent`);
				continue;
			}
			tickTrapArming(trap, dt);
			this.traps[kept++] = trap;
		}
		this.traps.length = kept;
	}

	/**
	 * Advance the trap canisters in flight. A canister that touches the floor
	 * **plants**: it becomes a trap, arming at its landing spot, carrying the
	 * thrower's side, and the flight is over. Compact in place, like the
	 * grenades.
	 */
	private tickTrapCanisters(dt: number) {
		if (this.trapCanisters.length === 0) return;
		let kept = 0;
		for (const c of this.trapCanisters) {
			if (tickTrapCanister(c, dt, this.world)) {
				// The canister's box bottoms out on the floor, so the trap's
				// patch sits at the landing spot's floor line — the same "feet
				// level" `placeTrap` used to hand the server.
				this.traps.push({
					id: c.id,
					ownerId: c.ownerId,
					ownerTeam: c.ownerTeam,
					x: c.x,
					y: c.y + TRAP_COLLIDE_R,
					armMs: TRAP_ARM_MS,
				});
				continue;
			}
			this.trapCanisters[kept++] = c;
		}
		this.trapCanisters.length = kept;
	}

	/** Advance grenades in flight and the open singularity. */
	private tickUltimate(dt: number) {
		this.tickGrenades(dt);
		this.tickSingularity(dt);

		// The passive trickle, paid only to the living. Damage-based charge is paid
		// where the damage is counted, in `damage`.
		const passive = ULT_PASSIVE_PER_SEC * dt;
		for (const player of this.players.values()) {
			if (player.alive) this.grantUlt(player, passive);
			// The practice-room floor. No-op in a real match, where it is zero.
			if (player.ult < this.startUltCharge)
				player.ult = Math.min(
					this.startUltCharge,
					ultCap(kitFor(player.hero).ultimate),
				);
		}
	}

	private tickGrenades(dt: number) {
		if (this.grenades.length === 0) return;

		// Compact in place, exactly like the bullets: a grenade that ends this tick
		// is removed by not being kept, so there is no splice inside the loop.
		let kept = 0;
		for (const g of this.grenades) {
			tickGrenade(g, dt);

			let touched = false;
			let denied = false;
			for (const player of this.players.values()) {
				if (!player.alive) continue;
				if (
					!grenadeTouches(
						g,
						player.id,
						player.state.x,
						player.state.y,
						player.team,
					)
				) {
					continue;
				}
				// The sword guard is the universal deny: a blocking defender facing
				// the throw catches the grenade like a bullet, and the ultimate is
				// gone — the meter was spent at the release, and the hole never
				// opens. One deny event, over the fighter who blocked it.
				if (blocksUltimate(player.state, g.vx)) {
					console.log(`[ULT] grenade ${g.id} DENIED by ${player.name}`);
					// The other kind of deny, and worth exactly as much: the meter was
					// spent, the hole never opens, and one fighter's guard is why.
					this.potg.note(
						this.potgClockMs,
						"deny",
						{ id: player.id, name: player.name },
						{ id: g.ownerId, name: this.players.get(g.ownerId)?.name ?? "" },
					);
					this.denies.push({
						denierId: player.id,
						x: player.state.x + PLAYER_WIDTH / 2,
						y: player.state.y + PLAYER_HEIGHT / 2,
					});
					player.denies++;
					denied = true;
					break;
				}
				touched = true;
				break;
			}
			// A denied grenade opens nothing: it is dropped here, before
			// `grenadeEnd` gets a say, because the deny is decided by who was
			// blocking at contact rather than by where the flight happened to be.
			if (denied) continue;

			const end = grenadeEnd(g, this.world, touched);
			if (end === null) {
				this.grenades[kept++] = g;
				continue;
			}
			// A fizzle is the miss the ability is balanced around: out of the top of
			// the world, no hole, nothing to show for it.
			if (end !== "fizzle") this.openSingularity(g);
			else console.log(`[ULT] grenade ${g.id} fizzled out of the world`);
		}
		this.grenades.length = kept;
	}

	private openSingularity(g: GrenadeState) {
		this.singularity = {
			id: g.id,
			ownerId: g.ownerId,
			// Carried from the grenade rather than looked up: the caster may already
			// have left the room by the time their throw lands, and a hole that
			// forgot whose side it was on would start eating their own team.
			ownerTeam: g.ownerTeam,
			// Clamped into the arena.
			//
			// A grenade that leaves through a side wall is detonated by `grenadeEnd`
			// at the point it was last seen, which is outside the world — and a hole
			// centred at x=-40 is half a hole, drawn off-screen, that still reaches
			// 128px into the room. Found by `scripts/ultimate-probe.ts`, which threw
			// one into the left wall and reported a singularity outside its own arena.
			// The wall *is* where it hit, so the boundary is the honest place for it.
			x: Math.max(this.world.left, Math.min(g.x, this.world.right)),
			y: Math.max(this.world.top, Math.min(g.y, this.world.bottom)),
			remainingMs: SINGULARITY_DURATION_MS,
		};
		// Damage lands on the first interval, not on the frame it opens: a hole that
		// hit for 5 the instant it appeared would make the throw itself the damage,
		// and the point is the hold.
		this.singularityDamageAcc = 0;
		console.log(
			`[ULT] singularity ${g.id} at ${Math.round(g.x)},${Math.round(g.y)}`,
		);
	}

	private tickSingularity(dt: number) {
		const field = this.singularity;
		if (!field) return;

		field.remainingMs -= dt * MS_PER_SECOND;
		if (field.remainingMs <= 0) {
			this.singularity = null;
			return;
		}

		this.singularityDamageAcc += dt * MS_PER_SECOND;
		if (this.singularityDamageAcc < SINGULARITY_DAMAGE_INTERVAL_MS) return;
		this.singularityDamageAcc -= SINGULARITY_DAMAGE_INTERVAL_MS;

		for (const player of this.players.values()) {
			if (!player.alive) continue;
			// The friendly-fire rule and the "is it holding them" test both come from
			// the shared module, so the damage can never disagree with the pull the
			// client is predicting. `fieldFor` returns null for the caster, and a null
			// field grips nobody.
			const mine = fieldFor(field, player.id, player.team);
			if (singularityGrip(mine, player.state.x, player.state.y) !== "held") {
				continue;
			}
			// The hole does not feed the meter — `paysCharge: false` skips the
			// caster's charge and marks the kill credit non-paying too.
			this.damage(
				player,
				SINGULARITY_TICK_DAMAGE,
				field.ownerId,
				false,
				"singularity",
				"hole",
			);
		}
	}

	/**
	 * Put everyone back at a spawn point at once.
	 *
	 * The whole-arena reset: a new match, or a training scenario restarting. An
	 * individual death goes through `respawn` instead — resetting sixteen fighters
	 * because one of them lost a duel is exactly what a deathmatch is not.
	 */
	private resetPlayers(announce = true) {
		const cfg = this.trainingConfig;
		// A new round is a new line: half a capture from the last round is not a
		// head start, and the spawn screens must be chosen from the reset
		// ownership or a side would start next to the point it no longer owns.
		if (this.mode === "5cp") {
			this.controlPoints = initialControlPoints();
			this.controlOvertime = false;
		}
		if (this.autoBalance && this.mode !== "ffa" && !cfg) {
			this.applyAutoBalance(true, false);
		}
		// Spawns are chosen one at a time against the points already handed out, so
		// a match never starts with two fighters inside each other — which the
		// depenetrator would resolve by shoving one of them sideways on tick one, on
		// every client, at once.
		const taken: { x: number; y: number }[] = [];
		this.channelIds.forEach((id) => {
			const p = this.players.get(id);
			if (!p) return;
			// In a training room the spawns are part of the scenario: a backstab test
			// needs a known separation, and a determinism check needs two runs to
			// start from the same two points.
			const spawn: SpawnPoint = cfg
				? p.dummy
					? {
							...cfg.spawn.dummy,
							facing: cfg.spawn.dummy.x >= cfg.spawn.player.x ? -1 : 1,
						}
					: {
							...cfg.spawn.player,
							facing: cfg.spawn.player.x <= cfg.spawn.dummy.x ? 1 : -1,
						}
				: p.team === null
					? pickSpawn(taken, this.world)
					: // A team starts a round together, on its own side and facing the
						// other one. Sides swapping ends between rounds was considered
						// and rejected: the arena is mirrored per screen, so the two
						// ends are already the same fight from either side, and swapping
						// would only cost every player their sense of which way the
						// enemy is.
						this.teamSpawn(p.team, taken);
			taken.push({ x: spawn.x, y: spawn.y });

			p.state = createPlayerState(spawn.x, spawn.y, spawn.facing);
			// Planted for the countdown. Zero outside team deathmatch, so every
			// other reset in the game behaves exactly as it always has.
			p.state.freezeTimer = this.mode === "ffa" ? 0 : this.freezeTimeMs;
			p.hp = (p.dummy && cfg?.dummyHp) || HEROES[p.hero].maxHp;
			p.alive = true;
			p.respawnTimer = 0;
			p.lastHurtBy = null;
			p.lastHurtCause = "bullet";
			p.lastAttackTime = 0;
			p.pendingThrowCharge = null;
			this.discardQueue(p);
			p.pendingInput = null;
			p.tickInput = null;
			p.simulatedIntent = null;
			// A new round is a new life for the items too: everyone gets their
			// full kit again, and every trap on the floor is gone with the round
			// that placed it.
			p.itemCharges = kitFor(p.hero).item.maxCharges;
			p.itemHeld = false;
			// A hero change queued in the Esc menu lands at the round boundary:
			// a new round is a new life, and the new life plays the new hero.
			this.applyPendingHero(p);
			this.refillMagazine(p);
			p.potgBurst = { damage: 0, absorbed: 0 };
			if (p.brain) p.brain = new EnemyBrain(botConfig(), this.world, p.hero);
		});
		this.bullets = [];
		this.meleeEvents.length = 0;
		this.denies.length = 0;
		this.killEvents.length = 0;
		this.traps = [];
		this.trapCanisters.length = 0;
		this.heGrenades.length = 0;
		this.smokeGrenades.length = 0;
		this.smokeClouds.length = 0;
		this.explosions.length = 0;
		this.rootedEvents.length = 0;
		this.blockedBullets.length = 0;
		// A new round is a fresh map: every pack is back, including one somebody
		// was standing on when the whistle went.
		for (const pack of this.ammoPacks) {
			pack.available = true;
			pack.respawnTimer = 0;
		}
		this.ammoPickups.length = 0;
		this.resetTimer = -1;
		// The room's copy of the same countdown the fighters are carrying.
		this.roundFreezeMs = this.mode === "ffa" ? 0 : this.freezeTimeMs;
		// A hole left open across a reset would grab fighters at their spawns, and a
		// cinematic left running would freeze a match that has just started. Charge
		// is *not* cleared here: `restartMatch` owns that, because a training-room
		// reset should not confiscate an ult somebody spent two minutes earning.
		this.grenades.length = 0;
		this.singularity = null;
		this.blossom = null;
		this.blossomDamageAcc = 0;
		this.rupture = null;
		this.ruptureTrack.clear();
		this.pendingRupture = null;
		this.axes = [];
		this.axeHits.length = 0;
		this.cinematic = null;
		this.pendingThrow = null;
		this.pendingDragon = null;
		this.pendingBlossom = null;
		this.cinematicGraceMs = 0;

		// Tell clients explicitly. A respawn is a legitimate discontinuity, and
		// announcing it beats every client guessing from a distance threshold.
		if (announce) this.broadcastReliable("round-reset", { t: Date.now() });
	}

	broadcast(event: string, data: object) {
		for (const player of this.players.values()) {
			player.channel?.emit(event, data);
		}
	}

	/**
	 * Broadcast a one-shot announcement until it lands.
	 *
	 * For messages with no second chance and no fallback — the podium, a match
	 * restart, the training room's echo. See `RELIABLE` in `online/types.ts` for
	 * which messages qualify and, more importantly, which deliberately do not.
	 */
	private broadcastReliable(event: string, data: object) {
		for (const player of this.players.values()) {
			player.channel?.emit(event, data, RELIABLE);
		}
	}

	/**
	 * Give the reel this tick. See `PlayOfTheGame.ts` for why it is every tick
	 * and not every broadcast. A waiting room is not footage, and a training
	 * room has no match to end.
	 */
	private film() {
		if (this.phase === "waiting" || this.isTrainingRoom) return;
		this.potg.capture(this.potgClockMs, this.snapshot, (id) => {
			const p = this.players.get(id);
			return {
				id,
				name: p?.name ?? id,
				team: p?.team ?? null,
				bot: p?.brain !== null && p?.brain !== undefined,
			};
		});
	}

	/** Everybody's copy of the next-match decision, at most once a broadcast. */
	private flushNextMatch() {
		if (!this.nextDirty) return;
		this.nextDirty = false;
		if (this.isTrainingRoom) return;
		const voters = this.humanCount;
		for (const p of this.players.values()) {
			p.channel?.emit("next-match", this.next.stateFor(p.id, voters), RELIABLE);
		}
	}

	private broadcastState() {
		this.flushNextMatch();
		// Alongside the snapshot rather than on its own clock, and only when
		// something in it changed — a training room is an ordinary match, and its
		// extra channel should not run hotter than the state it annotates.
		this.emitTrainingState();

		const snap = this.snapshot;
		// Serialize once for the room, then hand the exact wire JSON to every
		// channel as a raw string. `channel.emit("state", snap)` would make Geckos
		// run `JSON.stringify` once per human at 20Hz — at 32 humans that is 32
		// identical full-snapshot serializations per broadcast. The client's
		// parser reads `{"state":...}` from the raw string into the same "state"
		// event, so the protocol bytes on the wire are unchanged.
		const wire = JSON.stringify({ state: snap });
		for (const player of this.players.values()) {
			if (player.channel !== null) player.channel.raw.emit(wire);
			player.cushion = Number.POSITIVE_INFINITY;
		}
		// Melee events are one-shot. Cleared unconditionally, so a room with no
		// listening humans does not accumulate them forever.
		this.meleeEvents.length = 0;
		this.denies.length = 0;
		// Frags are the same shape, drained for the same reason.
		this.killEvents.length = 0;
		// Item events are the same shape, and cleared for the same reason.
		this.explosions.length = 0;
		this.rootedEvents.length = 0;
		// The guard's bullet blocks are the same shape again, cleared here too.
		this.blockedBullets.length = 0;
		// Ammo pickups are the same shape: the sound and the pop fire once.
		this.ammoPickups.length = 0;
		// Axe strikes too.
		this.axeHits.length = 0;
	}
}
