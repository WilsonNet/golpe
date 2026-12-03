/**
 * The golpe wordmark: the word, cut in two by one stroke of a blade.
 *
 * *Golpe* is a blow — so the mark is the word at the instant after the hit:
 * set in Archivo at its widest and heaviest, sliced along one diagonal, the
 * upper half knocked a few hundredths of an em along the cut. Under it a coral
 * plate prints slightly out of register, the way a riso bill does, and a
 * sliver of sunflower leaves the cut where the blade came out.
 *
 * It is live type, not a raster, so it stays crisp at every size and the menu
 * ships no logo image. The visible layers are decoration; the heading reads
 * "golpe" once, from the label. Styles live in `menuStyles.ts` (`.gm-word`).
 */
export function Wordmark({ className = "" }: { className?: string }) {
	return (
		<span className={`gm-word ${className}`} role="img" aria-label="golpe">
			<span className="gm-word-ink gm-word-under" aria-hidden="true">
				golpe
			</span>
			<span className="gm-word-ink gm-word-low" aria-hidden="true">
				golpe
			</span>
			<span className="gm-word-ink gm-word-high" aria-hidden="true">
				golpe
			</span>
			<svg
				className="gm-word-blade"
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				aria-hidden="true"
			>
				{/* The blade's exit: a sliver of Sunflower leaving the cut on the
				    right, thickest where it clears the "e", tapering to a point. */}
				<path d="M84 41.6 L111 33.2 L84 44.4 Z" />
			</svg>
		</span>
	);
}
