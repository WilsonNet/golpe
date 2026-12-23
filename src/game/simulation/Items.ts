/**
 * Items: the third member of a hero kit, beside the melee weapon and the
 * ranged weapon. See specs/items.md.
 *
 * Like weapons, items are **not unique to a hero**: Lia throws an HE grenade,
 * Anands throws a trap, and a future hero could carry either. Unlike weapons —
 * and like the ultimate — every use is a **server decision**, because a use
 * spends a charge only the server counts: it decides whether the fighter was
 * alive, unfrozen and not stunned, and it owns the consequence (the grenade,
 * the trap, the damage). The client never predicts a throw or a placement; it
 * learns of them from the snapshot, exactly like bullets.
 *
 * The one thing the client *does* predict is a trap's effect. The trap is a
 * world object (like the black hole) whose trigger sets `rootTimer` in
 * `PlayerPosition` — inside `tickPlayer`, on both sides — so a caught fighter's
 * own client reels exactly as the server's does. The friendly-fire rule is the
 * same single predicate every weapon asks (`hostile`), and the caster's own
 * trap never catches them.
 *
 * Everything here is pure and shared: no wall clock, no randomness, no
 * rendering. The server owns the damage and the charges; this module owns the
 * physics both sides must agree on.
 */

import {
	GROUND_SLIDE_FRICTION,
	HE_COLLIDE_R,
	HE_GRENADE_FUSE_MS,
	HE_GRENADE_GRAVITY,
	HE_GRENADE_MAX_DAMAGE,
	HE_GRENADE_RADIUS,
	HE_GRENADE_SPEED,
	HE_GRENADE_TOUCH_PX,
	HE_REST_VY,
	HE_RESTITUTION,
	ITEMS,
	ROOT_MS,
	SMOKE_COLLIDE_R,
	SMOKE_DURATION_MS,
	SMOKE_GRENADE_FUSE_MS,
	SMOKE_GRENADE_GRAVITY,
	SMOKE_GRENADE_SPEED,
	SMOKE_PUFF_SCALE,
	SMOKE_RADIUS,
	SMOKE_REST_VY,
	SMOKE_RESTITUTION,
	TRAP_ARM_MS,
	TRAP_COLLIDE_R,
	TRAP_DAMAGE,
	TRAP_RADIUS,
	TRAP_THROW_GRAVITY,
	TRAP_THROW_SPEED,
} from "../../tweakables/items.js";
import {
	DEFAULT_WORLD,
	PLAYER_HEIGHT,
	PLAYER_WIDTH,
	pointInAnyPlatform,
	type Rect,
	type World,
} from "./Arena.js";
import { type MovingBox, moveAndCollide } from "./Collision.js";
import { hostile, sameTeam, type TeamId } from "./Teams.js";
import { MS_PER_SECOND } from "./units.js";

/** The quadratic's discriminant coefficient: b² − 4ac for a=½g·dx²/v². */
const DISCRIMINANT_FACTOR = 4;
/** The maximum-lob fallback: 45° when the target is past the canister's range. */
const MAX_LOB_ANGLE = Math.atan(1);

export {
	HE_GRENADE_FUSE_MS,
	HE_GRENADE_GRAVITY,
	HE_GRENADE_MAX_DAMAGE,
	HE_GRENADE_RADIUS,
	HE_GRENADE_SPEED,
	ITEMS,
	ROOT_MS,
	SMOKE_DURATION_MS,
	SMOKE_GRENADE_FUSE_MS,
	SMOKE_GRENADE_GRAVITY,
	SMOKE_GRENADE_SPEED,
	SMOKE_PUFF_SCALE,
	SMOKE_RADIUS,
	TRAP_ARM_MS,
	TRAP_COLLIDE_R,
	TRAP_DAMAGE,
	TRAP_RADIUS,
	TRAP_THROW_GRAVITY,
	TRAP_THROW_SPEED,
};

// ---------------------------------------------------------------------------
// The registry
// ---------------------------------------------------------------------------

/** An HE grenade in flight. Server-owned, like a bullet. */
export interface HeGrenadeState {
	id: number;
	ownerId: string;
	/** The thrower's side, so a lob never detonates on a teammate. */
	ownerTeam: TeamId | null;
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** ms of fuse remaining. */
	fuseMs: number;
}

export function launchHeGrenade(
	id: number,
	ownerId: string,
	x: number,
	y: number,
	angle: number,
	ownerTeam: TeamId | null = null,
): HeGrenadeState {
	return {
		id,
		ownerId,
		ownerTeam,
		x,
		y,
		vx: Math.cos(angle) * HE_GRENADE_SPEED,
		vy: Math.sin(angle) * HE_GRENADE_SPEED,
		fuseMs: HE_GRENADE_FUSE_MS,
	};
}

/**
 * Advance one grenade, resolving it against the world. Mutates in place, like
 * `tickBullet`.
 *
 * A grenade **bounces**: it reflects off walls, the floor and the ceiling,
 * keeping `HE_RESTITUTION` of its speed each time — the CS throw, where a
 * grenade banked off a corner is a real play. It never stops until the fuse
 * runs out or it touches a hostile fighter, because stopping on contact is what
 * made every throw a point-blank explosion and the bounce dead. Deterministic
 * and shared, so the client's dead-reckon bounces in exactly the same places.
 */
export function tickHeGrenade(
	g: HeGrenadeState,
	dt: number,
	world: World = DEFAULT_WORLD,
): void {
	g.vy += HE_GRENADE_GRAVITY * dt;
	const r = HE_COLLIDE_R;
	const box: MovingBox = { x: g.x - r, y: g.y - r, w: r * 2, h: r * 2 };
	const contacts = moveAndCollide(box, g.vx * dt, g.vy * dt, world);
	g.x = box.x + r;
	g.y = box.y + r;
	if (contacts.wall !== "none") g.vx = -g.vx * HE_RESTITUTION;
	if (contacts.grounded || contacts.ceiling) {
		g.vy = -g.vy * HE_RESTITUTION;
		// A ground hit scrubs horizontal speed, like a grenade rolling after a
		// bounce, so a long fuse does not slide it across the arena.
		if (contacts.grounded) g.vx *= GROUND_SLIDE_FRICTION;
		// A bounce too small to matter is a stop: settle on the floor and let
		// the fuse do the rest.
		if (contacts.grounded && Math.abs(g.vy) < HE_REST_VY) g.vy = 0;
	}
	g.fuseMs -= dt * MS_PER_SECOND;
}

/**
 * Has this grenade's flight ended (detonate) or not?
 *
 * The HE detonates on a hostile fighter it touches, or when the fuse runs out.
 * It does **not** detonate on geometry — it bounces, and the fuse is what a
 * bounced throw spends. `moveAndCollide` keeps it inside the world, so there is
 * no out-of-bounds case left to invent one for.
 */
export function heGrenadeEnd(
	g: HeGrenadeState,
	touchedFighter: boolean,
): boolean {
	if (touchedFighter) return true;
	return g.fuseMs <= 0;
}

/**
 * Does the grenade overlap this fighter's body?
 *
 * The thrower is never a target, and neither is anyone on their side — the same
 * friendly-fire rule the ultimate grenade uses. It passes through them and
 * detonates where it was aimed.
 */
export function heGrenadeTouches(
	g: HeGrenadeState,
	fighterId: string,
	x: number,
	y: number,
	fighterTeam: TeamId | null = null,
): boolean {
	if (fighterId === g.ownerId) return false;
	if (!hostile(g.ownerTeam, fighterTeam)) return false;
	const m = HE_GRENADE_TOUCH_PX;
	return (
		g.x > x - m &&
		g.x < x + PLAYER_WIDTH + m &&
		g.y > y - m &&
		g.y < y + PLAYER_HEIGHT + m
	);
}

/** CS's falloff: full at the epicentre, nothing at the edge. */
export function heBlastDamage(distPx: number): number {
	if (distPx >= HE_GRENADE_RADIUS) return 0;
	const frac = 1 - distPx / HE_GRENADE_RADIUS;
	return Math.max(0, Math.round(HE_GRENADE_MAX_DAMAGE * frac));
}

/**
 * A trap on the floor. World state, like the singularity: it travels in the
 * snapshot, the client predicts its effect through `tickPlayer`, and it is
 * **single-use** — nothing can destroy it before it springs, but the moment it
 * catches somebody it bursts into particles and is gone, exactly like a Dota
 * mine. A trap is on the floor, arming or armed, or it no longer exists; there
 * is no spent state to draw.
 *
 * The armed trap is the *second* act of the item: the first is the thrown
 * `TrapCanister` that arcs out of the hand and plants into one of these where
 * it touches the floor.
 */
export interface Trap {
	id: number;
	ownerId: string;
	ownerTeam: TeamId | null;
	/** Centre, in world coordinates — not a body's top-left. */
	x: number;
	y: number;
	/** ms until it can catch anybody. 0 is armed. See `TRAP_ARM_MS`. */
	armMs: number;
}

/**
 * Run a mine's fuse down. Called **after** the tick's catches on both sides, so
 * the lock and its consequence always judge the same mine by the same number.
 */
export function tickTrapArming(t: { armMs: number }, dt: number) {
	t.armMs = Math.max(0, t.armMs - dt * MS_PER_SECOND);
}

/**
 * A trap canister in flight. Server-owned, dead-reckoned like a bullet.
 *
 * The trap is *thrown*, not laid: the canister arcs out of the fighter's hand,
 * gravity pulls it down, and the moment it touches the floor it plants into an
 * armed `Trap` at its landing spot. The throw inherits the thrower's momentum,
 * so a trap thrown out of a dash carries — the canister's initial velocity is
 * the throw plus the fighter's own.
 */
export interface TrapCanisterState {
	id: number;
	ownerId: string;
	ownerTeam: TeamId | null;
	x: number;
	y: number;
	vx: number;
	vy: number;
}

/**
 * Launch a trap canister from the fighter's hand.
 *
 * `momentumX`/`momentumY` are the thrower's own velocity at the press, added
 * to the throw — a moving throw carries, and a dash-throw reaches places a
 * standing throw cannot. Deterministic and shared, so the client's dead-reckon
 * starts from the same numbers the server ticks.
 */
export function launchTrapCanister(
	id: number,
	ownerId: string,
	x: number,
	y: number,
	angle: number,
	momentumX: number,
	momentumY: number,
	ownerTeam: TeamId | null = null,
): TrapCanisterState {
	return {
		id,
		ownerId,
		ownerTeam,
		x,
		y,
		vx: Math.cos(angle) * TRAP_THROW_SPEED + momentumX,
		vy: Math.sin(angle) * TRAP_THROW_SPEED + momentumY,
	};
}

/**
 * Advance one canister, resolving it against the world. Mutates in place,
 * like `tickHeGrenade`. Returns true when it **plants**: the moment the
 * canister touches the floor, it is an armed trap at its landing spot.
 *
 * The trap does not bounce — that is the whole difference from the HE. A wall
 * or the ceiling scrubs the offending velocity and gravity carries the
 * canister down to plant at the wall's base; only the floor ends the flight.
 * Deterministic and shared, so the client's dead-reckon plants in exactly the
 * place the server does.
 */
export function tickTrapCanister(
	c: TrapCanisterState,
	dt: number,
	world: World = DEFAULT_WORLD,
): boolean {
	c.vy += TRAP_THROW_GRAVITY * dt;
	const r = TRAP_COLLIDE_R;
	const box: MovingBox = { x: c.x - r, y: c.y - r, w: r * 2, h: r * 2 };
	const contacts = moveAndCollide(box, c.vx * dt, c.vy * dt, world);
	c.x = box.x + r;
	c.y = box.y + r;
	if (contacts.wall !== "none") c.vx = 0;
	if (contacts.ceiling && c.vy < 0) c.vy = 0;
	if (contacts.grounded) {
		// A mine plants only where its centre of gravity is supported. The
		// canister's tiny box can catch a ledge edge while the mine would hang
		// more than half over empty space; there it must not plant — it slides
		// off the edge and falls to a floor that actually holds it. Deterministic
		// and shared, so the client's dead-reckon falls in the same place.
		if (!trapCentreSupported(c, world)) {
			slideTrapOffEdge(c, world);
			return false;
		}
		c.vy = 0;
		return true;
	}
	return false;
}

/**
 * Is the mine's centre of gravity over solid ground?
 *
 * The planted mine's centre sits on the floor line the canister's box
 * bottomed out on — `c.y + TRAP_COLLIDE_R`, the same "feet level" the server
 * plants the trap at. A symmetric patch is stable only while its centre is
 * supported: the moment more than half of it hangs over an edge the centre is
 * over empty space and gravity should take it.
 */
function trapCentreSupported(
	c: TrapCanisterState,
	world: World = DEFAULT_WORLD,
): boolean {
	return pointInAnyPlatform(c.x, c.y + TRAP_COLLIDE_R, world);
}

/**
 * Push the canister just past the ledge edge its box caught, so the next
 * tick's gravity carries it down to a floor that supports the mine.
 *
 * The box is resting on a sliver of the ledge with its centre over empty
 * space. Moving it clear of the ledge's edge removes the horizontal overlap
 * that `moveAndCollide` would otherwise keep re-anchoring it to, and the fall
 * resumes.
 */
function slideTrapOffEdge(
	c: TrapCanisterState,
	world: World = DEFAULT_WORLD,
): void {
	const r = TRAP_COLLIDE_R;
	const floorY = c.y + r;
	// The platform the box bottomed out on: the one whose top is the floor
	// line and whose span overlaps the canister box. The widest overlap is the
	// one actually holding the box.
	let holding: Rect | null = null;
	let widest = 0;
	for (const p of world.platforms) {
		if (p.y !== floorY) continue;
		const overlap = Math.min(c.x + r, p.x + p.w) - Math.max(c.x - r, p.x);
		if (overlap > widest) {
			widest = overlap;
			holding = p;
		}
	}
	if (holding === null) return;
	// Push the box clear of the edge its centre hangs over, in the direction of
	// the overhang.
	if (c.x > holding.x + holding.w) c.x = holding.x + holding.w + r;
	else c.x = holding.x - r;
}

/**
 * Is this fighter's feet-centre inside the trigger of an armed trap?
 *
 * The same body-space conversion the singularity's grip does, so no caller has
 * to remember which space the trap centre lives in.
 */
export function trapCatches(t: Trap, bodyX: number, bodyY: number): boolean {
	if (t.armMs > 0) return false;
	const dx = t.x - (bodyX + PLAYER_WIDTH / 2);
	const dy = t.y - (bodyY + PLAYER_HEIGHT);
	return dx * dx + dy * dy <= TRAP_RADIUS * TRAP_RADIUS;
}

/**
 * The traps as one fighter experiences them: never their own, never a
 * teammate's. Same shape as `fieldFor` — the caller hands the result to
 * `tickPlayer`, which is what keeps the friendly-fire rule in one place.
 */
export function trapFor(
	traps: readonly Trap[],
	fighterId: string,
	fighterTeam: TeamId | null = null,
): Trap[] {
	return traps.filter(
		(t) => t.ownerId !== fighterId && hostile(t.ownerTeam, fighterTeam),
	);
}

/** A smoke canister in flight. Server-owned, dead-reckoned like a bullet. */
export interface SmokeGrenadeState {
	id: number;
	ownerId: string;
	/** The thrower's side — the bloom inherits it. */
	ownerTeam: TeamId | null;
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** ms of fuse remaining. */
	fuseMs: number;
}

export function launchSmokeGrenade(
	id: number,
	ownerId: string,
	x: number,
	y: number,
	angle: number,
	ownerTeam: TeamId | null = null,
): SmokeGrenadeState {
	return {
		id,
		ownerId,
		ownerTeam,
		x,
		y,
		vx: Math.cos(angle) * SMOKE_GRENADE_SPEED,
		vy: Math.sin(angle) * SMOKE_GRENADE_SPEED,
		fuseMs: SMOKE_GRENADE_FUSE_MS,
	};
}

/**
 * Advance one canister, resolving it against the world. Mutates in place,
 * like `tickHeGrenade` — the same bounce, with the smoke's own restitution,
 * so the client's dead-reckon lands in exactly the same places.
 */
export function tickSmokeGrenade(
	g: SmokeGrenadeState,
	dt: number,
	world: World = DEFAULT_WORLD,
): void {
	g.vy += SMOKE_GRENADE_GRAVITY * dt;
	const r = SMOKE_COLLIDE_R;
	const box: MovingBox = { x: g.x - r, y: g.y - r, w: r * 2, h: r * 2 };
	const contacts = moveAndCollide(box, g.vx * dt, g.vy * dt, world);
	g.x = box.x + r;
	g.y = box.y + r;
	if (contacts.wall !== "none") g.vx = -g.vx * SMOKE_RESTITUTION;
	if (contacts.grounded || contacts.ceiling) {
		g.vy = -g.vy * SMOKE_RESTITUTION;
		if (contacts.grounded) g.vx *= GROUND_SLIDE_FRICTION;
		if (contacts.grounded && Math.abs(g.vy) < SMOKE_REST_VY) g.vy = 0;
	}
	g.fuseMs -= dt * MS_PER_SECOND;
}

/**
 * Has this canister's flight ended (bloom) or not? The smoke never detonates
 * on a fighter and never on geometry — it bounces, and the fuse is the bloom.
 */
export function smokeGrenadeEnd(g: SmokeGrenadeState): boolean {
	return g.fuseMs <= 0;
}

/**
 * An anchored vision cloud. World state, like the trap: it travels in the
 * snapshot in full every frame, and the client's renderer re-derives the
 * concealment from the list — a lost datagram costs a puff, never a false
 * clear. Position and owner never change once it blooms.
 */
export interface SmokeCloud {
	id: number;
	ownerId: string;
	/**
	 * The thrower's side, or `null` in a free-for-all. Carried on the cloud
	 * rather than looked up per fighter, for the same reason the singularity
	 * carries it: the renderer draws every cloud from its owner's side, and a
	 * lookup would depend on a roster that arrives on a different message.
	 */
	ownerTeam: TeamId | null;
	/** Centre, in world coordinates — not a body's top-left. */
	x: number;
	y: number;
	/** ms of cloud left. Presentation only; never scales the concealment. */
	remainingMs: number;
}

/** Clamp a bloom point into the world, so a cloud is never half off-screen. */
export function clampSmokePoint(
	x: number,
	y: number,
	world: World = DEFAULT_WORLD,
): { x: number; y: number } {
	return {
		x: Math.max(world.left, Math.min(x, world.right)),
		y: Math.max(world.top, Math.min(y, world.bottom)),
	};
}

/**
 * The launch angle (from the +x axis) whose arc lands a smoke canister at
 * `dx, dy`. The same quadratic the ultimate's lob solver uses, against the
 * smoke's own speed and gravity — a bot that wants to smoke a point has to
 * solve the same ballistics a throw does. A target past the canister's
 * maximum range (v²/g ≈ 544px) has no real root, so the answer is the
 * maximum-lob 45°; the canister falls short and blooms on the ground, which
 * is still a cloud between the bot and the enemy.
 */
export function smokeLobAngle(dx: number, dy: number): number {
	if (Math.abs(dx) < 1) return Math.PI / 2;
	const v2 = SMOKE_GRENADE_SPEED * SMOKE_GRENADE_SPEED;
	const a = (SMOKE_GRENADE_GRAVITY * dx * dx) / (2 * v2);
	const c = dy + a;
	const disc = dx * dx - DISCRIMINANT_FACTOR * a * c;
	if (disc < 0) return MAX_LOB_ANGLE;
	const u = (dx - Math.sqrt(disc)) / (2 * a);
	return Math.atan(u);
}

/**
 * Is this fighter's body inside the cloud? Centre-to-centre, like the
 * singularity's grip — a fighter fully swallowed is hidden, a fighter at the
 * rim is not.
 */
export function smokeCloudOverlaps(
	c: SmokeCloud,
	bodyX: number,
	bodyY: number,
): boolean {
	const dx = c.x - (bodyX + PLAYER_WIDTH / 2);
	const dy = c.y - (bodyY + PLAYER_HEIGHT / 2);
	return dx * dx + dy * dy <= SMOKE_RADIUS * SMOKE_RADIUS;
}

/**
 * Is this fighter concealed from this viewer by this cloud?
 *
 * **Ally smoke hides the people inside.** The fighter must be inside the
 * cloud, the cloud must be *their own side's* (the owner's own, or a
 * teammate's — the same `sameTeam` the trap's friendly-fade uses), and the
 * viewer must be hostile to them. A fighter in the *enemy's* smoke is not
 * hidden — the concealment belongs to the smoke's owner.
 *
 * The viewer is concealed from themselves too when standing in their own
 * side's smoke: the fade is the cue that they are invisible to the enemy
 * right now. In a free-for-all that is every cloud they threw; in a team room
 * it is their own smoke and every teammate's.
 */
export function smokeHidesFrom(
	c: SmokeCloud,
	fighterId: string,
	fighterTeam: TeamId | null,
	viewerId: string,
	viewerTeam: TeamId | null,
	bodyX: number,
	bodyY: number,
): boolean {
	if (c.ownerId !== fighterId && !sameTeam(c.ownerTeam, fighterTeam)) {
		return false;
	}
	// Standing in your own side's smoke fades your own fighter out — the ghost
	// is the "you are invisible right now" cue, and it still leaves you exactly
	// where you are standing.
	if (viewerId === fighterId) return smokeCloudOverlaps(c, bodyX, bodyY);
	if (!hostile(fighterTeam, viewerTeam)) return false;
	return smokeCloudOverlaps(c, bodyX, bodyY);
}
