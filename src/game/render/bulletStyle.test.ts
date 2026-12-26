import { fc, test } from "@fast-check/vitest";
import { Sprite, Texture } from "pixi.js";
import { describe, expect } from "vitest";
import { styleBullet } from "./bulletStyle";

describe("styleBullet", () => {
	test.prop([
		fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
		fc.boolean(),
	])("leads with the heavy end, highlight up", (angle, pellet) => {
		const sprite = new Sprite(Texture.EMPTY);
		const v = { vx: Math.cos(angle) * 900, vy: Math.sin(angle) * 900 };
		styleBullet(sprite, null, pellet, v);
		sprite.updateLocalTransform();
		const { a, b, d } = sprite.localTransform;
		// The art's right-hand end, where the comet is heavy, lands along the flight.
		const size = Math.hypot(a, b);
		expect(a / size).toBeCloseTo(Math.cos(angle), 5);
		expect(b / size).toBeCloseTo(Math.sin(angle), 5);
		// The art's top never ends up underneath.
		expect(d).toBeGreaterThanOrEqual(-1e-9);
	});
});
