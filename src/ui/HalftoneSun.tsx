/**
 * The Waterfront's sun, printed as a halftone screen.
 *
 * The skybox paints its sun as a dithered disc; on the menu's fight bill the
 * same sun is a riso screen: a solid core, then dots that shrink with distance
 * until they are paper. A real halftone varies the dot *size*, not its alpha,
 * which is why this is geometry rather than a faded CSS dot pattern.
 *
 * The dots are computed once, at import: the screen never changes.
 */

const VIEW = 200;
const STEP = 7;
const CORE_R = 46;
const FADE_R = 98;

interface Dot {
	x: number;
	y: number;
	r: number;
}

function screenDots(): Dot[] {
	const dots: Dot[] = [];
	const c = VIEW / 2;
	for (let row = 0; row * STEP <= VIEW; row++) {
		// Alternate rows offset by half a step: the 45° screen of a print, not a
		// square grid of beads.
		const shift = row % 2 === 0 ? 0 : STEP / 2;
		for (let col = 0; col * STEP + shift <= VIEW; col++) {
			const x = col * STEP + shift;
			const y = row * STEP;
			const d = Math.hypot(x - c, y - c);
			if (d <= CORE_R - STEP / 2 || d >= FADE_R) continue;
			const t = Math.min(1, Math.max(0, (FADE_R - d) / (FADE_R - CORE_R)));
			const r = (STEP / 2) * 1.08 * t ** 0.9;
			if (r < 0.35) continue;
			dots.push({ x, y, r: Math.round(r * 100) / 100 });
		}
	}
	return dots;
}

const DOTS = screenDots();

export function HalftoneSun({ className = "" }: { className?: string }) {
	return (
		<svg
			className={`gm-sun ${className}`}
			viewBox={`0 0 ${VIEW} ${VIEW}`}
			aria-hidden="true"
		>
			<circle cx={VIEW / 2} cy={VIEW / 2} r={CORE_R} />
			{DOTS.map((d) => (
				<circle key={`${d.x}-${d.y}`} cx={d.x} cy={d.y} r={d.r} />
			))}
		</svg>
	);
}
