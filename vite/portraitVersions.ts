import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Content hashes of the hero portraits, substituted as `__GOLPE_PORTRAITS__`.
 *
 * The portraits live in `public/assets/` under fixed names, and Caddy serves
 * `/assets/*` as immutable for a year — so a re-rendered portrait under the
 * same URL never reached a browser that had seen the old one (Ibiriki's
 * cropped back survived his fix). Each URL carries `?v=<hash>` instead, the
 * same scheme the hero sheets, tilesets and skyboxes already use.
 */
export function portraitVersions(): Record<string, string> {
	const dir = join(import.meta.dirname, "..", "public", "assets");
	const out: Record<string, string> = {};
	for (const file of readdirSync(dir)) {
		const m = /^(.+)-portrait\.png$/.exec(file);
		if (!m?.[1]) continue;
		out[m[1]] = createHash("sha256")
			.update(readFileSync(join(dir, file)))
			.digest("hex")
			.slice(0, 12);
	}
	return out;
}
