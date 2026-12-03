/**
 * The riso fight bill's tokens, shared by every out-of-game surface: the root
 * menu (`menuStyles.ts`), the Esc menu, the training panel and the map maker.
 *
 * Sea-teal stock printed in three inks — Sunflower, Coral, Midnight — with
 * grain over it and Archivo (variable width, self-hosted) as the one family.
 * DESIGN.md is the system; this file is its source of values. A surface that
 * wants the look either sits under `.gm-page`/`.gm-skin` (and gets the menu's
 * components) or reads these constants and `RISO_VARS` into its own sheet.
 */

/** The four inks and the stock, by name. Every colour on the page is one of these. */
/**
 * Lighter than the Waterfront's deepest water on purpose: Midnight body text
 * on #2E9DAE measures ~4.9:1 and the softer secondary ink falls under 4.5:1;
 * on this stock both clear it (~6.4:1 and ~4.8:1).
 */
const STOCK = "#43b3c1";
export const STOCK_DEEP = "#2f9aa9";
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
export const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .07 0 0 0 0 .13 0 0 0 0 .23 0 0 0 .6 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`;

export const FONT_FACES = `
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

/**
 * The custom properties every riso surface declares on its root, so a rule
 * written for one (`var(--gm-ink)`) means the same thing on all of them.
 */
export const RISO_VARS = `
	--gm-stock: ${STOCK};
	--gm-stock-deep: ${STOCK_DEEP};
	--gm-paper: ${PAPER};
	--gm-sun: ${SUN};
	--gm-coral: ${CORAL};
	--gm-ink: ${INK};
	--gm-ink-soft: ${INK_SOFT};
	--gm-ease: cubic-bezier(0.16, 1, 0.3, 1);
	--gm-wide: "Archivo", ui-sans-serif, system-ui, sans-serif;
`;
