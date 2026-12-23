import type { HeroId } from "../game/simulation/Heroes";

declare const __GOLPE_PORTRAITS__: Record<string, string> | undefined;

const VERSIONS: Record<string, string> =
	typeof __GOLPE_PORTRAITS__ === "object" && __GOLPE_PORTRAITS__ !== null
		? __GOLPE_PORTRAITS__
		: {};

/**
 * A hero portrait's URL, versioned by its content hash (see
 * `vite/portraitVersions.ts`): `/assets/*` is cached as immutable, so a
 * re-rendered portrait must arrive under a new URL or nobody sees it.
 */
export function portraitUrl(hero: HeroId): string {
	const v = VERSIONS[hero];
	return v
		? `assets/${hero}-portrait.png?v=${v}`
		: `assets/${hero}-portrait.png`;
}
