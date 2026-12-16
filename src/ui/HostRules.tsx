/**
 * The rules block shared by the host form and the waiting room.
 *
 * One set of controls, defaults and summary copy for both: a host who sets up
 * a match in the menu and then adjusts it in the lobby sees the same fields and
 * the same wording, and a new rule cannot land in one place and be forgotten in
 * the other.
 */

import { type ReactNode, useState } from "react";
import { LIBRARY } from "../game/maps/library";
import { MAX_PLAYERS } from "../game/online/types";
import type { MatchMode } from "../game/simulation/Teams";
import { mapScreens } from "../game/simulation/Tilemap";
import { CP_SCREENS } from "../tweakables/control";
import { ULT_MAX_CAP } from "../tweakables/ultimate";

/** Frags that win a deathmatch, and the form's default. */
const SCORE_LIMIT_FFA = 21;
/** Wipe-out rounds that win a team match. */
const SCORE_LIMIT_TDM = 15;
/** Full-line captures that win a control match. */
const SCORE_LIMIT_CP = 3;
const TIME_LIMIT_SEC = 300;
const FREEZE_TIME_SEC = 4;

/** Every rule a room has, as the form edits it. */
export interface HostRules {
	mode: MatchMode;
	/** Arena width in 800px screens. A team room floors this at 3. */
	screens: number;
	/** A library map's id (`maps/<id>/`), or null for the classic arena. */
	map: string | null;
	/** Opponents to seat / bots in the room. */
	bots: number;
	scoreLimit: number;
	timeLimitSec: number;
	/** A team round's countdown, seconds. Only sent in a team match. */
	freezeTime: number;
	/** Ultimate charge every fighter starts with, 0..100. 0 = off. */
	ultCharge: number;
	/** `?autoBalance=true` — keep humans and bots split evenly between sides. */
	autoBalance: boolean;
}

export const DEFAULT_HOST_RULES: HostRules = {
	mode: "ffa",
	screens: 1,
	map: null,
	bots: 0,
	scoreLimit: SCORE_LIMIT_FFA,
	timeLimitSec: TIME_LIMIT_SEC,
	freezeTime: FREEZE_TIME_SEC,
	ultCharge: 0,
	autoBalance: false,
};

export function NumberStepper({
	value,
	min,
	max,
	step = 1,
	onChange,
	id,
	"aria-label": ariaLabel,
}: {
	value: number;
	min: number;
	max: number;
	step?: number;
	onChange: (val: number) => void;
	id?: string;
	"aria-label"?: string;
}) {
	return (
		<div className="gd-stepper">
			<button
				type="button"
				className="gd-stepper-btn"
				disabled={value <= min}
				aria-label={`Decrease ${ariaLabel ?? "value"}`}
				onClick={() => onChange(Math.max(min, value - step))}
			>
				−
			</button>
			<input
				id={id}
				type="number"
				min={min}
				max={max}
				step={step}
				value={value}
				aria-label={ariaLabel}
				onChange={(e) => {
					const n = Number.parseInt(e.target.value, 10);
					onChange(Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
				}}
			/>
			<button
				type="button"
				className="gd-stepper-btn"
				disabled={value >= max}
				aria-label={`Increase ${ariaLabel ?? "value"}`}
				onClick={() => onChange(Math.min(max, value + step))}
			>
				+
			</button>
		</div>
	);
}

function Chevron({ open }: { open: boolean }) {
	return (
		<svg
			className={`gm-chevron${open ? " gm-chevron-open" : ""}`}
			viewBox="0 0 24 24"
			aria-hidden="true"
		>
			<path d="M9 5l7 7-7 7" />
		</svg>
	);
}

/** 300 → "5 minutes". */
function formatMinutes(sec: number): string {
	const m = Math.round(sec / 60);
	return `${m} ${m === 1 ? "minute" : "minutes"}`;
}

/**
 * The rules block: mode, arena, bots, limits and the advanced practice tuning.
 * Shared by the host form and the waiting room; `advancedExtra` lets the host
 * form slip its fill-target field in beside the other probe settings.
 */
export function HostRulesFields({
	rules,
	onChange,
	botsLabel = "Bots to fight",
	botsMax = MAX_PLAYERS - 1,
	advancedExtra,
}: {
	rules: HostRules;
	onChange: (patch: Partial<HostRules>) => void;
	botsLabel?: string;
	botsMax?: number;
	advancedExtra?: ReactNode;
}) {
	const [showAdvanced, setShowAdvanced] = useState(false);
	const [arenaNotice, setArenaNotice] = useState<{
		text: string;
		switchToMap: string | null;
	} | null>(null);

	const set = onChange;

	// A team room has a three-screen floor — wipe-out rounds need ground to give
	// and take. The constraint is enforced here so the form never commits a room
	// that would silently come back wider than it was asked for. A control room
	// is not a width at all: five screens, one point per screen, is the map.
	const isControl = rules.mode === "5cp";
	const minScreens = rules.mode === "tdm" ? 3 : 1;
	// A library map is its own width; one too narrow for teams cannot be
	// widened, so picking team deathmatch drops it back to the classic arena.
	const libraryMap = isControl
		? null
		: (LIBRARY.find(
				(m) =>
					m.id === rules.map &&
					(rules.mode !== "tdm" || mapScreens(m.spec) >= minScreens),
			) ?? null);
	const screens = isControl
		? CP_SCREENS
		: libraryMap
			? mapScreens(libraryMap.spec)
			: Math.max(minScreens, Math.min(rules.screens, 8));

	const botsCap = Math.max(0, Math.min(botsMax, MAX_PLAYERS - 1));
	const bots = Math.max(0, Math.min(rules.bots, botsCap));

	return (
		<>
			<div className="gd-field">
				<span className="gd-field-label">Mode</span>
				<div className="gd-choice">
					<button
						type="button"
						aria-pressed={rules.mode === "ffa"}
						className={`gd-chip${rules.mode === "ffa" ? " gd-chip-on" : ""}`}
						onClick={() => {
							setArenaNotice(null);
							set({
								mode: "ffa",
								scoreLimit: SCORE_LIMIT_FFA,
								...(rules.mode === "5cp" ? { screens: 1 } : {}),
							});
						}}
					>
						Deathmatch
					</button>
					<button
						type="button"
						aria-pressed={rules.mode === "tdm"}
						className={`gd-chip${rules.mode === "tdm" ? " gd-chip-on" : ""}`}
						onClick={() => {
							const mapTooNarrow =
								rules.map !== null &&
								LIBRARY.some(
									(m) => m.id === rules.map && mapScreens(m.spec) < 3,
								);
							set({
								mode: "tdm",
								scoreLimit: SCORE_LIMIT_TDM,
								screens: Math.max(
									3,
									rules.mode === "5cp" ? 1 : rules.screens,
								),
								map: mapTooNarrow ? null : rules.map,
							});
							if (mapTooNarrow) {
								setArenaNotice({
									text: "Team deathmatch requires at least 3 screens — switched back to Classic.",
									switchToMap: null,
								});
							} else {
								setArenaNotice(null);
							}
						}}
					>
						Team deathmatch
					</button>
					<button
						type="button"
						aria-pressed={isControl}
						className={`gd-chip${isControl ? " gd-chip-on" : ""}`}
						onClick={() => {
							setArenaNotice(null);
							set({ mode: "5cp", scoreLimit: SCORE_LIMIT_CP, map: null });
						}}
					>
						5 Control Points
					</button>
				</div>
			</div>
			<p className="gd-field-note">
				{isControl
					? `Five points in a line between two bases. Stand on a pad to take it; a round is won at the enemy's last point. First side to ${rules.scoreLimit} captures.`
					: rules.mode === "tdm"
						? "Two sides, no friendly fire, wipe-out rounds. A team room always plays on at least three screens."
						: "Everyone for themselves. First to 21 frags or the best score in five minutes."}
			</p>

			{isControl || LIBRARY.length === 0 ? null : (
				<div className="gd-field">
					<span className="gd-field-label">Arena</span>
					<div className="gd-choice">
						<button
							type="button"
							aria-pressed={libraryMap === null}
							className={`gd-chip${libraryMap ? "" : " gd-chip-on"}`}
							onClick={() => {
								setArenaNotice(null);
								set({ map: null });
							}}
						>
							Classic
						</button>
						{LIBRARY.map((m) => {
							const mapS = mapScreens(m.spec);
							const tooNarrow = rules.mode === "tdm" && mapS < minScreens;
							return (
								<button
									key={m.id}
									type="button"
									aria-pressed={libraryMap?.id === m.id}
									aria-disabled={tooNarrow}
									title={
										tooNarrow
											? `${m.spec.meta?.name ?? m.id} is ${mapS} ${mapS === 1 ? "screen" : "screens"} wide — Team deathmatch requires at least 3 screens`
											: (m.spec.meta?.description ?? "")
									}
									className={`gd-chip${libraryMap?.id === m.id ? " gd-chip-on" : ""}${tooNarrow ? " gd-chip-disabled" : ""}`}
									onClick={() => {
										if (tooNarrow) {
											setArenaNotice({
												text: `${m.spec.meta?.name ?? m.id} is ${mapS} ${mapS === 1 ? "screen" : "screens"} wide — Team deathmatch requires at least 3 screens.`,
												switchToMap: m.id,
											});
											return;
										}
										setArenaNotice(null);
										set({ map: m.id });
									}}
								>
									{m.spec.meta?.name ?? m.id}
									{tooNarrow ? ` (${mapS}s)` : ""}
								</button>
							);
						})}
					</div>
				</div>
			)}
			{arenaNotice ? (
				<p className="gd-field-note gd-field-warn">
					{arenaNotice.text}
					{arenaNotice.switchToMap ? (
						<button
							type="button"
							className="gd-link-btn"
							onClick={() => {
								const mapId = arenaNotice.switchToMap;
								setArenaNotice(null);
								set({ mode: "ffa", scoreLimit: SCORE_LIMIT_FFA, map: mapId });
							}}
						>
							Switch to Deathmatch to play it
						</button>
					) : null}
				</p>
			) : rules.mode === "tdm" &&
				LIBRARY.some((m) => mapScreens(m.spec) < minScreens) ? (
				<p className="gd-field-note">
					Team deathmatch requires at least 3 screens — 1- and 2-screen maps are
					disabled.
				</p>
			) : null}

			{isControl ? (
				<p className="gd-field-note">
					The control arena is five screens — one point per screen — so the
					width is the map, not a setting.
				</p>
			) : libraryMap ? (
				<p className="gd-field-note">
					{libraryMap.spec.meta?.description ?? ""} {screens}{" "}
					{screens === 1 ? "screen" : "screens"} wide
					{libraryMap.spec.meta?.author
						? ` · by ${libraryMap.spec.meta.author}`
						: ""}
					.
				</p>
			) : (
				<div className="gd-field">
					<label className="gd-field-label" htmlFor="gd-screens">
						Arena width {rules.mode === "tdm" ? "(min 3 for teams)" : ""}
					</label>
					<NumberStepper
						id="gd-screens"
						min={minScreens}
						max={8}
						value={screens}
						aria-label="Arena width"
						onChange={(val) => set({ screens: val })}
					/>
				</div>
			)}
			<div className="gd-field">
				<label className="gd-field-label" htmlFor="gd-bots">
					{botsLabel}
				</label>
				<NumberStepper
					id="gd-bots"
					min={0}
					max={botsCap}
					value={bots}
					aria-label={botsLabel}
					onChange={(val) => set({ bots: val })}
				/>
			</div>
			{rules.mode !== "ffa" ? (
				<div className="gd-field">
					<label className="gd-field-label" htmlFor="gd-autobalance">
						<input
							id="gd-autobalance"
							type="checkbox"
							checked={rules.autoBalance}
							onChange={(e) => set({ autoBalance: e.target.checked })}
						/>{" "}
						Auto-balance teams
					</label>
					<p className="gd-field-note">
						Keep humans and bots split evenly between sides. Admins can toggle
						this mid-match.
					</p>
				</div>
			) : null}
			<div className="gd-field">
				<label className="gd-field-label" htmlFor="gd-score-limit">
					{isControl
						? "Captures to win"
						: rules.mode === "tdm"
							? "Rounds to win"
							: "Frags to win"}
				</label>
				<NumberStepper
					id="gd-score-limit"
					min={1}
					max={999}
					value={rules.scoreLimit}
					aria-label="Score limit"
					onChange={(val) => set({ scoreLimit: val })}
				/>
			</div>
			<div className="gd-field">
				<label className="gd-field-label" htmlFor="gd-time-limit">
					Match length (minutes)
				</label>
				<NumberStepper
					id="gd-time-limit"
					min={1}
					max={60}
					value={Math.round(rules.timeLimitSec / 60)}
					aria-label="Match length in minutes"
					onChange={(val) => set({ timeLimitSec: val * 60 })}
				/>
			</div>

			<div className="gd-advanced">
				<button
					className="gd-advanced-toggle"
					type="button"
					aria-expanded={showAdvanced}
					onClick={() => setShowAdvanced(!showAdvanced)}
				>
					<Chevron open={showAdvanced} />
					Advanced — for practice and probes
				</button>
				{showAdvanced ? (
					<>
						{advancedExtra}
						{rules.mode !== "ffa" ? (
							<div className="gd-field">
								<label className="gd-field-label" htmlFor="gd-freeze-time">
									Freezetime (seconds)
								</label>
								<NumberStepper
									id="gd-freeze-time"
									min={0}
									max={60}
									value={rules.freezeTime}
									aria-label="Freezetime in seconds"
									onChange={(val) => set({ freezeTime: val })}
								/>
							</div>
						) : null}
						<div className="gd-field">
							<label className="gd-field-label" htmlFor="gd-ult-charge">
								Ultimate charge floor (0–{ULT_MAX_CAP})
							</label>
							<NumberStepper
								id="gd-ult-charge"
								min={0}
								max={ULT_MAX_CAP}
								step={5}
								value={rules.ultCharge}
								aria-label="Ultimate charge floor"
								onChange={(val) => set({ ultCharge: val })}
							/>
						</div>
					</>
				) : null}
			</div>
		</>
	);
}

/**
 * The one-line summary under the rules — the ticket a host reads before
 * committing. The same copy describes a waiting room's live rules to everyone.
 */
export function rulesSummary({
	rules,
	mapName = null,
	isPrivate = false,
	passworded = false,
	waitingRoom = false,
	bots,
	screens: screensOverride,
}: {
	rules: HostRules;
	mapName?: string | null;
	isPrivate?: boolean;
	passworded?: boolean;
	waitingRoom?: boolean;
	bots?: number;
	/** The room's authoritative width, when it is known from the server. */
	screens?: number | undefined;
}): string {
	const isControl = rules.mode === "5cp";
	const minScreens = rules.mode === "tdm" ? 3 : 1;
	const screens = isControl
		? CP_SCREENS
		: screensOverride !== undefined
			? screensOverride
			: rules.map && mapName
				? mapScreensOf(rules.map, minScreens)
				: Math.max(minScreens, Math.min(rules.screens, 8));
	const botCount = bots ?? rules.bots;
	const balanceTag =
		rules.mode !== "ffa" && rules.autoBalance ? " · auto-balance" : "";
	const waitingTag = waitingRoom ? " · waiting room" : "";
	const privacy = `${isPrivate ? " · private" : ""}${passworded ? " · passworded" : ""}`;
	const botsTag = botCount > 0 ? ` · ${botCount} bots` : "";
	return isControl
		? `5 control points · first side to ${rules.scoreLimit} captures · ${formatMinutes(rules.timeLimitSec)}${botsTag}${balanceTag}${privacy}${waitingTag}`
		: rules.mode === "tdm"
			? `Team deathmatch · ${mapName ? `${mapName} · ` : ""}${screens} screens · first side to ${rules.scoreLimit} rounds · ${rules.timeLimitSec}s of play per round fight, ${rules.freezeTime}s freezetime${botsTag}${balanceTag}${privacy}${waitingTag}`
			: `Deathmatch · ${mapName ? `${mapName} · ` : ""}${screens} ${screens === 1 ? "screen" : "screens"} · first to ${rules.scoreLimit} frags, or best score in ${formatMinutes(rules.timeLimitSec)}${botsTag}${privacy}${waitingTag}`;
}

function mapScreensOf(mapId: string, minScreens: number): number {
	const map = LIBRARY.find((m) => m.id === mapId);
	if (!map) return minScreens;
	return mapScreens(map.spec);
}
