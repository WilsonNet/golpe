/**
 * The shared combat stat card: a fighter's health, the attack cooldown and
 * the bullet itself. Weapon-specific tuning lives in `ranged.ts`; the frame
 * data of the sword lives in `melee.ts`.
 */

/**
 * A fighter's full health, unless the hero says otherwise (`HeroDef.maxHp`).
 * Damage numbers everywhere are tuned against it.
 */
export const MAX_HP = 100;

/** Ibiriki's full health: a fifth more. He is big, slow to start and easy to hit. */
export const IBIRIKI_MAX_HP = 120;

export const ATTACK_COOLDOWN = 250;

export const BULLET_SPEED = 600;

export const BULLET_DAMAGE = 10;

/** A bullet past the world edge by this much is gone. */
export const BULLET_OOB_MARGIN_PX = 50;
