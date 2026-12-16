/**
 * The bill's four inks, as SVG filters the hero chips are printed through.
 *
 * A riso print has no full colour: the drum lays down flat inks and the stock
 * shows where none falls. So each portrait's luminance is mapped, in discrete
 * bands, onto Midnight (shadows and line), Coral, Sunflower and the unprinted
 * paper — the same four colours as the rest of the bill. A chip that is picked
 * or pointed at drops the filter: the proof comes back in colour, which is the
 * selection. The big plate is not inked: printed in four inks every hero came
 * out the same yellow figure, and a hero shooter's front page is its cast.
 *
 * One curve does not fit four heroes: Jeffs is a dark coat and printed as one
 * Midnight blob, Ibiriki a bright green body that never reached the shadow
 * ink. So each hero gets its own filter (`gm-riso-<hero>`), whose tones are
 * equalised from the portrait's own histogram before banding — every fighter
 * spends all four inks, whatever its palette.
 *
 * Shared by the root menu's fighter picker and the waiting room's lineup, so
 * every small printed portrait in the game is drawn from the same four inks.
 */

import { useEffect, useState } from "react";
import { HERO_IDS, type HeroId } from "../game/simulation/Heroes";
import { portraitUrl } from "./portrait";

/**
 * Luminance bands, darkest first: Midnight, Deep Water, Coral, Sunflower,
 * Paper, Paper. Sunflower used to take two of five bands and the unpicked
 * roster read as four yellow tiles; now it is one of six, the Deep Water band
 * sinks the mid-shadows into the chip's own stock, and the light tones are
 * unprinted paper — so the yellow chip is the picked one.
 */
const RISO_STOPS: readonly (readonly [number, number, number])[] = [
	[19, 34, 58],
	[47, 154, 169],
	[255, 91, 79],
	[255, 194, 26],
	[227, 243, 241],
	[227, 243, 241],
];
const riso = (i: 0 | 1 | 2) =>
	RISO_STOPS.map((c) => (c[i] / 255).toFixed(3)).join(" ");
const RISO_TABLE = { r: riso(0), g: riso(1), b: riso(2) };
const CURVE_POINTS = 32;
/** How far each portrait is pulled toward an even spread of the four inks. */
const EQUALISE = 0.5;

/**
 * The portrait's cumulative tone distribution over its opaque pixels, sampled
 * as an feFunc table: feeding a luminance through its own CDF spreads it
 * evenly, so the four bands each take about a quarter of the figure.
 */
function toneCurve(img: HTMLImageElement): string | null {
	const w = 64;
	const h = 96;
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.drawImage(img, 0, 0, w, h);
	const px = ctx.getImageData(0, 0, w, h).data;
	const bins = new Array<number>(CURVE_POINTS).fill(0);
	let total = 0;
	for (let k = 0; k + 3 < px.length; k += 4) {
		if ((px[k + 3] ?? 0) < 128) continue;
		const lum =
			(0.3 * (px[k] ?? 0) + 0.59 * (px[k + 1] ?? 0) + 0.11 * (px[k + 2] ?? 0)) /
			255;
		const bin = Math.min(CURVE_POINTS - 1, Math.floor(lum * CURVE_POINTS));
		bins[bin] = (bins[bin] ?? 0) + 1;
		total++;
	}
	if (total === 0) return null;
	// Half equalised, half the portrait's own tones: fully equalised, a
	// quarter of every figure went to paper and the faces washed out.
	let run = 0;
	const table = ["0"];
	bins.forEach((n, i) => {
		run += n;
		const own = (i + 1) / CURVE_POINTS;
		table.push((EQUALISE * (run / total) + (1 - EQUALISE) * own).toFixed(3));
	});
	return table.join(" ");
}

export function RisoInks() {
	const [curves, setCurves] = useState<Partial<Record<HeroId, string>>>({});
	useEffect(() => {
		let live = true;
		for (const id of HERO_IDS) {
			const img = new Image();
			img.onload = () => {
				const curve = toneCurve(img);
				if (live && curve) setCurves((c) => ({ ...c, [id]: curve }));
			};
			img.src = portraitUrl(id);
		}
		return () => {
			live = false;
		};
	}, []);
	return (
		<svg className="gm-inks" width="0" height="0" aria-hidden="true">
			{HERO_IDS.map((id) => (
				<filter key={id} id={`gm-riso-${id}`} colorInterpolationFilters="sRGB">
					<feColorMatrix
						type="matrix"
						values="0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0.3 0.59 0.11 0 0  0 0 0 1 0"
					/>
					<feComponentTransfer>
						<feFuncR type="table" tableValues={curves[id] ?? "0 1"} />
						<feFuncG type="table" tableValues={curves[id] ?? "0 1"} />
						<feFuncB type="table" tableValues={curves[id] ?? "0 1"} />
					</feComponentTransfer>
					<feComponentTransfer>
						<feFuncR type="discrete" tableValues={RISO_TABLE.r} />
						<feFuncG type="discrete" tableValues={RISO_TABLE.g} />
						<feFuncB type="discrete" tableValues={RISO_TABLE.b} />
					</feComponentTransfer>
				</filter>
			))}
		</svg>
	);
}
