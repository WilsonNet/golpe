/**
 * The training room's menu.
 *
 * **DOM, not Pixi text.** Canvas text has to be laid out by hand and cannot be
 * selected, scrolled or focused; a control panel is exactly the case the
 * canvas/DOM split exists for — see the `pixi-text-and-ui` skill.
 *
 * It is a *client* of `window.__training`, not a second way in. Everything it
 * does, an agent can do with the same call, and everything it shows comes from
 * the server's echoed config rather than from its own optimistic copy — a menu
 * that believed itself would drift from the room it is supposed to be
 * describing.
 */

import { useEffect, useRef, useState } from "react";
import { EventBus } from "../game/EventBus";
import type { TrainingState } from "../game/training/report";
import type {
	DummyBehaviour,
	TrainingConfigPatch,
} from "../game/training/types";
import { FONT_FACES, GRAIN, RISO_VARS } from "./riso";

const STORAGE_KEY = "golpe.training.panel";

/** How often the live readout is refreshed. Fast enough to watch a beat advance. */
const POLL_MS = 100;

const BEHAVIOURS: { value: DummyBehaviour; label: string; hint: string }[] = [
	{ value: "idle", label: "Idle", hint: "Stands still. Never acts." },
	{ value: "blockAll", label: "Block all", hint: "Holds block, front only." },
	{
		value: "blockAfterFirstHit",
		label: "Block after first hit",
		hint: "Idle until hit, then guards for the block duration.",
	},
	{ value: "jump", label: "Jump", hint: "Full-height jump on a period." },
	{
		value: "bounce",
		label: "Bounce",
		hint: "Keeps hopping while grounded; never safe-falls a launch.",
	},
	{ value: "walk", label: "Walk", hint: "Paces between the walk bounds." },
	{ value: "slash", label: "Slash", hint: "One slash per period." },
	{ value: "uppercut", label: "Uppercut", hint: "One uppercut per period." },
	{
		value: "massive",
		label: "Massive Strike",
		hint: "Charges 420ms and releases, per period.",
	},
	{
		value: "butterfly",
		label: "Butterfly",
		hint: "Slash cancelled into block, repeatedly.",
	},
	{
		value: "combo",
		label: "Combo",
		hint: "The three-hit ground chain, ending in a knockdown.",
	},
	{
		value: "counterAttack",
		label: "Counter-attack",
		hint: "Swings delayMs after your move goes active.",
	},
	{
		value: "mirror",
		label: "Mirror",
		hint: "Repeats your input from mirrorDelayMs ago.",
	},
	{ value: "record", label: "Recording…", hint: "Captures your input stream." },
	{ value: "playback", label: "Playback", hint: "Loops the recording." },
	{ value: "script", label: "Script", hint: "Runs an explicit beat list." },
];

/** The numeric behaviour parameters, as they appear in the panel. */
const TIMINGS = [
	{ key: "periodMs", label: "Period", hint: "Gap between repetitions" },
	{
		key: "delayMs",
		label: "Counter delay",
		hint: "After your move goes active",
	},
	{ key: "blockMs", label: "Block for", hint: "Guard duration after a hit" },
	{ key: "walkLeftX", label: "Walk left x", hint: "World pixels" },
	{ key: "walkRightX", label: "Walk right x", hint: "World pixels" },
	{ key: "mirrorDelayMs", label: "Mirror delay", hint: "How far behind you" },
] as const;

const TOGGLES = [
	{ key: "playerInvincible", label: "Player invincible" },
	{ key: "dummyInvincible", label: "Dummy invincible" },
	{ key: "disableRoundReset", label: "No round reset" },
] as const;

/**
 * The panel is a sheet of the menu's riso bill pinned to the corner of the
 * practice room: sea-teal stock with its grain, Midnight rules and type in
 * Archivo, typing wells in unprinted paper, the live recording in Coral. It is
 * a tool, so it stays small and dense — the bill's voice, not its volume.
 */
const CSS = `
${FONT_FACES}
.gt-panel {
${RISO_VARS}
	position: absolute; top: 8px; left: 8px; z-index: 20;
	width: 300px; max-height: calc(100% - 16px); overflow-y: auto;
	box-sizing: border-box;
	color: var(--gm-ink);
	background-color: var(--gm-stock);
	background-image: ${GRAIN};
	background-size: 220px 220px;
	font-family: var(--gm-wide); font-size: 13px; line-height: 1.45;
	font-variant-numeric: tabular-nums;
	border: 2px solid var(--gm-ink); border-radius: 0;
	box-shadow: 0 14px 40px rgba(19, 34, 58, 0.45);
	scrollbar-color: var(--gm-ink) var(--gm-stock-deep);
	-webkit-font-smoothing: antialiased;
}
.gt-head {
	display: flex; align-items: center; justify-content: space-between;
	width: 100%; padding: 10px 12px 8px; cursor: pointer;
	background: var(--gm-sun); color: var(--gm-ink);
	border: 0; border-bottom: 2px solid var(--gm-ink); border-radius: 0;
	font-family: var(--gm-wide); font-size: 17px; font-weight: 900;
	font-stretch: 125%; letter-spacing: -0.01em; text-transform: uppercase;
	text-align: left;
}
.gt-head:hover { background: var(--gm-ink); color: var(--gm-sun); }
.gt-head:focus-visible { outline: 3px solid var(--gm-ink); outline-offset: 2px; }
.gt-body { padding: 10px 12px 14px; display: grid; gap: 12px; }
.gt-section { display: grid; gap: 5px; }
.gt-legend {
	padding-bottom: 3px; border-bottom: 2px solid var(--gm-ink);
	color: var(--gm-ink); text-transform: uppercase;
	font-size: 11px; font-weight: 800; font-stretch: 75%; letter-spacing: 0.12em;
}
.gt-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.gt-row label { color: var(--gm-ink); font-weight: 560; }
.gt-panel select, .gt-panel input[type="number"] {
	background: var(--gm-paper); color: var(--gm-ink);
	border: 0; border-bottom: 2px solid var(--gm-ink); border-radius: 0;
	padding: 3px 6px; font: inherit; font-weight: 600; width: 96px;
}
.gt-panel select { width: 100%; cursor: pointer; }
.gt-panel select:focus-visible, .gt-panel input[type="number"]:focus-visible {
	outline: 2px solid var(--gm-ink); outline-offset: 1px;
}
.gt-panel input[type="checkbox"] {
	appearance: none; -webkit-appearance: none;
	width: 16px; height: 16px; margin: 0; cursor: pointer;
	border: 2px solid var(--gm-ink); border-radius: 0; background: none;
	display: grid; place-content: center;
}
.gt-panel input[type="checkbox"]:checked { background: var(--gm-sun); }
.gt-panel input[type="checkbox"]:checked::after {
	content: ""; width: 7px; height: 4px; margin-top: -2px;
	border-left: 2px solid var(--gm-ink); border-bottom: 2px solid var(--gm-ink);
	transform: rotate(-45deg);
}
.gt-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.gt-panel button:not(.gt-head) {
	background: none; color: var(--gm-ink);
	border: 2px solid var(--gm-ink); border-radius: 0;
	padding: 4px 10px; cursor: pointer;
	font-family: var(--gm-wide); font-size: 12px; font-weight: 800;
	font-stretch: 80%; letter-spacing: 0.08em; text-transform: uppercase;
	transition: background-color 0.15s, color 0.15s;
}
.gt-panel button:not(.gt-head):hover { background: var(--gm-ink); color: var(--gm-stock); }
.gt-panel button.gt-live,
.gt-panel button.gt-live:hover { background: var(--gm-coral); color: var(--gm-ink); }
.gt-hint { color: var(--gm-ink-soft); font-size: 12px; }
.gt-readout { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 0; }
.gt-readout dt { color: var(--gm-ink-soft); font-weight: 700; font-stretch: 80%; }
.gt-readout dd { margin: 0; font-weight: 600; }
.gt-warn { color: var(--gm-ink); background: var(--gm-coral); padding: 0 4px; }
.gt-ok { color: var(--gm-ink); }
.gt-head .gt-ok, .gt-head .gt-warn { background: none; padding: 0; }
.gt-frame { border-top: 2px solid var(--gm-ink); padding-top: 6px; }
`;

interface PanelPrefs {
	collapsed: boolean;
}

function loadPrefs(): PanelPrefs {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) return { collapsed: false, ...JSON.parse(raw) };
	} catch {
		// A corrupt preference is not worth a broken panel.
	}
	return { collapsed: false };
}

const ms = (n: number) => `${Math.round(n)}ms`;

/**
 * Phase timings for the last exchange, measured against the frame data table.
 *
 * The single most useful thing in the panel: "what did that move actually do,
 * and what did the server make of it" is otherwise only answerable by reading a
 * diagnostic JSON blob after the fact.
 */
function FrameData({ state }: { state: TrainingState }) {
	const x = state.lastExchange;
	if (!x) return <div className="gt-hint">No exchange yet.</div>;

	const rows = [
		["startup", x.measured.startupMs, x.declared.startupMs],
		["active", x.measured.activeMs, x.declared.activeMs],
		["recovery", x.measured.recoveryMs, x.declared.recoveryMs],
	] as const;

	return (
		<div className="gt-frame">
			<div className="gt-row">
				<strong>{x.move}</strong>
				<span className={x.outcome ? "gt-ok" : "gt-hint"}>
					{x.outcome ?? "whiff"}
					{x.damage > 0 ? ` · ${x.damage} dmg` : ""}
				</span>
			</div>
			<dl className="gt-readout">
				{rows.map(([label, measured, declared]) => (
					<Fragmented
						key={label}
						label={label}
						value={`${ms(measured)} / ${ms(declared)}`}
						warn={Math.abs(measured - declared) > 40}
					/>
				))}
			</dl>
		</div>
	);
}

function Fragmented({
	label,
	value,
	warn,
}: {
	label: string;
	value: string;
	warn?: boolean;
}) {
	return (
		<>
			<dt>{label}</dt>
			<dd className={warn ? "gt-warn" : undefined}>{value}</dd>
		</>
	);
}

export function TrainingPanel() {
	const [state, setState] = useState<TrainingState | null>(null);
	const [collapsed, setCollapsed] = useState(() => loadPrefs().collapsed);
	/** Numbers being typed. Committed on blur or Enter, never on every keystroke. */
	const [drafts, setDrafts] = useState<Record<string, string>>({});
	const draftsRef = useRef(drafts);
	draftsRef.current = drafts;

	// Poll rather than rely on `training-state` alone: config changes arrive as
	// events, but the dummy's live position and the last exchange come from the
	// snapshot and the local simulation, which have no event of their own.
	useEffect(() => {
		const tick = () => setState(window.__training?.state() ?? null);
		tick();
		const id = setInterval(tick, POLL_MS);
		const off = EventBus.on("training-state", tick);
		return () => {
			clearInterval(id);
			off();
		};
	}, []);

	useEffect(() => {
		localStorage.setItem(STORAGE_KEY, JSON.stringify({ collapsed }));
	}, [collapsed]);

	/**
	 * Give the canvas the keyboard back on any click into the game.
	 *
	 * A panel that keeps focus swallows WASD into whichever number field was last
	 * touched, and the mode becomes unusable — which is the one failure a
	 * practice UI cannot afford.
	 */
	useEffect(() => {
		const onPointerDown = (e: PointerEvent) => {
			const target = e.target as HTMLElement | null;
			if (target?.closest(".gt-panel")) return;
			(document.activeElement as HTMLElement | null)?.blur();
		};
		window.addEventListener("pointerdown", onPointerDown);
		return () => window.removeEventListener("pointerdown", onPointerDown);
	}, []);

	const apply = (patch: TrainingConfigPatch) => {
		void window.__training?.set(patch);
	};

	const config = state?.config;
	const behaviourHint =
		BEHAVIOURS.find((b) => b.value === config?.behaviour)?.hint ?? "";

	if (!state || !config) {
		return (
			<div className="gt-panel">
				<style>{CSS}</style>
				<div className="gt-head">TRAINING</div>
				<div className="gt-body gt-hint">Connecting to the training room…</div>
			</div>
		);
	}

	const commitTiming = (key: string) => {
		const raw = draftsRef.current[key];
		if (raw === undefined) return;
		const value = Number(raw);
		setDrafts((d) => {
			const next = { ...d };
			delete next[key];
			return next;
		});
		if (Number.isFinite(value)) apply({ timing: { [key]: value } });
	};

	const recording = config.behaviour === "record";

	return (
		<div className="gt-panel">
			<style>{CSS}</style>
			<button
				type="button"
				className="gt-head"
				onClick={() => setCollapsed((c) => !c)}
			>
				<span>TRAINING ROOM</span>
				<span className={state.connected ? "gt-ok" : "gt-warn"}>
					{state.connected ? "●" : "○"} {collapsed ? "+" : "−"}
				</span>
			</button>

			{collapsed ? null : (
				<div className="gt-body">
					<div className="gt-section">
						<div className="gt-legend">Dummy</div>
						<select
							value={config.behaviour}
							onChange={(e) =>
								apply({ behaviour: e.target.value as DummyBehaviour })
							}
						>
							{BEHAVIOURS.map((b) => (
								<option key={b.value} value={b.value}>
									{b.label}
								</option>
							))}
						</select>
						<div className="gt-hint">{behaviourHint}</div>
						<div className="gt-row">
							<label htmlFor="gt-facing">Facing</label>
							<select
								id="gt-facing"
								value={config.facing}
								onChange={(e) =>
									apply({
										facing: e.target.value as typeof config.facing,
									})
								}
							>
								<option value="foe">towards you</option>
								<option value="away">away from you</option>
								<option value="left">left</option>
								<option value="right">right</option>
							</select>
						</div>
						<div className="gt-row">
							<label htmlFor="gt-stance">Stance</label>
							<select
								id="gt-stance"
								value={config.dummyStance}
								onChange={(e) =>
									apply({
										dummyStance: e.target.value as "sword" | "gun",
									})
								}
							>
								<option value="sword">sword</option>
								<option value="gun">gun</option>
							</select>
						</div>
					</div>

					<div className="gt-section">
						<div className="gt-legend">Timing</div>
						{TIMINGS.map((t) => (
							<div className="gt-row" key={t.key}>
								<label htmlFor={`gt-${t.key}`} title={t.hint}>
									{t.label}
								</label>
								<input
									id={`gt-${t.key}`}
									type="number"
									value={drafts[t.key] ?? String(config.timing[t.key])}
									onChange={(e) =>
										setDrafts((d) => ({ ...d, [t.key]: e.target.value }))
									}
									onBlur={() => commitTiming(t.key)}
									onKeyDown={(e) => {
										if (e.key === "Enter") commitTiming(t.key);
									}}
								/>
							</div>
						))}
					</div>

					<div className="gt-section">
						<div className="gt-legend">Rules</div>
						{TOGGLES.map((t) => (
							<div className="gt-row" key={t.key}>
								<label htmlFor={`gt-${t.key}`}>{t.label}</label>
								<input
									id={`gt-${t.key}`}
									type="checkbox"
									checked={config[t.key]}
									onChange={(e) => apply({ [t.key]: e.target.checked })}
								/>
							</div>
						))}
					</div>

					<div className="gt-section">
						<div className="gt-legend">Recording</div>
						<div className="gt-buttons">
							<button
								type="button"
								className={recording ? "gt-live" : undefined}
								onClick={() => apply({ behaviour: "record" })}
							>
								{recording ? "recording…" : "record"}
							</button>
							<button
								type="button"
								onClick={() => apply({ behaviour: "idle" })}
							>
								stop
							</button>
							<button
								type="button"
								onClick={() => apply({ behaviour: "playback" })}
							>
								play
							</button>
							<button
								type="button"
								onClick={() => void window.__training?.clearRecording()}
							>
								clear
							</button>
						</div>
						<div className="gt-hint">
							{state.status.recordedFrames} frames ·{" "}
							{ms(state.status.recordedMs)}
							{state.status.playing
								? ` · playing @${state.status.playbackIndex}`
								: ""}
						</div>
					</div>

					<div className="gt-section">
						<div className="gt-legend">Positions</div>
						<div className="gt-buttons">
							<button type="button" onClick={() => window.__training?.reset()}>
								reset
							</button>
							<button
								type="button"
								onClick={() =>
									apply({
										spawn: {
											player: { ...config.spawn.dummy },
											dummy: { ...config.spawn.player },
										},
									})
								}
							>
								swap sides
							</button>
						</div>
					</div>

					<div className="gt-section">
						<div className="gt-legend">Live</div>
						<dl className="gt-readout">
							<Fragmented
								label="behaviour"
								value={
									state.status.beatCount > 0
										? `${state.status.behaviour} · beat ${state.status.beatIndex + 1}/${state.status.beatCount}`
										: state.status.behaviour
								}
							/>
							<Fragmented
								label="dummy"
								value={`${state.dummy.meleeAction}/${state.dummy.phase}${
									state.dummy.blocking ? " · blocking" : ""
								}${state.dummy.stunned ? " · stunned" : ""}`}
							/>
							<Fragmented
								label="at"
								value={`${Math.round(state.dummy.x)},${Math.round(state.dummy.y)} facing ${state.dummy.facing > 0 ? "→" : "←"}`}
							/>
							<Fragmented
								label="you"
								value={`${state.local.meleeAction}/${state.local.phase}${
									state.local.massiveReady ? " · MASSIVE READY" : ""
								}`}
							/>
							<Fragmented
								label="damage"
								value={`dealt ${state.stats.player.damageDealt} · taken ${state.stats.player.damageTaken}`}
							/>
						</dl>
					</div>

					<div className="gt-section">
						<div className="gt-legend">Last exchange</div>
						<FrameData state={state} />
					</div>
				</div>
			)}
		</div>
	);
}
