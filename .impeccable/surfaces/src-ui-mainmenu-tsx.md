---
version: 1
slug: "src-ui-mainmenu-tsx"
primary_target: "src/ui/MainMenu.tsx"
related_targets: ["src/ui/menuStyles.ts"]
---

# Root menu and pre-match screens

Scope: the root menu (home, host, join + server browser, how to play, options, graphics, sound), the first-time tutorial card, and the masthead/wordmark. Mode: Experience. The in-match HUD and Tab scoreboard are out of scope. Owner delegated every decision.

Audience: a player who clicked a friend's room link or the bare URL, at a desk in the evening or on a phone. Job: be in a fight in one click, pick a hero, find settings.

## Direction contract

THESIS: The menu is a risograph fight bill pasted on the Waterfront's aqueduct: tonight's card, printed in the world's own inks. It refuses the category default — a dark page with a glowing centred card and a pixel badge — and the old menu was exactly that.

OWN-WORLD: Sea-teal stock (#43B3C1 — lighter than the first-pass #2E9DAE so Midnight body and secondary text both clear 4.5:1) is the page; three riso inks overprint on it with multiply: Sunflower (#FFC21A), Coral (#FF5B4F), Midnight (#13223A) for all type. Paper grain over everything, halftone dot screens for tone, 2–4px misregistration between ink layers, registration crosshairs at the bill's corners. One family, Archivo variable, set from 62% width (bout lines, labels) to 125% (the wordmark). Controls are inked slabs and ruled lines, square corners, no glow. Unprinted paper (#E3F3F1) appears only as reversed-out text on Midnight, typing wells and hover tints.

STORY: The visitor reads "golpe" sliced by a blade, sees the main event (Quick match) and the live open-room count, sees their fighter printed big beside it, and clicks once to fight. Host, Join, Map maker are the undercard; practice and settings sit in a small-print disclosure.

FIRST VIEWPORT: Desktop: left 56% is the bill — sliced wordmark ~170px tall, one-line pitch, then the Quick match slab in Sunflower (full bill width, 96px tall, live room count), then three ruled undercard lines, then the disclosure. Right 44% is the selected hero's portrait at 52vh (~470px at 900px tall; the 256x384 source caps useful scale), the name overprinted on its foot, coral misregistered under-print, a halftone sun behind, the hero's name in 125%-width caps, kit line, name field, roster of four tabs, tutorial button. Footer strip: server status, repo link. Mobile: wordmark, Quick match, fighter (portrait 240px), undercard, small print.

FORM: grounded candidate 3 of 7 (riso fight bill). seed:3013c5633453a053. Raises — from the ANSI nightboard: live presence is scarce and real, so the main event prints the actual open-room count from GET /rooms. From Studio Dumbar's modular blocks: ink bars restack from rows to a single column on narrow screens. From the design annual: registration furniture is functional framing, and one family carries display and caption. Signature interaction: picking a hero re-prints the plate — the coral layer lands, then the figure registers onto it. Motion grammar: one print-run entrance on load (ink layers slide into registration), ease-out expo; reduced motion skips it.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
