/**
 * The trap that caught somebody: jaws shut on their legs for as long as they
 * are rooted, then sprung open and gone.
 *
 * Driven by the fighter's own `rootTimer`, never by the `rooted` event: the
 * clamp is a *state* the whole room reads — that one is held, go — so a dropped
 * datagram must not lose it, and it ends exactly when the feet come back.
 *
 * Drawn in two halves, the base and far jaw behind the fighter and the near
 * jaw in front, so the legs stand *in* it. Presentation only.
 */

import { type Container, Sprite } from "pixi.js";
import { PLAYER_HEIGHT, PLAYER_WIDTH } from "../simulation/Arena";
import { TEX, TRAP_DRAW_SCALE, trapFrames } from "./assets";
import { ParticleSystem } from "./Particles";

/** The jaws' travel. Faster than it can be watched: a snap, not a closing. */
const SNAP_MS = 90;
/** The bite lands oversized and settles, which is what reads as force. */
const PUNCH_MS = 220;
const PUNCH_SCALE = 0.7;
/** While it holds, the victim strains against it every so often. */
const STRAIN_PERIOD_MS = 750;
const STRAIN_MS = 180;
const STRAIN_RAD = 0.09;
/** The last stretch rattles without pause: the hold is about to give. */
const GIVING_MS = 400;
const STEEL = 0xe8eef6;

/** What the clamp needs of a fighter, already resolved by whoever draws. */
export interface ClampedFighter {
	id: string;
	/** Drawn position, body space. */
	x: number;
	y: number;
	rootMs: number;
}

interface Clamp {
	behind: Sprite;
	front: Sprite;
	ageMs: number;
	x: number;
	y: number;
}

export class TrapClampFx {
	private readonly clamps = new Map<string, Clamp>();
	private readonly particles: ParticleSystem;

	constructor(
		private readonly behindLayer: Container,
		private readonly frontLayer: Container,
	) {
		this.particles = new ParticleSystem(frontLayer);
	}

	/** Hold every rooted fighter in `held`, and let go of everybody else. */
	update(held: Iterable<ClampedFighter>, dtMs: number) {
		const seen = new Set<string>();
		for (const f of held) {
			if (f.rootMs <= 0) continue;
			seen.add(f.id);
			let clamp = this.clamps.get(f.id);
			if (!clamp) {
				clamp = this.make();
				this.clamps.set(f.id, clamp);
			}
			clamp.ageMs += dtMs;
			clamp.x = f.x + PLAYER_WIDTH / 2;
			clamp.y = f.y + PLAYER_HEIGHT;
			this.pose(clamp, f.rootMs);
		}
		for (const [id, clamp] of this.clamps) {
			if (seen.has(id)) continue;
			// A root the server took back is a misprediction, not a release.
			if (clamp.ageMs > PUNCH_MS) this.release(clamp);
			clamp.behind.destroy();
			clamp.front.destroy();
			this.clamps.delete(id);
		}
		this.particles.update(dtMs);
	}

	/** Who is held on screen, for the probes. */
	debug() {
		return [...this.clamps].map(([id, c]) => ({ id, x: c.x, y: c.y }));
	}

	reset() {
		for (const clamp of this.clamps.values()) {
			clamp.behind.destroy();
			clamp.front.destroy();
		}
		this.clamps.clear();
		this.particles.clear();
	}

	private make(): Clamp {
		const sprite = (layer: Container) => {
			const s = new Sprite();
			s.anchor.set(0.5, 1);
			layer.addChild(s);
			return s;
		};
		return {
			behind: sprite(this.behindLayer),
			front: sprite(this.frontLayer),
			ageMs: 0,
			x: 0,
			y: 0,
		};
	}

	private pose(clamp: Clamp, rootMs: number) {
		const { biteBehind, biteFront } = trapFrames();
		const shut = Math.min(1, clamp.ageMs / SNAP_MS);
		const frame = Math.floor(shut * (biteFront.length - 1));
		const punch = Math.max(0, 1 - clamp.ageMs / PUNCH_MS);
		const scale = TRAP_DRAW_SCALE * (1 + PUNCH_SCALE * punch * punch);

		const strainAt = clamp.ageMs % STRAIN_PERIOD_MS;
		const straining = rootMs < GIVING_MS || strainAt < STRAIN_MS;
		const tilt = straining ? Math.sin(clamp.ageMs / 14) * STRAIN_RAD : 0;

		const halves = [
			[clamp.behind, biteBehind[frame]],
			[clamp.front, biteFront[frame]],
		] as const;
		for (const [sprite, texture] of halves) {
			if (texture) sprite.texture = texture;
			sprite.position.set(clamp.x, clamp.y);
			sprite.scale.set(scale);
			sprite.rotation = tilt;
		}
	}

	/** The jaws give: a scatter of steel, and the feet are free. */
	private release(clamp: Clamp) {
		this.particles.burst({
			texture: TEX.shard,
			count: 10,
			x: clamp.x,
			y: clamp.y - 8,
			tint: STEEL,
			speed: [60, 200],
			lifeMs: 420,
			scale: [0.8, 0.2],
			alpha: [1, 0],
			gravity: 620,
		});
	}
}
