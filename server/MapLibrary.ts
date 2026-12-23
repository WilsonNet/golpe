/**
 * The repository's `maps/`, read by the server.
 *
 * The client bundles the same folder at build time (`src/game/maps/library.ts`)
 * and sends its map in the join, which is enough to *create* a room. Changing
 * the map of a room that is already running is the server's act, so the server
 * needs the geometry itself. Both go through `sanitizeTilemap`.
 *
 * A server with no folder still runs: it offers the generated arenas only.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	sanitizeTilemap,
	type TilemapSpec,
} from "../src/game/simulation/Tilemap.js";
import type { ServerMap } from "./NextMatch.js";

/** Beside the source in dev; beside the compiled output in Docker and the LAN pack. */
const CANDIDATES = ["../maps/", "../../maps/"];

function read(root: string, id: string): ServerMap | null {
	const file = `${root}${id}/map.json`;
	if (!existsSync(file)) return null;
	try {
		const spec = sanitizeTilemap(JSON.parse(readFileSync(file, "utf8")));
		if (!spec) return null;
		// The folder is the id, exactly as the client's library has it.
		return { id, spec: { ...spec, meta: { ...spec.meta, id } } as TilemapSpec };
	} catch {
		console.warn(`[MAPS] ${file} is not a readable map`);
		return null;
	}
}

let cached: readonly ServerMap[] | null = null;

/** Every library map, by name. Read once per process. */
export function mapLibrary(): readonly ServerMap[] {
	if (cached) return cached;
	const root = CANDIDATES.map((c) =>
		fileURLToPath(new URL(c, import.meta.url)),
	).find((dir) => existsSync(dir));
	const name = (m: ServerMap) => m.spec.meta?.name ?? m.id;
	cached = root
		? readdirSync(root, { withFileTypes: true })
				.filter((entry) => entry.isDirectory())
				.flatMap((entry) => read(root, entry.name) ?? [])
				.sort((a, b) => name(a).localeCompare(name(b)))
		: [];
	console.log(`[MAPS] ${cached.length} library maps`);
	return cached;
}
