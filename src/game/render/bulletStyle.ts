import type { Sprite } from "pixi.js";
import { PELLET_ALPHA, PELLET_SCALE } from "../../tweakables/ranged";
import type { TeamId } from "../simulation/Teams";
import { NEUTRAL, TINT, teamTint } from "../teamPalette";

/**
 * Dress a pooled bullet sprite as whose shot it is and what fired it. Shared by
 * the live match and the replay, or a shotgun's fan replays as six rifle shots.
 *
 * A projectile is the one thing in the arena that arrives *before* you can look
 * at who fired it, so it is tinted at full strength — the fireball's own colour
 * carries no combat information to lose. A pellet is smaller and dimmer: the
 * fan reads as distinct shots, and the size is the range cue. Called on every
 * frame rather than at acquisition because the pool recycles sprites.
 */
export function styleBullet(
	sprite: Sprite,
	team: TeamId | null,
	pellet: boolean,
) {
	sprite.tint = teamTint(NEUTRAL, team, TINT.full);
	sprite.scale.set(pellet ? PELLET_SCALE : 1);
	sprite.alpha = pellet ? PELLET_ALPHA : 1;
}
