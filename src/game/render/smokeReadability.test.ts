import { describe, expect, it } from "vitest";
import { measureSmoke, type PixelBuffer } from "../diagnostics/Readability";
import { unpremultiply } from "./assets";

const SIZE = 100;
const CENTRE = 50;
const RADIUS = 30;

/** A square frame, coloured per pixel by its distance from the centre. */
function frame(grey: (r: number) => number): PixelBuffer {
	const data = new Uint8ClampedArray(SIZE * SIZE * 4);
	for (let i = 0; i < SIZE * SIZE; i++) {
		const r = Math.hypot((i % SIZE) - CENTRE, Math.floor(i / SIZE) - CENTRE);
		data.fill(grey(r), i * 4, i * 4 + 3);
		data[i * 4 + 3] = 255;
	}
	return { data, width: SIZE, height: SIZE };
}

describe("unpremultiply", () => {
	it("gives soft white its white back, and leaves the rest alone", () => {
		const data = new Uint8ClampedArray([
			41, 41, 41, 41, 10, 20, 30, 255, 0, 0, 0, 0,
		]);
		unpremultiply(data);
		expect([...data]).toEqual([255, 255, 255, 41, 10, 20, 30, 255, 0, 0, 0, 0]);
	});
});

describe("measureSmoke", () => {
	const snow = frame(() => 230);

	it("reads zero for a cloud that changes nothing", () => {
		expect(measureSmoke(snow, snow, CENTRE, CENTRE, RADIUS)).toEqual({
			haze: 0,
			hazeP25: 0,
			rim: 0,
			rimP25: 0,
		});
	});

	it("tells an outline from a haze", () => {
		const outlined = frame((r) => (Math.abs(r - RADIUS) < 2 ? 40 : 230));
		const c = measureSmoke(outlined, snow, CENTRE, CENTRE, RADIUS);
		expect(c?.haze).toBe(0);
		expect(c?.rimP25).toBeGreaterThan(50);
	});

	it("is null when the cloud is off screen", () => {
		expect(measureSmoke(snow, snow, -500, -500, RADIUS)).toBeNull();
	});
});
