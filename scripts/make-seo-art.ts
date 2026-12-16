/**
 * Generate the SEO and install art from the live riso fight-bill style.
 *
 * The share card and icons are rendered in Chromium from the same Archivo
 * webfont, riso palette, sliced wordmark, halftone sun and hero portraits the
 * root menu uses, so the social preview cannot drift from the page it opens.
 * The old share card was a blurry 1200x630 screenshot with an uppercase
 * "GOLPE" label and the install icons were a gold "G" from the previous brand.
 *
 *   pnpm exec tsx scripts/make-seo-art.ts
 *
 * Outputs:
 *   public/assets/og-card.jpg             1200x630 share card (OG + Twitter)
 *   public/assets/icon-192.png            192x192 PWA icon
 *   public/assets/icon-512.png            512x512 PWA icon
 *   public/assets/icon-maskable-512.png   512x512 maskable PWA icon
 *   public/apple-touch-icon.png           180x180 iOS home-screen icon
 *   public/favicon.png                    16x16 favicon
 *   public/favicon-32x32.png              32x32 favicon
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { launchBrowser } from "./browser";

const ROOT = path.resolve(import.meta.dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const ASSETS = path.join(PUBLIC, "assets");

const STOCK = "#43b3c1";
const PAPER = "#e3f3f1";
const SUN = "#ffc21a";
const CORAL = "#ff5b4f";
const INK = "#13223a";

const HEROES = [
	{ id: "lia", name: "Lia" },
	{ id: "anands", name: "Anands" },
	{ id: "jeffs", name: "Jeffs" },
	{ id: "ibiriki", name: "Ibiriki" },
] as const;

function dataUrl(file: string, mime: string): string {
	return `data:${mime};base64,${readFileSync(file).toString("base64")}`;
}

function fontFace(): string {
	const latin = dataUrl(
		path.join(ASSETS, "fonts", "archivo-latin.woff2"),
		"font/woff2",
	);
	return `@font-face {
		font-family: "Archivo";
		font-style: normal;
		font-weight: 100 900;
		font-stretch: 62% 125%;
		src: url("${latin}") format("woff2");
	}`;
}

/** The root menu's Sunflower halftone sun (see src/ui/HalftoneSun.tsx). */
function halftoneSun(): string {
	const view = 200;
	const step = 7;
	const core = 46;
	const fade = 98;
	const c = view / 2;
	const dots: string[] = [];
	for (let row = 0; row * step <= view; row++) {
		const shift = row % 2 === 0 ? 0 : step / 2;
		for (let col = 0; col * step + shift <= view; col++) {
			const x = col * step + shift;
			const y = row * step;
			const d = Math.hypot(x - c, y - c);
			if (d <= core - step / 2 || d >= fade) continue;
			const t = Math.min(1, Math.max(0, (fade - d) / (fade - core)));
			const r = (step / 2) * 1.08 * t ** 0.9;
			if (r < 0.35) continue;
			dots.push(
				`<circle cx="${x}" cy="${y}" r="${Math.round(r * 100) / 100}"/>`,
			);
		}
	}
	return `<svg class="sun" viewBox="0 0 ${view} ${view}" aria-hidden="true">
		<circle cx="${view / 2}" cy="${view / 2}" r="${core}"/>${dots.join("")}
	</svg>`;
}

function wordmark(): string {
	return `<span class="word" role="img" aria-label="golpe">
		<span class="word-under" aria-hidden="true">golpe</span>
		<span class="word-low" aria-hidden="true">golpe</span>
		<span class="word-high" aria-hidden="true">golpe</span>
		<svg class="word-blade" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
			<path d="M84 41.6 L111 33.2 L84 44.4 Z"/>
		</svg>
	</span>`;
}

function shareCardHtml(): string {
	const portraits = HEROES.map(({ id, name }) => {
		const src = dataUrl(path.join(ASSETS, `${id}-portrait.png`), "image/png");
		return `<div class="fighter">
			<div class="fighter-plate">
				<span class="fighter-under" style="-webkit-mask-image:url('${src}');mask-image:url('${src}')"></span>
				<img src="${src}" alt="" width="256" height="384"/>
			</div>
			<span class="fighter-name">${name}</span>
		</div>`;
	}).join("");

	const grain = encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .07 0 0 0 0 .13 0 0 0 0 .23 0 0 0 .6 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`,
	);

	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><style>
${fontFace()}
* { box-sizing: border-box; }
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
body {
	font-family: "Archivo", sans-serif;
	background: ${STOCK};
	color: ${INK};
}
.card {
	position: relative;
	width: 1200px;
	height: 630px;
	overflow: hidden;
	isolation: isolate;
	background-color: ${STOCK};
	background-image:
		radial-gradient(120% 90% at 0% 100%, rgba(19, 34, 58, 0.16), rgba(19, 34, 58, 0) 60%),
		radial-gradient(90% 70% at 100% 0%, rgba(255, 255, 255, 0.08), rgba(255, 255, 255, 0) 55%);
}
.grain {
	position: absolute;
	inset: 0;
	z-index: 5;
	pointer-events: none;
	background-image: url("data:image/svg+xml,${grain}");
	background-size: 220px 220px;
	mix-blend-mode: multiply;
	opacity: 0.32;
}
.reg {
	position: absolute;
	z-index: 4;
	width: 26px;
	height: 26px;
	background:
		radial-gradient(circle, transparent 5.5px, ${INK} 6px 7.5px, transparent 8px),
		linear-gradient(${INK}, ${INK}) center / 1.5px 100% no-repeat,
		linear-gradient(${INK}, ${INK}) center / 100% 1.5px no-repeat;
}
.reg-tl { top: 10px; left: 12px; }
.reg-tr { top: 10px; right: 12px; }
.reg-bl { bottom: 10px; left: 12px; }
.reg-br { bottom: 10px; right: 12px; }

.bill {
	position: absolute;
	left: 66px;
	top: 38px;
	bottom: 40px;
	width: 646px;
	z-index: 2;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
}

/* The live Wordmark component, with the same three plates and cut polygons. */
.word {
	position: relative;
	display: inline-block;
	font-weight: 900;
	font-stretch: 125%;
	line-height: 1;
	letter-spacing: -0.045em;
	color: ${INK};
	white-space: nowrap;
	padding: 0 0.08em 0 0.02em;
	font-size: 184px;
}
.word-under, .word-low, .word-high, .word-ink { display: block; }
.word-under, .word-high { position: absolute; inset: 0 0.08em 0 0.02em; }
.word-under {
	color: ${CORAL};
	transform: translate(0.03em, 0.035em);
}
.word-low { position: relative; clip-path: polygon(-5% 66.3%, 105% 35.7%, 105% 140%, -5% 140%); }
.word-high {
	clip-path: polygon(-5% -40%, 105% -40%, 105% 35.7%, -5% 66.3%);
	transform: translate(-0.075em, -0.07em);
}
.word-blade {
	position: absolute;
	inset: 0 0.08em 0 0.02em;
	width: calc(100% - 0.1em);
	height: 100%;
	overflow: visible;
}
.word-blade path { fill: ${SUN}; }

.pitch {
	margin: 18px 0 0;
	font-size: 43px;
	font-weight: 860;
	font-stretch: 78%;
	line-height: 0.98;
	letter-spacing: 0.008em;
	text-transform: uppercase;
	color: ${INK};
}
.sub {
	margin: 14px 0 0;
	max-width: 47ch;
	font-size: 23px;
	font-weight: 560;
	line-height: 1.28;
	color: ${INK};
}
.cta {
	margin-top: auto;
	display: inline-flex;
	align-items: center;
	gap: 10px;
	padding: 14px 16px 12px 18px;
	max-width: 552px;
	width: fit-content;
	background: ${SUN};
	color: ${INK};
	font-size: 28px;
	font-weight: 900;
	font-stretch: 112%;
	line-height: 0.95;
	letter-spacing: -0.012em;
	text-transform: uppercase;
	white-space: nowrap;
}
.cta span { white-space: nowrap; }
.cta svg {
	flex: 0 0 auto;
	width: 24px;
	height: 24px;
	fill: none;
	stroke: currentColor;
	stroke-width: 1.8;
	stroke-linecap: square;
	stroke-linejoin: miter;
}

.cast {
	position: absolute;
	right: 34px;
	bottom: 36px;
	width: 548px;
	z-index: 1;
}
.sun {
	position: absolute;
	z-index: 0;
	right: -4px;
	top: -330px;
	width: 476px;
	height: 476px;
	fill: ${SUN};
}
.roster {
	position: relative;
	z-index: 1;
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 8px;
	align-items: end;
}
.fighter {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}
.fighter-plate {
	position: relative;
	aspect-ratio: 256 / 384;
	width: 100%;
}
.fighter-under {
	position: absolute;
	inset: 0;
	background: ${CORAL};
	-webkit-mask-position: center;
	mask-position: center;
	-webkit-mask-size: contain;
	mask-size: contain;
	-webkit-mask-repeat: no-repeat;
	mask-repeat: no-repeat;
	mix-blend-mode: multiply;
	transform: translate(5px, 4px);
}
.fighter-plate img {
	position: relative;
	display: block;
	width: 100%;
	height: 100%;
	object-fit: contain;
}
.fighter-name {
	display: block;
	padding: 4px 6px 5px;
	background: ${INK};
	color: ${PAPER};
	font-size: 15px;
	font-weight: 800;
	font-stretch: 75%;
	line-height: 1.05;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
</style></head>
<body>
<div class="card">
	<div class="grain"></div>
	<span class="reg reg-tl"></span>
	<span class="reg reg-tr"></span>
	<span class="reg reg-bl"></span>
	<span class="reg reg-br"></span>
	<div class="bill">
		${wordmark()}
		<p class="pitch">A 2D sword fight,<br/>online first.</p>
		<p class="sub">Free in your browser. No install — the link is the invitation.</p>
		<div class="cta">
			<span>Play free at golpe.quest</span>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>
		</div>
	</div>
	<div class="cast">
		${halftoneSun()}
		<div class="roster">${portraits}</div>
	</div>
</div>
</body></html>`;
}

function iconHtml(size: number, maskable: boolean): string {
	const glyph = maskable ? 62 : 74;
	return `<!doctype html>
<html><head><meta charset="utf-8"><style>
${fontFace()}
html, body { margin: 0; width: ${size}px; height: ${size}px; overflow: hidden; }
body {
	background: ${SUN};
	color: ${INK};
	font-family: "Archivo", sans-serif;
}
.icon {
	position: relative;
	width: 100%;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	background-color: ${SUN};
	background-image:
		radial-gradient(120% 120% at 100% 100%, rgba(19, 34, 58, 0.12), rgba(19, 34, 58, 0) 58%),
		radial-gradient(80% 80% at 0% 0%, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0) 55%);
}
.g {
	position: relative;
	display: block;
	font-size: ${glyph}vmin;
	font-weight: 900;
	font-stretch: 125%;
	line-height: 0.74;
	letter-spacing: -0.045em;
	transform: translateY(-2.5%);
}
.g-under {
	position: absolute;
	inset: 0;
	color: ${CORAL};
	transform: translate(0.032em, 0.035em);
}
.g-ink { position: relative; display: block; color: ${INK}; }
</style></head><body>
<div class="icon">
	<span class="g" aria-hidden="true">
		<span class="g g-under">g</span>
		<span class="g-ink">g</span>
	</span>
</div>
</body></html>`;
}

async function main(): Promise<void> {
	const browser = await launchBrowser();
	const page = await browser.newPage({
		viewport: { width: 1200, height: 630 },
		deviceScaleFactor: 1,
	});
	await page.setContent(shareCardHtml(), { waitUntil: "load" });
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: path.join(ASSETS, "og-card.jpg"),
		type: "jpeg",
		quality: 90,
	});
	console.log("wrote public/assets/og-card.jpg (1200x630)");

	const icons: Array<{
		file: string;
		size: number;
		maskable?: boolean;
	}> = [
		{ file: "assets/icon-192.png", size: 192 },
		{ file: "assets/icon-512.png", size: 512 },
		{ file: "assets/icon-maskable-512.png", size: 512, maskable: true },
		{ file: "apple-touch-icon.png", size: 180 },
		{ file: "favicon.png", size: 16 },
		{ file: "favicon-32x32.png", size: 32 },
	];
	for (const icon of icons) {
		await page.setViewportSize({ width: icon.size, height: icon.size });
		await page.setContent(iconHtml(icon.size, icon.maskable === true), {
			waitUntil: "load",
		});
		await page.evaluate(() => document.fonts.ready);
		await page.screenshot({
			path: path.join(PUBLIC, icon.file),
			type: "png",
			clip: { x: 0, y: 0, width: icon.size, height: icon.size },
		});
		console.log(`wrote public/${icon.file} (${icon.size}x${icon.size})`);
	}
	await browser.close();
}

await main();
