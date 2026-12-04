import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { defineConfig } from "vite";
import { portraitVersions } from "./portraitVersions";

export default defineConfig({
	base: "./",
	// The LAN gate compares this against the server's `/health`. The pack
	// builder sets `GOLPE_BUILD` to the commit it staged; a plain `pnpm build`
	// is honestly a "dev" build rather than pretending to be a release.
	define: {
		__GOLPE_BUILD__: JSON.stringify(process.env.GOLPE_BUILD ?? "dev"),
		__GOLPE_PORTRAITS__: JSON.stringify(portraitVersions()),
	},
	plugins: [
		react(),
		/**
		 * The React Compiler auto-memoises every component and hook, so
		 * hand-written useCallback/useMemo are redundant. Same preset and
		 * plugin version as the dev config; the preset only compiles client
		 * files whose source looks like a component.
		 */
		babel({ presets: [reactCompilerPreset()] }),
	],
	logLevel: "warn",
	resolve: {
		// Global module state: Pixi's extension registry and React's hook
		// dispatcher both require exactly one instance.
		dedupe: ["pixi.js", "react", "react-dom"],
	},
	build: {
		// Vite 8 (rolldown) removed the object form of `manualChunks`; the
		// replacement is `codeSplitting.groups`. Pixi keeps its own chunk so
		// the big library ships once and browsers cache it between deploys.
		rolldownOptions: {
			output: {
				codeSplitting: {
					groups: [
						{
							name: "pixi",
							test: /node_modules[\\/]pixi\.js[\\/]/,
						},
					],
				},
			},
		},
		// esbuild minifies ~5-20x faster than terser for a couple of percent more
		// bytes — the extra passes were shaving kilobytes off a bundle nobody
		// reads on the wire. Fast rebuilds are the feedback loop.
		minify: "esbuild",
	},
});
