import type { Sprite } from "pixi.js";
import { PELLET_ALPHA, PELLET_SCALE } from "../../tweakables/ranged";
import type { TeamId } from "../simulation/Teams";
import { NEUTRAL, TINT, teamTint } from "../teamPalette";

/**
 * Dress a pooled bullet sprite as whose shot it is, what fired it and where it
 * is going. Shared by the online match, the offline one and the replay, or a shotgun's fan replays as six rifle shots.
 *
 * A projectile is the one thing in the arena that arrives *before* you can look
 * at who fired it, so it is tinted at full strength — the fireball's own colour
 * carries no combat information to lose. A pellet is smaller and dimmer: the
 * fan reads as distinct shots, and the size is the range cue. The art is a
 * comet drawn flying right, so it turns to its velocity, heavy end first; a
 * leftward shot is also mirrored, which keeps its highlight on top. Called on every
 * frame rather than at acquisition because the pool recycles sprites.
 */
export function styleBullet(
	sprite: Sprite,
	team: TeamId | null,
	pellet: boolean,
	velocity: { vx: number; vy: number },
) {
	sprite.tint = teamTint(NEUTRAL, team, TINT.full);
	const scale = pellet ? PELLET_SCALE : 1;
	sprite.scale.set(scale, velocity.vx < 0 ? -scale : scale);
	sprite.rotation = Math.atan2(velocity.vy, velocity.vx);
	sprite.alpha = pellet ? PELLET_ALPHA : 1;
}
