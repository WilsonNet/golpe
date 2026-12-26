/**
 * Lia's HE going off: a rendered fireball, and everything it throws.
 *
 * The fireball's cells come from a model whose metre is the damage radius
 * (`scripts/blender/he_grenade.py`), and the shockwave stops on that radius, so
 * what the player sees reach them is what the server hurt them with. The rest
 * is drama. Presentation only, on frame time.
 */

import { type Container, Graphics, Sprite } from "pixi.js";
import type { World } from "../simulation/Arena";
import { HE_BLAST_SPAN, heBlastFrames, TEX, tex } from "./assets";
import { ParticleSystem } from "./Particles";
import type { Stage } from "./Stage";

const FIREBALL_MS = 720;
/** From here the fireball is smoke, and smoke must not hide a fighter. */
const SMOKE_FROM = 0.4;
/** How far a cell may be turned: enough to vary, not enough to sink the rise. */
const TILT_RAD = 0.35;

const GLOW_MS = 260;
const SHOCK_MS = 240;
/** Drawn near its final size and scaled, or its few segments show as corners. */
const SHOCK_DRAWN_PX = 128;
const SHOCK_WIDTH = 8;

const SHRAPNEL = 12;
const SHRAPNEL_SPEED = [260, 620] as const;
const SHRAPNEL_GRAVITY = 900;
const SHRAPNEL_MS = 620;
/** Closer than an ember is wide, so a trail is a streak and not a row of beads. */
const TRAIL_STEP_PX = 4;

/** A blast this close above a surface marks it. */
const SCORCH_REACH = 60;
const SCORCH_MS = 2600;
const SCORCH_ALPHA = 1;

const COLOR = {
	flash: 0xfff4d6,
	glow: 0xff8a2e,
	shock: 0xffe9c4,
	ember: 0xffb347,
	/** The burn glows: soot on the dark platforms cannot be seen at all. */
	burn: 0xff6a24,
} as const;

interface Blast {
	radius: number;
	ageMs: number;
	fireball: Sprite;
	glow: Sprite;
	shock: Graphics;
}

interface Shard {
	x: number;
	y: number;
	vx: number;
	vy: number;
	ageMs: number;
	/** Distance flown since the last ember, px. */
	owedPx: number;
}

interface Scorch {
	sprite: Sprite;
	ageMs: number;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export class HeBlastFx {
	private readonly blasts: Blast[] = [];
	private readonly shards: Shard[] = [];
	private readonly scorches: Scorch[] = [];
	private readonly particles: ParticleSystem;

	constructor(
		private readonly fieldLayer: Container,
		private readonly effectsLayer: Container,
		private readonly world: World,
		private readonly stage: Stage,
	) {
		this.particles = new ParticleSystem(effectsLayer);
	}

	explode(x: number, y: number, radius: number) {
		const glow = new Sprite(tex(TEX.halo));
		glow.anchor.set(0.5);
		glow.position.set(x, y);
		glow.tint = COLOR.glow;
		glow.blendMode = "add";

		const fireball = new Sprite(heBlastFrames()[0]);
		fireball.anchor.set(0.5);
		fireball.position.set(x, y);
		// One rendered explosion, never the same one twice.
		fireball.rotation = rand(-TILT_RAD, TILT_RAD);
		const scale = (HE_BLAST_SPAN * radius) / fireball.texture.width;
		fireball.scale.set(Math.random() < 0.5 ? -scale : scale, scale);

		const shock = new Graphics();
		shock
			.circle(0, 0, SHOCK_DRAWN_PX - SHOCK_WIDTH / 2)
			.stroke({ width: SHOCK_WIDTH, color: COLOR.shock });
		shock.position.set(x, y);

		this.effectsLayer.addChild(glow, fireball, shock);
		const blast = { radius, ageMs: 0, fireball, glow, shock };
		this.blasts.push(blast);
		this.pose(blast);

		this.particles.burst({
			texture: TEX.halo,
			count: 2,
			x,
			y,
			tint: COLOR.flash,
			speed: [0, 10],
			lifeMs: 130,
			scale: [1.6, 3],
			alpha: [1, 0],
		});
		this.particles.burst({
			texture: TEX.spark,
			count: 34,
			x,
			y,
			tint: COLOR.ember,
			speed: [120, 520],
			lifeMs: 560,
			scale: [1.3, 0],
			alpha: [1, 0],
			gravity: 520,
		});
		for (let i = 0; i < SHRAPNEL; i++) {
			// Mostly up and out: what goes down is in the floor already.
			const angle = rand(-Math.PI * 1.15, Math.PI * 0.15);
			const speed = rand(...SHRAPNEL_SPEED);
			this.shards.push({
				x,
				y,
				vx: Math.cos(angle) * speed,
				vy: Math.sin(angle) * speed,
				ageMs: 0,
				owedPx: 0,
			});
		}
		this.scorch(x, y, radius);
		// Heavier than any blade, short of the ultimates' own.
		this.stage.startShake(400, 12);
	}

	update(dtMs: number) {
		for (let i = this.blasts.length - 1; i >= 0; i--) {
			const b = this.blasts[i];
			if (!b) continue;
			b.ageMs += dtMs;
			if (b.ageMs < FIREBALL_MS) {
				this.pose(b);
				continue;
			}
			this.remove(b);
			this.blasts.splice(i, 1);
		}
		this.updateShards(dtMs);
		for (let i = this.scorches.length - 1; i >= 0; i--) {
			const s = this.scorches[i];
			if (!s) continue;
			s.ageMs += dtMs;
			const left = 1 - s.ageMs / SCORCH_MS;
			s.sprite.alpha = SCORCH_ALPHA * Math.min(1, Math.max(0, left * 1.5));
			if (left > 0) continue;
			s.sprite.destroy();
			this.scorches.splice(i, 1);
		}
		this.particles.update(dtMs);
	}

	reset() {
		for (const b of this.blasts) this.remove(b);
		this.blasts.length = 0;
		this.shards.length = 0;
		for (const s of this.scorches) s.sprite.destroy();
		this.scorches.length = 0;
		this.particles.clear();
	}

	private pose(b: Blast) {
		const t = b.ageMs / FIREBALL_MS;
		const frames = heBlastFrames();
		const frame = frames[Math.floor(t * frames.length)];
		if (frame) b.fireball.texture = frame;
		const smoke = Math.max(0, (t - SMOKE_FROM) / (1 - SMOKE_FROM));
		b.fireball.alpha = 1 - 0.75 * Math.min(1, smoke * 1.6);

		const lit = Math.max(0, 1 - b.ageMs / GLOW_MS);
		b.glow.alpha = 0.8 * lit;
		b.glow.scale.set((b.radius * (3.4 - lit)) / b.glow.texture.width);

		const out = Math.min(1, b.ageMs / SHOCK_MS);
		const reach = b.radius * (1 - (1 - out) ** 3);
		b.shock.scale.set(Math.max(0.01, reach / SHOCK_DRAWN_PX));
		b.shock.alpha = 0.95 * (1 - out ** 3);
	}

	private updateShards(dtMs: number) {
		const dt = dtMs / 1000;
		let kept = 0;
		for (const s of this.shards) {
			s.ageMs += dtMs;
			if (s.ageMs >= SHRAPNEL_MS) continue;
			s.vy += SHRAPNEL_GRAVITY * dt;
			const speed = Math.hypot(s.vx, s.vy);
			const left = 1 - s.ageMs / SHRAPNEL_MS;
			s.owedPx += speed * dt;
			for (; s.owedPx >= TRAIL_STEP_PX; s.owedPx -= TRAIL_STEP_PX) {
				const back = s.owedPx / speed;
				this.particles.burst({
					texture: TEX.spark,
					count: 1,
					x: s.x + s.vx * (dt - back),
					y: s.y + s.vy * (dt - back),
					tint: left > 0.6 ? COLOR.flash : COLOR.ember,
					speed: [0, 8],
					lifeMs: 130,
					scale: [0.35 + 0.6 * left, 0],
					alpha: [0.8, 0],
				});
			}
			s.x += s.vx * dt;
			s.y += s.vy * dt;
			this.shards[kept++] = s;
		}
		this.shards.length = kept;
	}

	/** Burn the surface under the blast, no wider than the surface itself. */
	private scorch(x: number, y: number, radius: number) {
		let top = Number.POSITIVE_INFINITY;
		let reach = 0;
		for (const p of this.world.platforms) {
			if (x < p.x || x > p.x + p.w || p.y < y || p.y >= top) continue;
			top = p.y;
			reach = Math.min(x - p.x, p.x + p.w - x);
		}
		if (top - y > SCORCH_REACH) return;
		const sprite = new Sprite(tex(TEX.shadow));
		sprite.anchor.set(0.5);
		sprite.position.set(x, top + 2);
		sprite.tint = COLOR.burn;
		sprite.blendMode = "add";
		sprite.alpha = SCORCH_ALPHA;
		sprite.width = 2 * Math.min(reach, radius * 0.7);
		sprite.height = 22;
		this.fieldLayer.addChildAt(sprite, 0);
		this.scorches.push({ sprite, ageMs: 0 });
	}

	private remove(b: Blast) {
		b.fireball.destroy();
		b.glow.destroy();
		b.shock.destroy();
	}
}
