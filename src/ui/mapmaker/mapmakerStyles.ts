/**
 * The map maker's stylesheet, injected by `MapMaker` the way the menu and the
 * sprite workshop inject theirs.
 *
 * It is a workbench printed on the menu's riso bill (DESIGN.md): sea-teal
 * stock with its grain, Midnight type and rules in Archivo, unprinted-paper
 * wells to type into, Sunflower for the selection and the one primary action,
 * Coral for the play button and anything that warns. The only full-colour
 * thing on the bench is the map. Two buttons are louder than everything else
 * on purpose: **Test vs bots** (Coral, the Mario Maker play button) and
 * **Publish** (Sunflower, the end of the journey).
 *
 * Under 900px the side panel folds under the canvas and the tool rail becomes
 * a row, so the editor still works on a tablet held either way.
 *
 * **Type is a five-step scale, and 12px is the floor.** Every size below is a
 * `--mm-fs-*` token: xs 12 (key hints, badges, captions), sm 13 (labels,
 * status, secondary text), md 15 (body, buttons, inputs, the checks), lg 17
 * (the map's name) and xl 20 (dialog titles). The first version sized a
 * workbench like a HUD — tool keys at 8px, labels at 10–11px — and more than
 * half its text was under 13px.
 */

import { FONT_FACES, GRAIN, RISO_VARS } from "../riso";

export const MAPMAKER_CSS = `
${FONT_FACES}
.mm-root {
${RISO_VARS}
	--mm-fs-xs: 12px;
	--mm-fs-sm: 13px;
	--mm-fs-md: 15px;
	--mm-fs-lg: 17px;
	--mm-fs-xl: 20px;
	position: fixed;
	inset: 0;
	z-index: 50;
	display: flex;
	flex-direction: column;
	font-family: var(--gm-wide);
	font-size: var(--mm-fs-md);
	line-height: 1.4;
	color: var(--gm-ink);
	background-color: var(--gm-stock);
	background-image: ${GRAIN};
	background-size: 220px 220px;
	-webkit-font-smoothing: antialiased;
	scrollbar-color: var(--gm-ink) var(--gm-stock-deep);
	user-select: none;
	-webkit-user-select: none;
}
.mm-root input, .mm-root select, .mm-root textarea, .mm-root pre { user-select: text; -webkit-user-select: text; }
.mm-root button { font: inherit; color: inherit; }
.mm-root kbd {
	display: inline-block;
	min-width: 18px;
	padding: 0 5px;
	border: 1px solid rgba(19, 34, 58, 0.88);
	border-bottom-width: 2px;
	border-radius: 0;
	font-size: var(--mm-fs-xs);
	line-height: 18px;
	text-align: center;
	color: var(--gm-ink-soft);
}
.mm-muted { color: var(--gm-ink-soft); }
.mm-muted.small, .mm-root .small { font-size: var(--mm-fs-sm); line-height: 1.5; }
.mm-spacer { flex: 1 1 auto; }

/* ── buttons ─────────────────────────────────────────────────────────── */
.mm-btn {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 8px 14px;
	border: 1px solid rgba(19, 34, 58, 0.70);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.08);
	cursor: pointer;
	white-space: nowrap;
	transition: background 0.12s, border-color 0.12s, transform 0.06s;
}
.mm-btn:hover:not(:disabled) { background: rgba(19, 34, 58, 0.16); border-color: var(--gm-ink); }
.mm-btn:active:not(:disabled) { transform: translateY(1px); }
.mm-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.mm-btn:focus-visible, .mm-tool:focus-visible, .mm-swatch:focus-visible, .mm-icon:focus-visible { outline: 2px solid var(--gm-ink); outline-offset: 2px; }
.mm-btn-primary { background: var(--gm-sun); border-color: var(--gm-ink); color: var(--gm-ink) !important; font-weight: bold; }
.mm-btn-primary:hover:not(:disabled) { background: var(--gm-sun); border-color: var(--gm-ink); }
.mm-play { background: var(--gm-coral); border-color: var(--gm-ink); color: var(--gm-ink) !important; font-weight: bold; }
.mm-play:hover:not(:disabled) { background: var(--gm-coral); border-color: var(--gm-ink); }
.mm-danger:hover:not(:disabled) { border-color: var(--gm-coral); background: rgba(255, 91, 79, 0.45); }
.mm-icon {
	width: 34px;
	height: 34px;
	border: 1px solid rgba(19, 34, 58, 0.65);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.07);
	cursor: pointer;
	font-size: var(--mm-fs-lg);
}
.mm-icon:disabled { opacity: 0.35; cursor: not-allowed; }
.mm-link {
	border: 0;
	background: none;
	padding: 0;
	color: var(--gm-ink) !important;
	text-decoration: underline;
	text-underline-offset: 2px;
	cursor: pointer;
}
.mm-link.danger { color: var(--gm-ink) !important; }
.mm-x {
	position: absolute;
	top: 10px;
	right: 10px;
	width: 34px;
	height: 34px;
	border: 0;
	border-radius: 0;
	background: transparent;
	font-size: var(--mm-fs-lg);
	cursor: pointer;
	color: var(--gm-ink-soft) !important;
}
.mm-x:hover { background: rgba(19, 34, 58, 0.13); }

/* ── top bar ─────────────────────────────────────────────────────────── */
.mm-bar {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 12px;
	border-bottom: 1px solid rgba(19, 34, 58, 0.50);
	background: rgba(19, 34, 58, 0.12);
	flex: 0 0 auto;
	flex-wrap: wrap;
}
.mm-logo {
	color: var(--gm-ink);
	text-decoration: none;
	letter-spacing: 0.16em;
	text-transform: uppercase;
	font-size: var(--mm-fs-lg);
	white-space: nowrap;
}
.mm-logo span { margin-left: 4px; }
.mm-name {
	width: 220px;
	padding: 7px 10px;
	border: 1px solid transparent;
	border-radius: 0;
	background: rgba(19, 34, 58, 0.05);
	color: var(--gm-ink);
	font: inherit;
	font-size: var(--mm-fs-lg);
	font-weight: bold;
}
.mm-name:hover { border-color: rgba(19, 34, 58, 0.62); }
.mm-name:focus { outline: none; border-color: var(--gm-ink); background: rgba(19, 34, 58, 0.10); }
.mm-group { display: flex; align-items: center; gap: 4px; margin: 0; padding: 0; border: 0; min-width: 0; }
.mm-width span { min-width: 74px; text-align: center; }
.mm-swatch {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 2px;
	padding: 3px;
	border: 2px solid transparent;
	border-radius: 0;
	background: none;
	cursor: pointer;
	font-size: var(--mm-fs-xs);
	color: var(--gm-ink-soft) !important;
}
.mm-swatch canvas { width: 54px; height: 36px; border-radius: 0; image-rendering: pixelated; display: block; }
.mm-swatch.on { border-color: var(--gm-ink); color: var(--gm-ink) !important; }
.mm-swatch:hover:not(.on) { border-color: rgba(19, 34, 58, 0.88); }

.mm-tips {
	position: relative;
	display: flex;
	align-items: center;
	gap: 22px;
	padding: 7px 44px 7px 16px;
	background: rgba(255, 194, 26, 0.30);
	border-bottom: 1px solid var(--gm-ink);
	flex-wrap: wrap;
}
.mm-tips b {
	display: inline-grid;
	place-items: center;
	width: 22px;
	height: 22px;
	margin-right: 8px;
	border-radius: 50%;
	background: var(--gm-sun);
	color: var(--gm-ink);
	font-size: var(--mm-fs-sm);
}
.mm-tips .mm-x { top: 4px; }

/* ── body ────────────────────────────────────────────────────────────── */
.mm-body { flex: 1 1 auto; display: flex; min-height: 0; }
.mm-rail {
	flex: 0 0 92px;
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 8px 6px;
	border-right: 1px solid rgba(19, 34, 58, 0.45);
	background: rgba(19, 34, 58, 0.09);
	overflow-y: auto;
}
.mm-tool {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 2px;
	padding: 7px 2px 6px;
	border: 1px solid transparent;
	border-radius: 0;
	background: none;
	cursor: pointer;
}
.mm-tool:hover { background: rgba(19, 34, 58, 0.08); }
.mm-tool.on { background: var(--gm-sun); border-color: var(--gm-ink); }
.mm-tool-icon { font-size: 22px; line-height: 26px; }
.mm-tool-label { font-size: var(--mm-fs-sm); }
.mm-tool kbd { position: absolute; top: 3px; right: 3px; min-width: 16px; line-height: 16px; padding: 0 3px; opacity: 0.75; }
.mm-tool.small { padding: 5px 2px; }
.mm-tool.small .mm-tool-icon { font-size: 18px; line-height: 22px; }
.mm-rail-sep { height: 1px; margin: 6px 4px; background: rgba(19, 34, 58, 0.13); }

.mm-stage { position: relative; flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.mm-canvas-wrap { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
.mm-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; image-rendering: pixelated; }
/* ── the Decor drawer ───────────────────────────────────────────────── */
.mm-drawer {
	flex: 0 0 292px;
	display: flex;
	flex-direction: column;
	min-height: 0;
	border-right: 1px solid rgba(19, 34, 58, 0.45);
	background: rgba(19, 34, 58, 0.11);
}
.mm-drawer-head { padding: 10px 10px 6px; display: flex; flex-direction: column; gap: 8px; }
.mm-drawer-search {
	width: 100%;
	box-sizing: border-box;
	padding: 8px 10px;
	border: 1px solid rgba(19, 34, 58, 0.70);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.12);
	color: inherit;
	font: inherit;
	font-size: var(--mm-fs-md);
}
.mm-drawer-search:focus { outline: none; border-color: var(--gm-ink); }
.mm-cats { display: flex; flex-wrap: wrap; gap: 4px; }
.mm-cat {
	display: inline-flex;
	align-items: baseline;
	gap: 5px;
	padding: 4px 8px;
	border: 1px solid rgba(19, 34, 58, 0.60);
	border-radius: 0;
	background: transparent;
	color: var(--gm-ink);
	font: inherit;
	font-size: var(--mm-fs-xs);
	cursor: pointer;
}
.mm-cat small { font-size: var(--mm-fs-xs); color: var(--gm-ink-soft); }
.mm-cat:hover { border-color: rgba(19, 34, 58, 0.90); }
.mm-cat.on { border-color: var(--gm-ink); color: var(--gm-ink); background: rgba(255, 194, 26, 0.36); }
.mm-drawer-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 0 10px 10px; }
.mm-drawer h4, .mm-prettify h4 {
	margin: 10px 0 6px;
	font-size: var(--mm-fs-xs);
	letter-spacing: 0.12em;
	text-transform: uppercase;
	color: var(--gm-ink-soft);
}
.mm-prop-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(50px, 1fr)); gap: 4px; }
.mm-prop {
	position: relative;
	aspect-ratio: 1;
	display: grid;
	place-items: center;
	padding: 0;
	border: 1px solid transparent;
	border-radius: 0;
	background: rgba(19, 34, 58, 0.07);
	cursor: pointer;
}
.mm-prop:hover { background: rgba(19, 34, 58, 0.14); }
.mm-prop canvas { width: 40px; height: 40px; image-rendering: pixelated; }
.mm-prop.on { border-color: var(--gm-ink); background: rgba(255, 194, 26, 0.60); }
.mm-prop-anim {
	position: absolute;
	top: 4px;
	right: 4px;
	width: 5px;
	height: 5px;
	border-radius: 50%;
	background: var(--gm-coral);
}
.mm-drawer-foot {
	padding: 10px;
	border-top: 1px solid rgba(19, 34, 58, 0.45);
	display: flex;
	flex-direction: column;
	gap: 6px;
}
.mm-drawer-foot p { margin: 0; }
.mm-drawer-current { display: flex; flex-direction: column; gap: 2px; }
.mm-seg { display: flex; border: 1px solid rgba(19, 34, 58, 0.70); border-radius: 0; overflow: hidden; }
.mm-seg button {
	flex: 1 1 0;
	padding: 6px 4px;
	border: 0;
	border-right: 1px solid rgba(19, 34, 58, 0.55);
	background: transparent;
	color: var(--gm-ink);
	font: inherit;
	font-size: var(--mm-fs-sm);
	cursor: pointer;
}
.mm-seg button:last-child { border-right: 0; }
.mm-seg button.on { background: var(--gm-sun); color: var(--gm-ink); }

/* ── Prettify ────────────────────────────────────────────────────────── */
.mm-prettify { margin-top: 12px; padding-top: 4px; border-top: 1px solid rgba(19, 34, 58, 0.45); }
.mm-prettify > p { margin: 8px 0; }
.mm-dress-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
.mm-dress {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 7px 8px;
	border: 1px solid rgba(19, 34, 58, 0.65);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.05);
	color: inherit;
	font: inherit;
	font-size: var(--mm-fs-sm);
	cursor: pointer;
	text-align: left;
}
.mm-dress:hover { border-color: var(--gm-ink); background: rgba(255, 194, 26, 0.36); }
.mm-dress:active { transform: translateY(1px); }
.mm-status {
	display: flex;
	gap: 14px;
	align-items: center;
	padding: 7px 14px;
	font-size: var(--mm-fs-sm);
	color: var(--gm-ink-soft);
	border-top: 1px solid rgba(19, 34, 58, 0.45);
	background: rgba(19, 34, 58, 0.10);
}
.mm-minimap {
	display: block;
	width: auto;
	max-width: calc(100% - 16px);
	height: 56px;
	object-fit: contain;
	margin: 4px auto;
	border-radius: 0;
	image-rendering: pixelated;
	cursor: pointer;
	outline: 1px solid rgba(19, 34, 58, 0.55);
}

.mm-side {
	flex: 0 0 340px;
	display: flex;
	flex-direction: column;
	gap: 10px;
	padding: 10px;
	border-left: 1px solid rgba(19, 34, 58, 0.45);
	background: rgba(19, 34, 58, 0.09);
	overflow-y: auto;
}
.mm-panel h3, .mm-step h3, .mm-subhead {
	display: flex;
	align-items: center;
	gap: 8px;
	margin: 0 0 10px;
	font-size: var(--mm-fs-sm);
	letter-spacing: 0.12em;
	text-transform: uppercase;
	color: var(--gm-ink);
}
.mm-panel p { margin: 0 0 8px; }
.mm-mapinfo { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.mm-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 8px; }
.mm-fields label, .mm-form label { display: flex; flex-direction: column; gap: 4px; font-size: var(--mm-fs-sm); color: var(--gm-ink-soft); }
.mm-fields input, .mm-form input, .mm-form select, .mm-token input {
	padding: 6px 8px;
	border: 1px solid rgba(19, 34, 58, 0.70);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.12);
	color: var(--gm-ink);
	font: inherit;
	font-size: var(--mm-fs-md);
}
.mm-fields input:focus, .mm-form input:focus, .mm-form select:focus, .mm-token input:focus { outline: none; border-color: var(--gm-ink); }
.mm-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.mm-row.end { justify-content: flex-end; margin-top: 14px; }
.mm-badge { margin-left: auto; padding: 2px 9px; border-radius: 0; font-size: var(--mm-fs-xs); letter-spacing: 0.02em; text-transform: none; }
.mm-badge.ok { background: rgba(255, 91, 79, 0.60); color: var(--gm-ink); }
.mm-badge.warn { background: rgba(255, 91, 79, 0.54); color: var(--gm-ink); }
.mm-badge.bad { background: rgba(255, 91, 79, 0.60); color: var(--gm-ink); }
.mm-checks ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.mm-issue button {
	display: flex;
	gap: 7px;
	width: 100%;
	padding: 6px 7px;
	border: 1px solid rgba(19, 34, 58, 0.45);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.04);
	text-align: left;
	line-height: 1.45;
	font-size: var(--mm-fs-sm);
	cursor: pointer;
}
.mm-issue button:disabled { cursor: default; }
.mm-issue button:hover:not(:disabled) { border-color: var(--gm-ink); }
.mm-issue-icon { flex: 0 0 auto; }
.mm-issue.error .mm-issue-icon { color: var(--gm-ink); }
.mm-issue.warning .mm-issue-icon { color: var(--gm-ink); }
.mm-issue.info .mm-issue-icon { color: var(--gm-ink); }

/* ── sheets (dialogs) ────────────────────────────────────────────────── */
.mm-sheet-veil {
	position: fixed;
	inset: 0;
	z-index: 60;
	display: grid;
	place-items: center;
	padding: 16px;
	background: rgba(19, 34, 58, 0.62);
	backdrop-filter: blur(3px);
}
.mm-sheet {
	position: relative;
	width: min(580px, 100%);
	max-height: calc(100vh - 32px);
	overflow-y: auto;
	padding: 18px 20px 20px;
	border: 1px solid var(--gm-ink);
	border-radius: 0;
	background-color: var(--gm-stock);
	background-image: ${GRAIN};
	background-size: 220px 220px;
	box-shadow: 0 30px 80px rgba(19, 34, 58, 0.14);
}
.mm-sheet.wide, .mm-publish { width: min(940px, 100%); }
.mm-sheet-head { margin-bottom: 14px; padding-right: 30px; }
.mm-sheet-head h2 { margin: 0 0 6px; font-size: var(--mm-fs-xl); letter-spacing: 0.04em; color: var(--gm-ink); }
.mm-sheet-head p { margin: 0; line-height: 1.5; }
.mm-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.mm-form .mm-wide { grid-column: 1 / -1; }
.mm-check { flex-direction: row !important; align-items: center; gap: 10px !important; font-size: var(--mm-fs-md) !important; color: var(--gm-ink) !important; }
.mm-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; margin-bottom: 14px; }
.mm-card b { font-size: var(--mm-fs-md); }
.mm-card {
	display: flex;
	flex-direction: column;
	gap: 5px;
	padding: 8px;
	border: 1px solid rgba(19, 34, 58, 0.60);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.05);
	text-align: left;
	cursor: pointer;
	font-size: var(--mm-fs-sm);
	line-height: 1.45;
}
.mm-card:hover { border-color: var(--gm-ink); }
.mm-card.on { border-color: var(--gm-ink); background: rgba(255, 194, 26, 0.24); }
.mm-card-preview { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 0; image-rendering: pixelated; background: var(--gm-ink); }
.mm-list { list-style: none; margin: 0 0 14px; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.mm-list li { display: flex; align-items: center; gap: 12px; padding: 4px 8px; border: 1px solid rgba(19, 34, 58, 0.45); border-radius: 0; }
.mm-list li.on { border-color: var(--gm-ink); }
.mm-list-main { flex: 1; display: flex; flex-direction: column; gap: 2px; padding: 4px 0; border: 0; background: none; text-align: left; cursor: pointer; }
.mm-keys td { padding: 3px 12px 3px 0; }

/* ── publish ─────────────────────────────────────────────────────────── */
.mm-step { padding: 12px 14px; margin-bottom: 10px; border: 1px solid rgba(19, 34, 58, 0.50); border-radius: 0; }
.mm-step.ok { border-color: var(--gm-ink); }
.mm-step-n {
	display: inline-grid;
	place-items: center;
	width: 24px;
	height: 24px;
	border-radius: 50%;
	background: rgba(255, 194, 26, 0.60);
	color: var(--gm-ink);
	letter-spacing: 0;
}
.mm-step.ok .mm-step-n { background: var(--gm-coral); color: var(--gm-ink); }
.mm-checklist { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.mm-checklist li::before { display: inline-block; width: 20px; }
.mm-checklist li.ok::before { content: "✓"; color: var(--gm-ink); }
.mm-checklist li.bad::before { content: "○"; color: var(--gm-ink); }
.mm-media { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.mm-media-item { margin: 0; width: 200px; border: 2px solid rgba(19, 34, 58, 0.50); border-radius: 0; overflow: hidden; background: var(--gm-ink); }
.mm-media-item.picked { border-color: var(--gm-ink); }
.mm-media-item img, .mm-media-item video { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; image-rendering: pixelated; }
.mm-media-item.fixed img { object-fit: contain; background: var(--gm-ink); }
.mm-media-item figcaption { display: flex; justify-content: space-between; gap: 8px; padding: 7px 8px; font-size: var(--mm-fs-sm); background: rgba(19, 34, 58, 0.62); }
.mm-media-item figcaption button:first-child { border: 0; background: none; cursor: pointer; padding: 0; color: var(--gm-ink); }
.mm-send { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.mm-token { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.mm-token input { flex: 1 1 260px; }
.mm-token p { flex-basis: 100%; margin: 0; }
.mm-device { text-align: center; }
.mm-code { display: inline-block; margin: 6px 0; padding: 8px 18px; border: 1px dashed var(--gm-ink); border-radius: 0; font-size: 26px; letter-spacing: 0.2em; color: var(--gm-ink); user-select: all; }
.mm-success { color: var(--gm-ink); line-height: 1.5; }
.mm-success a { color: var(--gm-ink); }
.mm-success pre, .mm-preview pre {
	padding: 10px;
	border-radius: 0;
	background: rgba(19, 34, 58, 0.14);
	color: var(--gm-ink);
	white-space: pre-wrap;
	word-break: break-word;
	font-size: var(--mm-fs-sm);
}
.mm-error { color: var(--gm-ink); line-height: 1.5; }
.mm-working { color: var(--gm-ink); }
.mm-preview summary { cursor: pointer; color: var(--gm-ink-soft); }

/* ── play-test ───────────────────────────────────────────────────────── */
.mm-playtest { position: fixed; inset: 0; display: flex; flex-direction: column; background: var(--gm-ink); }
.mm-playtest-bar {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 7px 12px;
	background: var(--gm-stock-deep);
	border-bottom: 1px solid rgba(19, 34, 58, 0.50);
	flex-wrap: wrap;
}
.mm-playtest-title { font-size: var(--mm-fs-sm); color: var(--gm-ink); }
.mm-invite {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 9px 14px;
	background: rgba(255, 194, 26, 0.30);
	border-bottom: 1px solid var(--gm-ink);
	font-size: var(--mm-fs-sm);
	flex-wrap: wrap;
}
.mm-invite input {
	flex: 1 1 320px;
	padding: 7px 10px;
	border: 1px solid var(--gm-ink);
	border-radius: 0;
	background: rgba(19, 34, 58, 0.14);
	color: var(--gm-ink);
	font: inherit;
	font-size: var(--mm-fs-md);
}
.mm-playtest-frame { flex: 1 1 auto; width: 100%; border: 0; background: var(--gm-ink); }
.mm-rec.on { border-color: var(--gm-coral); color: var(--gm-ink) !important; animation: mm-pulse 1.2s ease-in-out infinite; }
@keyframes mm-pulse { 50% { background: var(--gm-coral); } }
.mm-toast {
	position: fixed;
	bottom: 24px;
	left: 50%;
	transform: translateX(-50%);
	padding: 9px 16px;
	border-radius: 0;
	background: rgba(19, 34, 58, 0.62);
	border: 1px solid var(--gm-ink);
	color: var(--gm-ink);
	pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
	.mm-rec.on { animation: none; }
}

/* ── narrow screens ──────────────────────────────────────────────────── */
@media (max-width: 1600px) {
	.mm-wide-only { display: none; }
}
@media (max-width: 1500px) {
	.mm-swatch span { display: none; }
	.mm-swatch canvas { width: 46px; height: 31px; }
	.mm-name { width: 180px; }
	.mm-bar { gap: 8px; }
}
@media (max-width: 900px) {
	.mm-body { flex-direction: column; }
	.mm-rail { flex: 0 0 auto; flex-direction: row; border-right: 0; border-bottom: 1px solid rgba(19, 34, 58, 0.45); overflow-x: auto; }
	.mm-tool { flex: 0 0 76px; }
	.mm-rail-sep { width: 1px; height: auto; margin: 4px; }
	.mm-stage { min-height: 55vh; }
	.mm-drawer { flex: 0 0 auto; max-height: 46vh; border-right: 0; border-bottom: 1px solid rgba(19, 34, 58, 0.45); }
	.mm-drawer-scroll { min-height: 120px; }
	.mm-cats { flex-wrap: nowrap; overflow-x: auto; }
	.mm-cat { flex: 0 0 auto; }
	.mm-drawer-foot { flex-direction: row; flex-wrap: wrap; align-items: center; }
	.mm-drawer-foot > p:last-child { display: none; }
	.mm-side { flex: 0 0 auto; max-height: 40vh; border-left: 0; border-top: 1px solid rgba(19, 34, 58, 0.45); }
	.mm-name { width: 140px; }
	.mm-swatch span { display: none; }
}

/* ── the riso pass ───────────────────────────────────────────────────────
   Rules and voices the colour map alone cannot give: the bench's bars and
   panels are ruled in Midnight like the bill, heads are set in the wide caps,
   and the two loud buttons get their inks and an inverse hover. */
.mm-bar, .mm-status, .mm-playtest-bar { border-color: var(--gm-ink); border-width: 0 0 2px; border-style: solid; }
.mm-status { border-width: 2px 0 0; }
.mm-rail { border-right: 2px solid var(--gm-ink); }
.mm-side { border-left: 2px solid var(--gm-ink); }
.mm-drawer { border-right: 2px solid var(--gm-ink); }
.mm-tips { border-bottom: 2px solid var(--gm-ink); background: var(--gm-sun); }
.mm-tips b { background: var(--gm-ink); color: var(--gm-sun); }
.mm-root .mm-logo {
	color: var(--gm-ink);
	font-weight: 900;
	font-stretch: 125%;
	letter-spacing: -0.01em;
	text-shadow: 0.05em 0.045em 0 var(--gm-coral);
}
.mm-panel h3, .mm-step h3, .mm-subhead {
	padding-bottom: 4px;
	border-bottom: 2px solid var(--gm-ink);
	font-weight: 800;
	font-stretch: 75%;
}
.mm-sheet-head h2 {
	font-size: 30px;
	font-weight: 900;
	font-stretch: 125%;
	letter-spacing: -0.01em;
	text-transform: uppercase;
	text-shadow: 0.05em 0.045em 0 var(--gm-coral);
}
.mm-sheet { border: 0; box-shadow: 0 24px 60px rgba(19, 34, 58, 0.5); }
.mm-sheet-veil { backdrop-filter: none; }
.mm-root .mm-btn {
	padding: 7px 12px;
	border: 2px solid var(--gm-ink);
	font-weight: 800;
	font-stretch: 80%;
	letter-spacing: 0.05em;
	text-transform: uppercase;
	font-size: var(--mm-fs-sm);
}
.mm-root .mm-btn:disabled {
	background: none;
	border-style: dashed;
	color: var(--gm-ink-soft) !important;
	opacity: 1;
}
.mm-btn:hover:not(:disabled) { background: var(--gm-ink); border-color: var(--gm-ink); color: var(--gm-stock); }
.mm-btn-primary { background: var(--gm-sun); border-color: var(--gm-ink); }
.mm-btn-primary:hover:not(:disabled) { background: var(--gm-ink); border-color: var(--gm-ink); color: var(--gm-sun) !important; }
.mm-play { background: var(--gm-coral); border-color: var(--gm-ink); }
.mm-play:hover:not(:disabled) { background: var(--gm-ink); border-color: var(--gm-ink); color: var(--gm-coral) !important; }
.mm-danger:hover:not(:disabled) { background: var(--gm-coral); border-color: var(--gm-ink); color: var(--gm-ink); }
.mm-icon { border: 2px solid var(--gm-ink); color: var(--gm-ink); }
.mm-icon:hover:not(:disabled) { background: var(--gm-ink); color: var(--gm-stock); }
.mm-root kbd { border: 1.5px solid var(--gm-ink); border-bottom-width: 1.5px; color: var(--gm-ink); font-weight: 700; }
.mm-name { background: var(--gm-paper); border-bottom: 2px solid var(--gm-ink); font-weight: 800; }
.mm-name:focus { background: var(--gm-paper); border-color: var(--gm-ink); }
.mm-fields input, .mm-form input, .mm-form select, .mm-token input, .mm-drawer-search, .mm-invite input {
	background: var(--gm-paper);
	border: 0;
	border-bottom: 2px solid var(--gm-ink);
	color: var(--gm-ink);
}
.mm-root .mm-tool { color: var(--gm-ink); font-weight: 700; }
.mm-tool.on { background: var(--gm-sun); border: 2px solid var(--gm-ink); }
.mm-tool-label { font-stretch: 85%; }
.mm-swatch.on { border-color: var(--gm-ink); background: var(--gm-sun); }
.mm-cat.on, .mm-prop.on, .mm-card.on { background: var(--gm-sun); border-color: var(--gm-ink); color: var(--gm-ink); }
.mm-seg { border: 2px solid var(--gm-ink); }
.mm-root .mm-seg button { border-right: 2px solid var(--gm-ink); color: var(--gm-ink); font-weight: 700; }
.mm-seg button.on { background: var(--gm-ink); color: var(--gm-sun); }
.mm-badge { font-weight: 800; font-stretch: 80%; text-transform: uppercase; letter-spacing: 0.06em; }
.mm-badge.ok { background: var(--gm-sun); color: var(--gm-ink); }
.mm-badge.warn, .mm-badge.bad { background: var(--gm-coral); color: var(--gm-ink); }
.mm-issue.error .mm-issue-icon, .mm-issue.warning .mm-issue-icon { color: var(--gm-coral); text-shadow: 0 0 0 var(--gm-ink); }
.mm-step-n { background: var(--gm-ink); color: var(--gm-sun); }
.mm-step.ok .mm-step-n { background: var(--gm-sun); color: var(--gm-ink); }
.mm-error { color: var(--gm-ink); background: var(--gm-coral); padding: 4px 8px; }
.mm-toast { background: var(--gm-ink); color: var(--gm-sun); border: 0; }
.mm-link { font-weight: 700; }
.mm-playtest { background: var(--gm-ink); }
.mm-playtest-bar { background: var(--gm-stock); }
.mm-invite { background: var(--gm-sun); border-bottom: 2px solid var(--gm-ink); }
.mm-rec.on { border-color: var(--gm-ink); color: var(--gm-ink) !important; }
.mm-root ::selection { background: var(--gm-sun); color: var(--gm-ink); }
@media (max-width: 1500px) {
	/* The wide caps cost the bar a row at laptop widths; narrow them first. */
	.mm-root .mm-logo { font-stretch: 85%; letter-spacing: 0.02em; }
	.mm-root .mm-btn { padding: 7px 9px; letter-spacing: 0.03em; }
	.mm-root .mm-icon { width: 30px; height: 30px; }
	.mm-width span { min-width: 60px; }
}
`;
