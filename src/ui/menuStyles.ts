/**
 * The root menu's look: a risograph fight bill pasted on the Waterfront.
 *
 * The menu used to be a dark page with a glowing card in the middle — the look
 * of every game menu, and nothing like the sunlit, hand-painted world the
 * fight happens in. So the page *is* that world's paper now: sea-teal stock
 * (the colour of the Waterfront's water) printed in three riso inks —
 * Sunflower, Coral and Midnight — with the grain, halftone screens and
 * slightly-out-of-register plates a real riso run leaves behind.
 *
 * - **The masthead** is the sliced wordmark (`Wordmark.tsx`): *golpe* is a
 *   blow, so the word is cut by one.
 * - **The main event** is Quick match: the only Sunflower slab on the sheet,
 *   carrying the live count of open rooms it would join.
 * - **The undercard** — Host, Join, Map maker — are ruled lines in condensed
 *   caps. Hick's law still runs the page: one loud choice, three quiet ones,
 *   and everything else in the small print behind one disclosure.
 * - **Your fighter** is printed big beside the bill: the hero's portrait over
 *   a halftone sun with a coral plate under it, their name and kit, the
 *   roster, the name you fight under and the course for that kit.
 *
 * One family carries every voice: Archivo, variable in width and weight, from
 * 62% (labels, the undercard) to 125% (the wordmark, names, titles). It is
 * self-hosted under `public/assets/fonts/` with its OFL licence.
 *
 * The sub-views (host, join, how to play, options, graphics, sound) print on
 * the same sheet. The shared `gd-` primitives keep their layout from
 * `HUD_CSS` — the Esc menu still uses them as they are — and every override
 * here is scoped under `.gm-page`, two classes deep, so it wins without
 * depending on which `<style>` element came last.
 */

/** The four inks and the stock, by name. Every colour on the page is one of these. */
/**
 * Lighter than the Waterfront's deepest water on purpose: Midnight body text
 * on #2E9DAE measures ~4.9:1 and the softer secondary ink falls under 4.5:1;
 * on this stock both clear it (~6.4:1 and ~4.8:1).
 */
const STOCK = "#43b3c1";
const STOCK_DEEP = "#2f9aa9";
/**
 * The unprinted sheet: reversed-out text on Midnight, the wells a player types
 * into, and hover tints. Never a printed surface of its own.
 */
const PAPER = "#e3f3f1";
const SUN = "#ffc21a";
const CORAL = "#ff5b4f";
const INK = "#13223a";
const INK_SOFT = "#1d3850";

/**
 * Paper grain: fractal noise tinted Midnight, tiled over the whole sheet with
 * multiply. It is what makes flat ink read as printed rather than rendered.
 */
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .07 0 0 0 0 .13 0 0 0 0 .23 0 0 0 .6 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

const FONT_FACES = `
@font-face {
	font-family: "Archivo";
	font-style: normal;
	font-weight: 100 900;
	font-stretch: 62% 125%;
	font-display: swap;
	src: url("assets/fonts/archivo-latin-ext.woff2") format("woff2");
	unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
	font-family: "Archivo";
	font-style: normal;
	font-weight: 100 900;
	font-stretch: 62% 125%;
	font-display: swap;
	src: url("assets/fonts/archivo-latin.woff2") format("woff2");
	unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
`;

export const MENU_CSS = `
${FONT_FACES}

/* ---- the sheet ---- */
.gd-menu-page.gm-page {
	--gm-stock: ${STOCK};
	--gm-stock-deep: ${STOCK_DEEP};
	--gm-paper: ${PAPER};
	--gm-sun: ${SUN};
	--gm-coral: ${CORAL};
	--gm-ink: ${INK};
	--gm-ink-soft: ${INK_SOFT};
	--gm-ease: cubic-bezier(0.16, 1, 0.3, 1);
	--gm-wide: "Archivo", ui-sans-serif, system-ui, sans-serif;
	position: fixed;
	inset: 0;
	z-index: 50;
	overflow-y: auto;
	overflow-x: hidden;
	box-sizing: border-box;
	padding: 20px;
	font-family: var(--gm-wide);
	font-stretch: 100%;
	font-size: 16px;
	line-height: 1.45;
	color: var(--gm-ink);
	caret-color: var(--gm-coral);
	background-color: var(--gm-stock);
	/* Ink drift: a riso sheet is never one flat colour — the drum lays a touch
	   more ink at one edge than the other. */
	background-image:
		radial-gradient(120% 90% at 0% 100%, rgba(19, 34, 58, 0.14), rgba(19, 34, 58, 0) 60%),
		radial-gradient(90% 70% at 100% 0%, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0) 55%);
	scrollbar-color: var(--gm-ink) var(--gm-stock-deep);
	-webkit-font-smoothing: antialiased;
}
.gm-page ::selection {
	background: var(--gm-sun);
	color: var(--gm-ink);
}
.gm-page *:focus-visible {
	outline: 3px solid var(--gm-ink);
	outline-offset: 3px;
}
.gm-grain {
	position: fixed;
	inset: 0;
	pointer-events: none;
	z-index: 3;
	background-image: ${GRAIN};
	background-size: 220px 220px;
	mix-blend-mode: multiply;
	opacity: 0.34;
}

/* The bill. Not a card: it has no box of its own — the registration marks at
   its corners are its frame, the way a printed sheet is framed by its trim. */
.gm-page .gd-card.gm-bill {
	position: relative;
	z-index: 1;
	box-sizing: border-box;
	width: 100%;
	max-width: 1320px;
	min-width: 0;
	min-height: calc(100dvh - 40px);
	margin: 0 auto;
	padding: 30px 52px 22px;
	background: none;
	border: 0;
	border-radius: 0;
	box-shadow: none;
	display: flex;
	flex-direction: column;
}
.gm-reg {
	position: absolute;
	width: 26px;
	height: 26px;
	pointer-events: none;
	background:
		radial-gradient(circle, transparent 5.5px, var(--gm-ink) 6px 7.5px, transparent 8px),
		linear-gradient(var(--gm-ink), var(--gm-ink)) center / 1.5px 100% no-repeat,
		linear-gradient(var(--gm-ink), var(--gm-ink)) center / 100% 1.5px no-repeat;
}
.gm-reg-tl { top: 8px; left: 8px; }
.gm-reg-tr { top: 8px; right: 8px; }
.gm-reg-bl { bottom: 8px; left: 8px; }
.gm-reg-br { bottom: 8px; right: 8px; }

/* ---- the wordmark ----
   Three plates of one word. The coral plate prints the word whole and a hair
   out of register; the Midnight plate prints it sliced, the upper half knocked
   along the cut; the Sunflower blade fills the gap the blow left. The two cut
   polygons share one line with the blade's SVG, so all three agree. */
.gm-word {
	position: relative;
	display: inline-block;
	font-family: var(--gm-wide);
	font-weight: 900;
	font-stretch: 125%;
	line-height: 1;
	letter-spacing: -0.045em;
	color: var(--gm-ink);
	white-space: nowrap;
	/* Room for the slice to travel without clipping the "g". */
	padding: 0 0.08em 0 0.02em;
}
.gm-word-ink {
	display: block;
}
.gm-word-under,
.gm-word-high {
	position: absolute;
	inset: 0 0.08em 0 0.02em;
}
.gm-word-under {
	color: var(--gm-coral);
	transform: translate(0.03em, 0.035em);
}
.gm-word-low {
	position: relative;
	clip-path: polygon(-5% 66.3%, 105% 35.7%, 105% 140%, -5% 140%);
}
.gm-word-high {
	clip-path: polygon(-5% -40%, 105% -40%, 105% 35.7%, -5% 66.3%);
	transform: translate(-0.075em, -0.07em);
}
.gm-word-blade {
	position: absolute;
	inset: 0 0.08em 0 0.02em;
	width: calc(100% - 0.1em);
	height: 100%;
	overflow: visible;
	pointer-events: none;
}
.gm-word-blade path {
	fill: var(--gm-sun);
}

/* ---- the masthead ---- */
.gm-page .gd-menu-head {
	position: static;
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 14px;
}
.gm-page .gd-logo-title {
	margin: 0;
	font-size: clamp(76px, 10.4vw, 158px);
	line-height: 1;
}
.gm-page .gd-menu-head .gd-sub {
	margin: 0;
	max-width: 34ch;
	font-size: clamp(17px, 1.5vw, 21px);
	font-weight: 560;
	line-height: 1.3;
	color: var(--gm-ink);
	opacity: 1;
	text-wrap: balance;
}
.gm-home-link {
	display: inline-block;
	padding: 0;
	border: 0;
	background: none;
	color: inherit;
	font: inherit;
	cursor: pointer;
}
.gm-home-link:hover .gm-word-under {
	transform: translate(0.05em, 0.055em);
}
.gm-home-link .gm-word-under {
	transition: transform 0.3s var(--gm-ease);
}

/* The repository mark sits in the sheet's bottom corner, beside the footer's
   status line — the small print where a printer's credit would go. */
.gm-page .gd-repo {
	position: absolute;
	right: 52px;
	bottom: 22px;
	z-index: 2;
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 6px 12px;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: transparent;
	color: var(--gm-ink);
	font: 700 13px/1 var(--gm-wide);
	font-stretch: 85%;
	text-decoration: none;
	letter-spacing: 0.04em;
	transition: background-color 0.2s, color 0.2s;
}
.gm-page .gd-repo:hover {
	background: var(--gm-ink);
	color: var(--gm-stock);
}
.gm-page .gd-repo svg {
	fill: currentColor;
	color: inherit;
}
.gm-page .gd-repo-star:not(:has(.gd-repo-count)) {
	display: none;
}
.gm-page .gd-repo-star,
.gm-page .gd-repo-count {
	color: inherit;
	opacity: 1;
}

/* ---- the home sheet: bill left, fighter right ---- */
.gm-page .gm-bill.gd-card-home {
	display: grid;
	grid-template-columns: minmax(0, 1.22fr) minmax(0, 1fr);
	grid-template-rows: auto 1fr auto;
	grid-template-areas:
		"head fighter"
		"main fighter"
		"foot foot";
	column-gap: clamp(32px, 4.5vw, 72px);
	row-gap: 18px;
}
.gm-page .gd-card-home .gd-home {
	display: contents;
}
.gm-page .gd-card-home .gd-menu-head { grid-area: head; }
.gm-page .gd-card-home .gd-home-main { grid-area: main; }
.gm-page .gd-card-home .gd-home-fighter { grid-area: fighter; }
.gm-page .gd-card-home .gd-server { grid-area: foot; }

.gm-page .gd-home-main {
	display: flex;
	flex-direction: column;
	gap: 22px;
	min-width: 0;
}

/* ---- the main event ----
   The only Sunflower slab on the sheet, and the only thing at this weight: the
   eye lands on it before it reads anything else. A coral halftone tone rides
   its far corner — the print's own shading, not a gradient. */
.gm-page .gd-play-item {
	font-family: var(--gm-wide);
	color: var(--gm-ink);
	text-decoration: none;
}
.gm-page .gd-play-item-primary {
	position: relative;
	isolation: isolate;
	display: flex;
	flex-direction: column;
	gap: 8px;
	width: 100%;
	box-sizing: border-box;
	padding: 24px 30px 22px;
	border: 0;
	border-radius: 0;
	background: var(--gm-sun);
	text-align: left;
	cursor: pointer;
	overflow: hidden;
	transition: transform 0.25s var(--gm-ease);
}
.gm-page .gd-play-item-primary::before {
	content: "";
	position: absolute;
	inset: 0;
	z-index: -1;
	background-image: radial-gradient(circle, var(--gm-coral) 0 1.9px, transparent 2.3px);
	/* Coral screened over Sunflower: overprinted, so the dots read red-orange. */
	mix-blend-mode: multiply;
	background-size: 8px 8px;
	-webkit-mask-image: linear-gradient(112deg, transparent 66%, #000 100%);
	mask-image: linear-gradient(112deg, transparent 66%, #000 100%);
	-webkit-mask-size: 200% 100%;
	mask-size: 200% 100%;
	-webkit-mask-position: 100% 0;
	mask-position: 100% 0;
	transition: -webkit-mask-position 0.5s var(--gm-ease), mask-position 0.5s var(--gm-ease);
}
.gm-page .gd-play-item-primary:hover::before {
	-webkit-mask-position: 60% 0;
	mask-position: 60% 0;
}
.gm-page .gd-play-item-primary:active {
	transform: translateY(2px);
}
.gm-page .gd-play-item-primary strong {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	font-size: clamp(34px, 3.6vw, 52px);
	font-weight: 900;
	font-stretch: 125%;
	line-height: 0.95;
	letter-spacing: -0.02em;
	text-transform: uppercase;
	color: var(--gm-ink);
}
.gm-page .gd-play-item-primary > span:not(.gm-live) {
	font-size: 17px;
	font-weight: 560;
	line-height: 1.35;
	color: var(--gm-ink);
	opacity: 1;
	max-width: 52ch;
	text-wrap: pretty;
}
.gm-page .gd-play-item-primary .gm-arrow {
	width: 0.82em;
	height: 0.82em;
	stroke-width: 2.6;
	transition: transform 0.35s var(--gm-ease);
}
.gm-page .gd-play-item-primary:hover .gm-arrow {
	transform: translateX(8px);
}
.gm-page .gd-play-item-primary[aria-busy="true"] {
	cursor: progress;
}
/* Live presence: a coral dot that breathes while somebody is actually in a
   room you could join. It only exists when the count is real and above zero. */
.gm-live {
	position: absolute;
	top: 18px;
	right: 20px;
	width: 12px;
	height: 12px;
	border-radius: 50%;
	background: var(--gm-coral);
	box-shadow: 0 0 0 2px var(--gm-ink);
	animation: gm-breathe 1.8s ease-in-out infinite;
}
@keyframes gm-breathe {
	50% { transform: scale(0.7); }
}

.gm-arrow,
.gm-chevron {
	flex: 0 0 auto;
	fill: none;
	stroke: currentColor;
	stroke-width: 2.4;
	stroke-linecap: square;
	stroke-linejoin: miter;
}

/* ---- the undercard ----
   Ruled lines, not boxes: a bill lists its bouts between rules. Hover wipes a
   band of Sunflower in from the left, the way a highlighter would. */
.gm-undercard {
	display: grid;
	grid-template-columns: max-content minmax(0, 1fr) auto;
	border-bottom: 2px solid var(--gm-ink);
}
.gm-page .gm-undercard .gd-play-item-compact {
	grid-column: 1 / -1;
	grid-template-columns: subgrid;
}
.gm-page .gd-play-item-compact {
	position: relative;
	isolation: isolate;
	display: grid;
	grid-template-columns: minmax(0, auto) minmax(0, 1fr) auto;
	align-items: center;
	column-gap: 22px;
	width: 100%;
	box-sizing: border-box;
	padding: 15px 6px 15px 4px;
	border: 0;
	border-top: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	text-align: left;
	cursor: pointer;
}
.gm-page .gd-play-item-compact::before {
	content: "";
	position: absolute;
	inset: 0;
	z-index: -1;
	background: var(--gm-sun);
	clip-path: inset(0 100% 0 0);
	transition: clip-path 0.35s var(--gm-ease);
}
.gm-page .gd-play-item-compact:hover::before,
.gm-page .gd-play-item-compact:focus-visible::before {
	clip-path: inset(0 0 0 0);
}
.gm-page .gd-play-item-compact strong {
	font-size: clamp(24px, 2.2vw, 30px);
	font-weight: 820;
	font-stretch: 70%;
	line-height: 1;
	letter-spacing: 0.005em;
	text-transform: uppercase;
	white-space: nowrap;
}
.gm-page .gd-play-item-compact > span {
	font-size: 15px;
	font-weight: 500;
	line-height: 1.35;
	color: var(--gm-ink-soft);
	opacity: 1;
}
.gm-page .gd-play-item-compact .gm-arrow {
	width: 22px;
	height: 22px;
	transition: transform 0.35s var(--gm-ease);
}
.gm-page .gd-play-item-compact:hover .gm-arrow {
	transform: translateX(5px);
}

/* ---- the small print ---- */
.gm-page .gd-more {
	margin: 0;
	padding: 0;
	border: 0;
}
.gm-page .gd-more-toggle {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	padding: 6px 0;
	border: 0;
	background: none;
	color: var(--gm-ink);
	font: 700 15px/1.2 var(--gm-wide);
	font-stretch: 85%;
	letter-spacing: 0.02em;
	text-transform: none;
	text-decoration: underline;
	text-decoration-thickness: 2px;
	text-underline-offset: 5px;
	cursor: pointer;
	opacity: 1;
}
.gm-page .gd-more-toggle:hover {
	text-decoration-color: var(--gm-coral);
	color: var(--gm-ink);
}
.gm-chevron {
	width: 16px;
	height: 16px;
	stroke-width: 3;
	transition: transform 0.3s var(--gm-ease);
}
.gm-chevron-open {
	transform: rotate(90deg);
}
.gm-page .gd-more-body {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 4px 22px;
	margin-top: 10px;
	padding: 0;
	border: 0;
	animation: gm-unfold 0.4s var(--gm-ease);
}
@keyframes gm-unfold {
	from { clip-path: inset(0 0 100% 0); }
	to { clip-path: inset(0 0 0 0); }
}
.gm-small-item {
	display: flex;
	flex-direction: column;
	gap: 2px;
	padding: 10px 0 9px;
	border: 0;
	border-top: 1.5px solid var(--gm-ink);
	background: none;
	color: var(--gm-ink);
	font-family: var(--gm-wide);
	text-align: left;
	cursor: pointer;
}
.gm-small-item strong {
	font-size: 16px;
	font-weight: 800;
	font-stretch: 75%;
	text-transform: uppercase;
	letter-spacing: 0.03em;
}
.gm-small-item span {
	font-size: 13.5px;
	line-height: 1.35;
	color: var(--gm-ink-soft);
}
.gm-small-item:hover strong {
	text-decoration: underline;
	text-decoration-thickness: 2px;
	text-decoration-color: var(--gm-coral);
	text-underline-offset: 4px;
}

/* ---- your fighter ----
   The plate: a halftone sun, the hero's silhouette in coral a few pixels out
   of register, and the portrait printed over both. Keyed by hero in the
   markup, so a new pick re-runs the print: coral lands, then the figure. */
.gm-page .gd-home-fighter {
	--gm-plate-h: clamp(280px, 52vh, 520px);
	position: relative;
	display: flex;
	flex-direction: column;
	min-width: 0;
	margin-top: -8px;
}
.gm-page .gd-home-fighter,
.gm-aside {
	/* The plates overprint one another inside the fighter, never the stock. */
	isolation: isolate;
}
.gm-inks {
	position: absolute;
	width: 0;
	height: 0;
}
.gm-plate {
	position: relative;
	display: flex;
	justify-content: flex-end;
	align-items: flex-end;
	height: var(--gm-plate-h, clamp(280px, 52vh, 520px));
	padding-right: 4%;
	pointer-events: none;
}
.gm-sun {
	position: absolute;
	top: -9%;
	left: 60%;
	height: 108%;
	width: auto;
	aspect-ratio: 1;
	transform: translateX(-46%);
	fill: var(--gm-sun);
	z-index: 0;
}
.gm-plate-under,
.gm-plate-figure {
	position: relative;
	height: 100%;
	aspect-ratio: 256 / 384;
	width: auto;
}
.gm-plate-under {
	position: absolute;
	bottom: 0;
	right: 4%;
	z-index: 1;
	background: var(--gm-coral);
	/* Overprint: where the coral plate crosses the Sunflower sun the two inks
	   make a third, the red-orange a riso drum lays down. */
	mix-blend-mode: multiply;
	-webkit-mask: var(--gm-portrait) center / contain no-repeat;
	mask: var(--gm-portrait) center / contain no-repeat;
	transform: translate(13px, 9px);
}
.gm-plate-under-lia { --gm-portrait: url("assets/lia-portrait.png"); }
.gm-plate-under-anands { --gm-portrait: url("assets/anands-portrait.png"); }
.gm-plate-under-jeffs { --gm-portrait: url("assets/jeffs-portrait.png"); }
.gm-plate-under-ibiriki { --gm-portrait: url("assets/ibiriki-portrait.png"); }
.gm-plate-figure {
	z-index: 2;
	display: block;
	object-fit: contain;
}

.gm-fighter-card {
	display: flex;
	flex-direction: column;
	gap: 8px;
}
.gm-fighter-name {
	/* Set up the plate's left edge, beside the figure, the way a bill runs a
	   name up its margin: it crosses the halftone sun, never the fighter. The
	   size fits the name's length to the plate, so IBIRIKI and LIA both run
	   the height without one of them leaving it. */
	position: absolute;
	z-index: 3;
	top: 0;
	left: 0;
	height: var(--gm-plate-h);
	margin: 0;
	writing-mode: vertical-rl;
	transform: rotate(180deg);
	text-align: left;
	white-space: nowrap;
	/* The ceiling; \`useFitName\` shrinks a long name (ANANDS, IBIRIKI) until
	   its run fits the plate, because caps widths vary too much to estimate. */
	font-size: clamp(40px, 6.4vw, 96px);
	font-weight: 900;
	font-stretch: 125%;
	line-height: 0.9;
	letter-spacing: -0.02em;
	text-transform: uppercase;
	color: var(--gm-ink);
	/* The coral plate under the name, out of register like the wordmark's,
	   and overprinted: it turns red-orange where it crosses the sun. */
	text-shadow: 0.05em 0.045em 0 var(--gm-coral);
	mix-blend-mode: multiply;
}
.gm-kit {
	margin: 0;
	font-size: 13px;
	font-weight: 760;
	font-stretch: 75%;
	letter-spacing: 0.1em;
	line-height: 1.3;
	color: var(--gm-ink);
}
.gm-page .gd-hero-blurb {
	margin: 0;
	max-width: 62ch;
	font-size: 16px;
	line-height: 1.45;
	color: var(--gm-ink-soft);
	opacity: 1;
}

/* The roster: four plates in a row, each cropped to its fighter's head. */
.gm-page .gd-hero-pick {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 8px;
	min-width: 0;
	margin: 2px 0 0;
	padding: 0;
	border: 0;
}
.gm-page .gd-hero-chip {
	position: relative;
	display: block;
	height: 68px;
	min-width: 0;
	padding: 0;
	overflow: hidden;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: var(--gm-stock-deep);
	cursor: pointer;
	transition: background-color 0.2s;
}
.gm-page .gd-hero-chip:hover {
	background: var(--gm-paper);
}
/* Each chip is cropped to its own fighter's face — the portraits do not
   share a head line (Ibiriki's face sits under his horns and sword) — and
   printed in the inks until it is picked or pointed at. */
.gm-chip-face-lia { --gm-face-x: 64%; --gm-face-y: 26%; filter: url(#gm-riso-lia); }
.gm-chip-face-anands { --gm-face-x: 29%; --gm-face-y: 22%; filter: url(#gm-riso-anands); }
.gm-chip-face-jeffs { --gm-face-x: 36%; --gm-face-y: 21%; filter: url(#gm-riso-jeffs); }
.gm-chip-face-ibiriki { --gm-face-x: 42%; --gm-face-y: 55%; filter: url(#gm-riso-ibiriki); }
.gm-page .gd-hero-chip:hover .gm-chip-face,
.gm-page .gd-hero-chip:focus-visible .gm-chip-face,
.gm-page .gd-hero-chip-on .gm-chip-face {
	filter: none;
}
.gm-page .gd-hero-chip-on,
.gm-page .gd-hero-chip-on:hover {
	background: var(--gm-sun);
	border-color: var(--gm-ink);
	box-shadow: none;
}
.gm-chip-face {
	position: absolute;
	left: 50%;
	top: 0;
	width: auto;
	height: 210px;
	/* The face's centre (a share of the portrait) lands 26px down the chip,
	   the middle of the strip above the name bar. */
	transform: translate(
		calc(-1 * var(--gm-face-x, 50%)),
		calc(26px - var(--gm-face-y, 27%))
	);
	pointer-events: none;
}
.gm-page .gd-hero-chip-name {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	padding: 3px 6px 4px;
	background: var(--gm-ink);
	color: var(--gm-paper);
	font: 800 12px/1.1 var(--gm-wide);
	font-stretch: 75%;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	text-align: left;
	opacity: 1;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.gm-page .gd-hero-chip-on .gd-hero-chip-name {
	color: var(--gm-sun);
}

/* The name you fight under: a line to write on, the way a bill leaves one. */
.gm-page .gd-name-row {
	display: flex;
	align-items: baseline;
	gap: 14px;
	margin: 2px 0 0;
}
.gm-page .gd-name-row label {
	flex: 0 0 auto;
	font-size: 14px;
	font-weight: 800;
	font-stretch: 75%;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	color: var(--gm-ink);
	opacity: 1;
}
.gm-page .gd-name-row .gd-input {
	flex: 1 1 auto;
	min-width: 0;
	padding: 6px 4px 5px;
	border: 0;
	border-bottom: 3px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	font: 650 20px/1.2 var(--gm-wide);
	color: var(--gm-ink);
}
.gm-page .gd-name-row .gd-input::placeholder {
	color: var(--gm-ink-soft);
	opacity: 1;
	font-weight: 500;
}
.gm-page .gd-name-row .gd-input:focus,
.gm-page .gd-name-row .gd-input:focus-visible {
	outline: none;
	border-bottom-color: var(--gm-coral);
	background: rgba(227, 243, 241, 0.45);
}

/* The course: an outlined block that fills with ink on hover. Quieter than
   the main event, louder than the undercard — it is the fighter's own entry. */
.gm-page .gd-play-item-tutorial.gd-play-item-compact {
	grid-template-columns: minmax(0, 1fr);
	row-gap: 2px;
	padding: 8px 16px;
	border: 2px solid var(--gm-ink);
	transition: color 0.2s;
}
.gm-page .gd-play-item-tutorial.gd-play-item-compact::before {
	background: var(--gm-ink);
}
.gm-page .gd-play-item-tutorial.gd-play-item-compact:hover,
.gm-page .gd-play-item-tutorial.gd-play-item-compact:focus-visible {
	color: var(--gm-sun);
}
.gm-page .gd-play-item-tutorial.gd-play-item-compact:hover > span,
.gm-page .gd-play-item-tutorial.gd-play-item-compact:focus-visible > span {
	color: var(--gm-paper);
}
.gm-page .gd-play-item-tutorial strong {
	display: flex;
	align-items: center;
	gap: 10px;
	font-size: 22px;
	color: inherit;
}
.gm-page .gd-badge {
	display: inline-block;
	padding: 2px 7px;
	border: 2px solid currentColor;
	border-radius: 0;
	background: none;
	color: inherit;
	font: 800 13px/1.1 var(--gm-wide);
	font-stretch: 85%;
	font-variant-numeric: tabular-nums;
	letter-spacing: 0.04em;
}

/* ---- the status line ---- */
.gm-page .gd-server {
	display: flex;
	align-items: center;
	gap: 12px;
	min-height: 32px;
	margin-top: 0;
	padding: 10px 190px 0 0;
	border-top: 2px solid var(--gm-ink);
	font: 750 13px/1.3 var(--gm-wide);
	font-stretch: 80%;
	letter-spacing: 0.06em;
	text-transform: uppercase;
	color: var(--gm-ink);
	opacity: 1;
}
.gm-page .gd-server .gd-room {
	margin-left: auto;
	color: var(--gm-ink-soft);
	opacity: 1;
	font: inherit;
	letter-spacing: inherit;
}
.gm-page .gd-dot {
	flex: 0 0 auto;
	width: 11px;
	height: 11px;
	border-radius: 50%;
	border: 2px solid var(--gm-ink);
	background: none;
	box-shadow: none;
}
.gm-page .gd-dot-on { background: var(--gm-sun); }
.gm-page .gd-dot-off { background: var(--gm-coral); }
.gm-page .gd-dot-wait { animation: gm-breathe 1.2s ease-in-out infinite; }

/* ---- the print run ----
   One entrance, once, on load: the coral plates slide into their misregister
   and the main event rolls on like a fresh pass of the drum. Every element is
   already visible in its final colour; only the plates travel. */
@media (prefers-reduced-motion: no-preference) {
	.gm-page .gd-card-home .gm-word-under,
	.gm-plate-under {
		animation: gm-register 0.9s var(--gm-ease) both;
	}
	.gm-page .gd-card-home .gm-word-high {
		animation: gm-slice 0.7s 0.15s var(--gm-ease) both;
	}
	.gm-plate-figure {
		animation: gm-roll 0.8s 0.12s var(--gm-ease) both;
	}
	.gm-page .gd-card-home .gd-play-item-primary {
		animation: gm-roll 0.8s 0.2s var(--gm-ease) both;
	}
}
@keyframes gm-register {
	from { translate: -22px -14px; }
}
@keyframes gm-slice {
	from { transform: translate(0, 0); }
}
@keyframes gm-roll {
	from { clip-path: inset(0 0 100% 0); }
	to { clip-path: inset(0 0 -20% 0); }
}

/* ---- the sub-views ----
   Host, join, how to play and the settings print on the same sheet under a
   shrunken masthead; the wordmark becomes the way home. */
.gm-page .gm-bill:not(.gd-card-home) .gd-menu-head {
	flex-direction: row;
	align-items: center;
	gap: 28px;
	padding-bottom: 18px;
	border-bottom: 2px solid var(--gm-ink);
}
.gm-page .gm-bill:not(.gd-card-home) .gd-logo-title {
	font-size: clamp(48px, 5vw, 68px);
}
.gm-page .gm-bill:not(.gd-card-home) .gd-menu-head .gd-sub {
	font-size: 15px;
	max-width: 30ch;
	color: var(--gm-ink-soft);
}
.gm-sheet {
	width: 100%;
	max-width: 860px;
	margin: 30px 0 34px;
	flex: 1 0 auto;
}
.gm-aside {
	display: none;
}
@media (min-width: 1180px) {
	.gm-page .gm-bill:not(.gd-card-home) {
		display: grid;
		grid-template-columns: minmax(0, 860px) minmax(0, 1fr);
		grid-template-rows: auto 1fr auto;
		grid-template-areas:
			"head head"
			"sheet aside"
			"foot foot";
		column-gap: 48px;
	}
	.gm-page .gm-bill:not(.gd-card-home) .gd-menu-head { grid-area: head; }
	.gm-page .gm-bill:not(.gd-card-home) .gm-sheet { grid-area: sheet; }
	.gm-page .gm-bill:not(.gd-card-home) .gd-server { grid-area: foot; align-self: end; }
	.gm-aside {
		grid-area: aside;
		display: block;
		position: sticky;
		top: 30px;
		align-self: start;
		margin-top: 40px;
	}
	.gm-aside .gm-plate {
		height: clamp(260px, 46vh, 440px);
	}
	/* The settings are tools: no picture, and the sheet takes the width. */
	.gm-page.gm-view-controls .gm-bill:not(.gd-card-home),
	.gm-page.gm-view-graphics .gm-bill:not(.gd-card-home),
	.gm-page.gm-view-sound .gm-bill:not(.gd-card-home) {
		grid-template-columns: minmax(0, 1fr);
		grid-template-areas: "head" "sheet" "foot";
	}

	/* Join: the whole cast, overlapped in a line — who may be in the room. */
	.gm-aside-cast {
		position: relative;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		overflow: hidden;
		padding-top: 12%;
	}
	.gm-aside-cast .gm-sun {
		left: 50%;
		top: -6%;
		height: 100%;
	}
	/* Sized by the column's width, never its height: four figures that
	   overlap by a fifth each always fit the aside. */
	.gm-cast-member {
		position: relative;
		flex: 0 0 31%;
		aspect-ratio: 256 / 384;
		margin: 0 -4%;
		transform: scale(0.86);
		transform-origin: bottom;
	}
	.gm-cast-member:nth-child(odd) {
		z-index: 2;
		transform: none;
	}
	.gm-cast-member .gm-plate-under,
	.gm-cast-member .gm-plate-figure {
		position: absolute;
		inset: auto 0 0 0;
		height: 100%;
		right: auto;
	}

	/* How to play: the fighter close up, cropped by the sheet's edge. */
	.gm-aside-close {
		position: relative;
		height: clamp(300px, 50vh, 480px);
		overflow: hidden;
	}
	.gm-aside-close .gm-sun {
		left: 40%;
		top: 4%;
		height: 72%;
	}
	.gm-aside-close .gm-plate-under,
	.gm-aside-close .gm-plate-figure {
		position: absolute;
		left: 4%;
		top: 0;
		bottom: auto;
		right: auto;
		/* A bust, not a face: past ~1.4x the 256x384 source turns to blocks. */
		height: 140%;
	}
}
.gm-page .gm-sheet .gd-title {
	margin: 0 0 14px;
	font-family: var(--gm-wide);
	font-size: clamp(40px, 4.6vw, 64px);
	font-weight: 900;
	font-stretch: 125%;
	line-height: 0.95;
	letter-spacing: -0.02em;
	text-transform: uppercase;
	color: var(--gm-ink);
	text-shadow: 0.05em 0.045em 0 var(--gm-coral);
}
.gm-page .gm-sheet .gd-sub {
	margin: 0 0 22px;
	max-width: 60ch;
	font-size: 16px;
	color: var(--gm-ink-soft);
	opacity: 1;
}

/* Shared primitives, printed. */
.gm-page .gd-btn {
	flex: 0 0 auto;
	min-width: 120px;
	padding: 12px 22px;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 800 15px/1.1 var(--gm-wide);
	font-stretch: 80%;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	cursor: pointer;
	transition: background-color 0.18s, color 0.18s;
}
.gm-page .gd-btn:hover:not(:disabled) {
	background: var(--gm-ink);
	border-color: var(--gm-ink);
	color: var(--gm-stock);
}
.gm-page .gd-btn:disabled,
.gm-page .gd-btn-primary:disabled {
	background: none;
	border-style: dashed;
	color: var(--gm-ink-soft);
	opacity: 1;
	cursor: not-allowed;
}
.gm-page .gd-btn-primary {
	background: var(--gm-sun);
	color: var(--gm-ink);
}
.gm-page .gd-btn-primary:hover:not(:disabled) {
	color: var(--gm-sun);
}
.gm-page .gd-row-actions {
	gap: 12px;
	margin-top: 22px;
}
.gm-page .gd-input {
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: var(--gm-paper);
	color: var(--gm-ink);
	font: 600 18px/1.3 var(--gm-wide);
	padding: 11px 14px;
}
.gm-page .gd-input::placeholder {
	color: var(--gm-ink-soft);
	opacity: 0.85;
}
.gm-page .gd-input:focus {
	outline: 3px solid var(--gm-coral);
	outline-offset: 0;
	border-color: var(--gm-ink);
}
.gm-page .gd-error {
	color: var(--gm-ink);
	font-weight: 700;
	font-size: 15px;
}
.gm-page .gd-error:not(:empty) {
	padding: 10px 14px;
	border: 2px solid var(--gm-ink);
	background: var(--gm-coral);
}
.gm-page .gd-chip {
	padding: 8px 13px;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 800 13px/1.1 var(--gm-wide);
	font-stretch: 80%;
	letter-spacing: 0.07em;
	text-transform: uppercase;
	opacity: 1;
}
.gm-page .gd-chip:hover:not(:disabled):not(.gd-chip-disabled) {
	background: var(--gm-paper);
	border-color: var(--gm-ink);
	color: var(--gm-ink);
}
.gm-page .gd-chip-on,
.gm-page .gd-chip-on:hover:not(:disabled):not(.gd-chip-disabled) {
	background: var(--gm-ink);
	border-color: var(--gm-ink);
	color: var(--gm-sun);
}
.gm-page .gd-chip:disabled,
.gm-page .gd-chip.gd-chip-disabled {
	border-style: dashed;
	background: none;
	color: var(--gm-ink-soft);
	border-color: var(--gm-ink-soft);
	opacity: 0.7;
}
.gm-page .gd-choice {
	gap: 8px;
}

/* ---- host form ---- */
.gm-page .gd-field {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 18px;
	margin: 0;
	padding: 12px 0;
	border-top: 1.5px solid var(--gm-ink);
	font-size: 16px;
}
.gm-page .gd-field:has(> .gd-field-note) {
	flex-wrap: wrap;
	row-gap: 6px;
}
.gm-page .gd-field > .gd-field-note {
	flex-basis: 100%;
	margin: 0;
}
.gm-page .gd-field-label {
	font-weight: 650;
	color: var(--gm-ink);
	opacity: 1;
}
.gm-page .gd-field-label input[type="checkbox"] {
	-webkit-appearance: none;
	appearance: none;
	display: inline-grid;
	place-content: center;
	width: 20px;
	height: 20px;
	margin: 0 8px 0 0;
	vertical-align: -4px;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	cursor: pointer;
}
.gm-page .gd-field-label input[type="checkbox"]::after {
	content: "";
	width: 10px;
	height: 6px;
	border: solid var(--gm-ink);
	border-width: 0 0 3px 3px;
	transform: translateY(-2px) rotate(-45deg) scale(0);
	transition: transform 0.15s var(--gm-ease);
}
.gm-page .gd-field-label input[type="checkbox"]:checked {
	background: var(--gm-sun);
}
.gm-page .gd-field-label input[type="checkbox"]:checked::after {
	transform: translateY(-2px) rotate(-45deg) scale(1);
}
.gm-page .gd-field-label input[type="checkbox"]:disabled {
	cursor: not-allowed;
	border-style: dashed;
}
.gm-page .gd-field-note {
	margin: -4px 0 12px;
	max-width: 70ch;
	font-size: 14px;
	line-height: 1.45;
	text-align: left;
	color: var(--gm-ink-soft);
	opacity: 1;
}
.gm-page .gd-field-warn {
	margin: 6px 0 12px;
	padding: 10px 14px;
	border: 2px solid var(--gm-ink);
	background: var(--gm-sun);
	color: var(--gm-ink);
	font-weight: 600;
}
.gm-page .gd-link-btn {
	margin-left: 6px;
	padding: 0;
	border: 0;
	background: none;
	color: var(--gm-ink);
	font: inherit;
	font-weight: 800;
	text-decoration: underline;
	text-decoration-thickness: 2px;
	text-underline-offset: 3px;
	cursor: pointer;
}
.gm-page .gd-link-btn:hover {
	text-decoration-color: var(--gm-coral);
}
.gm-page .gd-stepper {
	display: inline-flex;
	align-items: stretch;
	border: 2px solid var(--gm-ink);
}
.gm-page .gd-stepper-btn {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 40px;
	height: 40px;
	border: 0;
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 800 22px/1 var(--gm-wide);
	cursor: pointer;
	user-select: none;
}
.gm-page .gd-stepper-btn:hover:not(:disabled) {
	background: var(--gm-sun);
}
.gm-page .gd-stepper-btn:disabled {
	opacity: 0.35;
	cursor: not-allowed;
}
.gm-page .gd-stepper input[type="number"],
.gm-page .gd-field input[type="number"] {
	width: 64px;
	height: 40px;
	box-sizing: border-box;
	padding: 0 4px;
	border: 0;
	border-left: 2px solid var(--gm-ink);
	border-right: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 800 18px/1 var(--gm-wide);
	font-variant-numeric: tabular-nums;
	text-align: center;
	-moz-appearance: textfield;
}
.gm-page .gd-stepper input[type="number"]::-webkit-outer-spin-button,
.gm-page .gd-stepper input[type="number"]::-webkit-inner-spin-button {
	-webkit-appearance: none;
	margin: 0;
}
.gm-page .gd-stepper input[type="number"]:focus {
	outline: 3px solid var(--gm-coral);
	outline-offset: -3px;
}
.gm-page .gd-field-stack {
	display: flex;
	flex-direction: column;
	gap: 10px;
	margin: 0;
	padding: 12px 0;
	border-top: 1.5px solid var(--gm-ink);
}
.gm-page .gd-field-stack .gd-field-note {
	margin: 0;
}
.gm-page .gd-password-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 18px;
}
.gm-page .gd-field-optional {
	font-weight: 500;
	color: var(--gm-ink-soft);
	opacity: 1;
}
.gm-page .gd-password-wrap {
	position: relative;
	display: flex;
	align-items: center;
	flex: 0 1 280px;
	min-width: 0;
}
.gm-page .gd-password-wrap .gd-input {
	width: 100%;
	font-size: 16px;
	padding: 9px 74px 9px 12px;
}
.gm-page .gd-password-toggle {
	position: absolute;
	right: 6px;
	padding: 5px 10px;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 800 12px/1 var(--gm-wide);
	font-stretch: 80%;
	letter-spacing: 0.06em;
	text-transform: uppercase;
	cursor: pointer;
}
.gm-page .gd-password-toggle:hover {
	background: var(--gm-ink);
	color: var(--gm-paper);
}
.gm-page .gd-advanced {
	margin: 0;
	padding: 12px 0 0;
	border-top: 1.5px solid var(--gm-ink);
}
.gm-page .gd-advanced-toggle {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	margin: 0 0 6px;
	padding: 4px 0;
	border: 0;
	background: none;
	color: var(--gm-ink);
	font: 700 15px/1.2 var(--gm-wide);
	font-stretch: 85%;
	text-decoration: underline;
	text-decoration-thickness: 2px;
	text-underline-offset: 5px;
	cursor: pointer;
}
.gm-page .gd-advanced-toggle:hover {
	text-decoration-color: var(--gm-coral);
}
/* The summary is the ticket: what the button is about to make, in one line,
   printed in Sunflower on a Midnight slip. */
.gm-page .gd-summary {
	margin: 22px 0 0;
	padding: 14px 18px;
	background: var(--gm-ink);
	color: var(--gm-sun);
	font: 700 16px/1.4 var(--gm-wide);
	font-stretch: 90%;
	letter-spacing: 0.01em;
	opacity: 1;
	border: 0;
	border-radius: 0;
}

/* ---- join + the open-room list ---- */
.gm-page .gd-join-hint {
	margin: 0 0 14px;
	max-width: 62ch;
	font-size: 16px;
	line-height: 1.45;
	color: var(--gm-ink-soft);
	opacity: 1;
}
.gm-page .gd-join-example {
	padding: 1px 6px;
	background: var(--gm-paper);
	color: var(--gm-ink);
	font: 600 14px/1.4 ui-monospace, "SF Mono", Menlo, monospace;
	border-radius: 0;
}
.gm-page .gd-server-browser {
	margin-top: 34px;
	padding-top: 0;
	border: 0;
}
.gm-page .gd-server-browser .gd-section-head {
	margin-bottom: 14px;
}
.gm-page .gd-browser-filters {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 10px 18px;
	margin-bottom: 14px;
}
.gm-page .gd-browser-filters .gd-input {
	flex: 1 1 220px;
	width: auto;
	font-size: 16px;
	padding: 9px 12px;
}
.gm-page .gd-browser-sorts {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}
.gm-page .gd-browser-list {
	display: flex;
	flex-direction: column;
	max-height: none;
	overflow: visible;
	border-bottom: 2px solid var(--gm-ink);
}
.gm-page .gd-browser-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 18px;
	padding: 12px 4px;
	border: 0;
	border-top: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
}
.gm-page .gd-browser-row:hover {
	background: rgba(227, 243, 241, 0.4);
}
.gm-page .gd-browser-main {
	display: flex;
	flex-direction: column;
	gap: 3px;
	min-width: 0;
}
.gm-page .gd-browser-title {
	display: flex;
	align-items: center;
	gap: 8px;
	font-weight: 800;
	font-size: 17px;
}
.gm-page .gd-browser-id {
	font: 700 15px/1.2 ui-monospace, "SF Mono", Menlo, monospace;
	color: var(--gm-ink);
	opacity: 1;
}
.gm-page .gd-browser-meta {
	font-size: 14px;
	color: var(--gm-ink-soft);
	opacity: 1;
}
.gm-page .gd-browser-side {
	display: flex;
	align-items: center;
	gap: 14px;
}
.gm-page .gd-browser-ping {
	min-width: 52px;
	text-align: right;
	font: 800 15px/1 var(--gm-wide);
	font-variant-numeric: tabular-nums;
	color: var(--gm-ink);
	opacity: 1;
}
.gm-page .gd-badge-lan {
	background: var(--gm-sun);
	border-color: var(--gm-ink);
	color: var(--gm-ink);
}

/* ---- how to play ---- */
.gm-page .gd-section {
	display: flex;
	flex-direction: column;
	gap: 0;
}
.gm-page .gd-section + .gd-section {
	margin-top: 30px;
}
.gm-page .gd-section-head {
	display: flex;
	align-items: center;
	gap: 12px;
	margin: 0 0 8px;
	font: 850 15px/1.1 var(--gm-wide);
	font-stretch: 75%;
	letter-spacing: 0.12em;
	text-transform: uppercase;
	color: var(--gm-ink);
}
.gm-page .gd-section-head::after {
	content: "";
	flex: 1;
	height: 2px;
	background: var(--gm-ink);
}
.gm-page .gd-how-row {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 11px 0;
	border-bottom: 1.5px solid rgba(19, 34, 58, 0.35);
	font-size: 16px;
	line-height: 1.45;
	color: var(--gm-ink);
}
.gm-page .gd-how-row > span:last-child {
	/* One description column whatever the key count: the text owns everything
	   right of a fixed key gutter, so the rows read as a table. */
	flex: 0 0 calc(100% - 150px);
	margin-left: auto;
}
.gm-page .gd-key {
	flex: 0 0 auto;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 38px;
	padding: 6px 10px 5px;
	border: 2px solid var(--gm-ink);
	border-bottom-width: 4px;
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 800 14px/1 var(--gm-wide);
	font-stretch: 85%;
	letter-spacing: 0.04em;
	text-transform: uppercase;
	box-sizing: border-box;
}
.gm-page .gd-how-note {
	margin: 24px 0 0;
	max-width: 66ch;
	font-size: 15px;
	line-height: 1.5;
	color: var(--gm-ink-soft);
	opacity: 1;
}
.gm-page .gd-how-note strong {
	color: var(--gm-ink);
}
.gm-page .gd-how-actions {
	margin-top: 22px;
}

/* ---- options, graphics, sound ---- */
.gm-page .gd-setting {
	margin: 0;
	padding: 14px 0;
	border-bottom: 0;
	border-top: 1.5px solid var(--gm-ink);
}
.gm-page .gd-setting-head {
	font-size: 16px;
	font-weight: 700;
	color: var(--gm-ink);
}
.gm-page .gd-setting-hint {
	font-size: 14px;
	color: var(--gm-ink-soft);
	opacity: 1;
	max-width: 70ch;
}
.gm-page .gd-note {
	color: var(--gm-ink);
	font-weight: 700;
	font-size: 14px;
}
.gm-page .gd-bind-table {
	font-size: 15px;
}
.gm-page .gd-bind-table th {
	font-weight: 650;
	color: var(--gm-ink);
	opacity: 1;
	padding: 6px 14px 6px 0;
}
.gm-page .gd-bind-table tr + tr th,
.gm-page .gd-bind-table tr + tr td {
	border-top: 1px solid rgba(19, 34, 58, 0.3);
}
.gm-page .gd-slot {
	padding: 8px 10px;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 700 14px/1.1 var(--gm-wide);
	font-stretch: 85%;
	letter-spacing: 0.03em;
}
.gm-page .gd-slot:hover {
	background: var(--gm-sun);
	border-color: var(--gm-ink);
	color: var(--gm-ink);
}
.gm-page .gd-slot-empty {
	background: none;
	border-style: dashed;
	opacity: 1;
	color: var(--gm-ink-soft);
}
.gm-page .gd-slot-live,
.gm-page .gd-slot-live:hover {
	background: var(--gm-ink);
	border-color: var(--gm-ink);
	color: var(--gm-sun);
}
.gm-page .gd-sky-card {
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: var(--gm-ink);
	color: var(--gm-paper);
	transition: transform 0.25s var(--gm-ease);
}
.gm-page .gd-sky-card img {
	opacity: 1;
}
.gm-page .gd-sky-card span {
	font: 800 13px/1.1 var(--gm-wide);
	font-stretch: 80%;
	letter-spacing: 0.08em;
	padding: 9px 12px;
}
.gm-page .gd-sky-card:hover {
	border-color: var(--gm-ink);
	transform: translateY(-2px);
}
.gm-page .gd-sky-card-on,
.gm-page .gd-sky-card-on:hover {
	border-color: var(--gm-ink);
	box-shadow: none;
	background: var(--gm-sun);
}
.gm-page .gd-sky-card-on span {
	color: var(--gm-ink);
}
.gm-page .gd-sound {
	min-width: 0;
	max-width: 640px;
	gap: 0;
}
.gm-page .gd-sound-row {
	grid-template-columns: 110px minmax(0, 1fr) 44px max-content;
	padding: 12px 0;
	border-top: 1.5px solid var(--gm-ink);
}
.gm-page .gd-sound-row-label {
	font-size: 16px;
	font-weight: 700;
	opacity: 1;
	color: var(--gm-ink);
}
.gm-page .gd-sound-slider {
	height: 6px;
	border-radius: 0;
	background: var(--gm-ink);
}
.gm-page .gd-sound-slider::-webkit-slider-thumb {
	width: 20px;
	height: 20px;
	border-radius: 0;
	background: var(--gm-sun);
	border: 2px solid var(--gm-ink);
}
.gm-page .gd-sound-slider::-moz-range-thumb {
	width: 18px;
	height: 18px;
	border-radius: 0;
	background: var(--gm-sun);
	border: 2px solid var(--gm-ink);
}
.gm-page .gd-sound-val {
	font: 800 15px/1 var(--gm-wide);
	font-variant-numeric: tabular-nums;
	opacity: 1;
	color: var(--gm-ink);
}
.gm-page .gd-sound-btn {
	padding: 6px 9px;
	border: 2px solid var(--gm-ink);
	border-radius: 0;
	background: none;
	color: var(--gm-ink);
	font: 800 12px/1 var(--gm-wide);
	font-stretch: 80%;
	letter-spacing: 0.06em;
	text-transform: uppercase;
}
.gm-page .gd-sound-btn:hover {
	border-color: var(--gm-ink);
	background: var(--gm-paper);
	color: var(--gm-ink);
}
.gm-page .gd-sound-btn-on,
.gm-page .gd-sound-btn-on:hover {
	background: var(--gm-coral);
	border-color: var(--gm-ink);
	color: var(--gm-ink);
}
.gm-page .gd-sound-foot {
	padding-top: 14px;
	border-top: 1.5px solid var(--gm-ink);
}

/* ---- the first-time card ----
   A flyer pasted over the bill: Sunflower stock, a Midnight frame, and the
   course as the biggest thing on it. */
.gm-page .gd-prompt-backdrop {
	position: fixed;
	inset: 0;
	z-index: 60;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 20px;
	background: rgba(19, 34, 58, 0.55);
	backdrop-filter: none;
}
.gm-page .gd-prompt {
	position: relative;
	box-sizing: border-box;
	width: min(460px, 100%);
	padding: 30px 30px 24px;
	border: 3px solid var(--gm-ink);
	border-radius: 0;
	background: var(--gm-sun);
	color: var(--gm-ink);
	box-shadow: 0 24px 60px rgba(19, 34, 58, 0.45);
	transform: rotate(-1.2deg);
	animation: gm-paste 0.5s var(--gm-ease) both;
}
@keyframes gm-paste {
	from { transform: rotate(-4deg) translateY(24px) scale(0.96); }
}
@media (prefers-reduced-motion: reduce) {
	.gm-page .gd-prompt { animation: none; }
}
.gm-page .gd-prompt-title {
	margin: 0 0 6px;
	font: 900 44px/0.95 var(--gm-wide);
	font-stretch: 125%;
	letter-spacing: -0.02em;
	text-transform: uppercase;
	color: var(--gm-ink);
	text-shadow: 0.05em 0.045em 0 var(--gm-coral);
}
.gm-page .gd-prompt-body {
	margin: 0 0 20px;
	font-size: 17px;
	font-weight: 560;
	color: var(--gm-ink);
	opacity: 1;
}
.gm-page .gd-prompt-actions {
	display: flex;
	flex-direction: column;
	gap: 10px;
}
.gm-page .gd-prompt .gd-play-item-tutorial {
	display: flex;
	align-items: center;
	justify-content: space-between;
	width: 100%;
	box-sizing: border-box;
	padding: 18px 20px;
	border: 0;
	border-radius: 0;
	background: var(--gm-ink);
	color: var(--gm-sun);
	cursor: pointer;
	transition: background-color 0.2s;
}
.gm-page .gd-prompt .gd-play-item-tutorial:hover {
	background: var(--gm-ink-soft);
}
.gm-page .gd-prompt .gd-play-item-tutorial strong {
	font: 900 24px/1 var(--gm-wide);
	font-stretch: 110%;
	text-transform: uppercase;
	letter-spacing: -0.01em;
	color: inherit;
}
.gm-page .gd-prompt-skip {
	width: 100%;
	background: none;
}
.gm-page .gd-prompt-never {
	margin-top: 14px;
	padding: 4px 0;
	border: 0;
	background: none;
	color: var(--gm-ink);
	font: 650 14px/1.2 var(--gm-wide);
	text-decoration: underline;
	text-decoration-thickness: 1.5px;
	text-underline-offset: 4px;
	letter-spacing: 0;
	text-transform: none;
	cursor: pointer;
}
.gm-page .gd-prompt-never:hover {
	text-decoration-color: var(--gm-coral);
}

/* ---- narrower sheets ----
   Below a laptop the bill and the fighter stack, and the plate shrinks; the
   bars restack from rows to one column, which is the modular system doing
   its job rather than a layout giving up. */
@media (max-width: 1020px) {
	.gm-page .gm-bill.gd-card-home {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: none;
		grid-template-areas:
			"head"
			"main"
			"fighter"
			"foot";
	}
	.gm-page .gd-home-fighter {
		margin-top: 8px;
	}
	.gm-page .gd-home-fighter {
		--gm-plate-h: clamp(260px, 44vh, 380px);
	}
	.gm-page .gd-more-body {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}
@media (max-width: 640px) {
	.gd-menu-page.gm-page {
		padding: 10px;
	}
	.gm-page .gd-card.gm-bill {
		min-height: calc(100dvh - 20px);
		padding: 34px 18px 70px;
	}
	.gm-reg {
		width: 18px;
		height: 18px;
		background:
			radial-gradient(circle, transparent 3.5px, var(--gm-ink) 4px 5.5px, transparent 6px),
			linear-gradient(var(--gm-ink), var(--gm-ink)) center / 1.5px 100% no-repeat,
			linear-gradient(var(--gm-ink), var(--gm-ink)) center / 100% 1.5px no-repeat;
	}
	.gm-reg-tl, .gm-reg-tr { top: 4px; }
	.gm-reg-bl, .gm-reg-br { bottom: 4px; }
	.gm-reg-tl, .gm-reg-bl { left: 4px; }
	.gm-reg-tr, .gm-reg-br { right: 4px; }
	.gm-page .gd-logo-title {
		font-size: min(24vw, 104px);
	}
	.gm-page .gm-bill.gd-card-home {
		row-gap: 20px;
	}
	/* On a phone the fighter comes straight after the main event: who you are
	   is the second thing a player checks, the undercard the third. */
	.gm-page .gd-card-home .gd-home-main {
		display: contents;
	}
	.gm-page .gm-bill.gd-card-home {
		grid-template-areas:
			"head"
			"quick"
			"fighter"
			"under"
			"more"
			"foot";
	}
	.gm-page .gd-card-home .gd-play-item-primary { grid-area: quick; }
	.gm-page .gd-card-home .gm-undercard { grid-area: under; }
	.gm-page .gd-card-home .gd-more { grid-area: more; }
	.gm-page .gd-play-item-primary {
		padding: 20px 20px 18px;
	}
	.gm-page .gd-play-item-compact {
		grid-template-columns: minmax(0, 1fr) auto;
		row-gap: 2px;
	}
	.gm-page .gd-play-item-compact > span {
		grid-column: 1;
		grid-row: 2;
	}
	.gm-page .gd-play-item-compact .gm-arrow {
		grid-column: 2;
		grid-row: 1 / span 2;
	}
	.gm-page .gd-play-item-tutorial.gd-play-item-compact > span {
		grid-row: auto;
	}
	.gm-page .gd-home-fighter {
		--gm-plate-h: 250px;
	}
	.gm-page .gd-hero-chip {
		height: 64px;
	}
	.gm-page .gd-more-body {
		grid-template-columns: minmax(0, 1fr);
	}
	.gm-page .gd-server {
		flex-wrap: wrap;
		padding-right: 0;
	}
	.gm-page .gd-server .gd-room {
		margin-left: 0;
		flex-basis: 100%;
	}
	.gm-page .gd-repo {
		right: 18px;
		bottom: 20px;
	}
	.gm-page .gm-bill:not(.gd-card-home) .gd-menu-head {
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
	}
	.gm-page .gd-field,
	.gm-page .gd-password-row {
		flex-wrap: wrap;
	}
	.gm-page .gd-password-wrap {
		flex: 1 1 100%;
	}
	.gm-page .gd-browser-row {
		flex-direction: column;
		align-items: stretch;
	}
	.gm-page .gd-browser-side {
		justify-content: space-between;
	}
	.gm-page .gd-how-row {
		flex-wrap: wrap;
	}
	.gm-page .gd-how-row > span:last-child {
		margin-left: 0;
		flex-basis: 100%;
	}
	.gm-page .gd-sound-row {
		grid-template-columns: 1fr 44px 46px;
	}
	.gm-page .gd-sound-row-label {
		grid-column: 1 / -1;
	}
}
`;
