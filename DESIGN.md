---
name: golpe
description: Out-of-game menus printed as a risograph fight bill pasted on the Waterfront.
colors:
  sea-teal-stock: "#43b3c1"
  deep-water-stock: "#2f9aa9"
  sunflower: "#ffc21a"
  coral: "#ff5b4f"
  midnight: "#13223a"
  midnight-soft: "#1d3850"
  unprinted-paper: "#e3f3f1"
typography:
  wordmark:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(76px, 10.4vw, 158px)"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "-0.045em"
    fontVariation: "'wdth' 125"
  display:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(40px, 4.6vw, 64px)"
    fontWeight: 900
    lineHeight: 0.95
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 125"
  headline:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(34px, 3.6vw, 52px)"
    fontWeight: 900
    lineHeight: 0.95
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 125"
  title:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "clamp(24px, 2.2vw, 30px)"
    fontWeight: 820
    lineHeight: 1
    letterSpacing: "0.005em"
    fontVariation: "'wdth' 70"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
    fontVariation: "'wdth' 100"
  lede:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 560
    lineHeight: 1.35
  label:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "0.08em"
    fontVariation: "'wdth' 80"
rounded:
  none: "0px"
  dot: "50%"
spacing:
  xs: "8px"
  sm: "12px"
  md: "14px"
  lg: "22px"
  xl: "30px"
  bill-x: "52px"
components:
  main-event:
    backgroundColor: "{colors.sunflower}"
    textColor: "{colors.midnight}"
    typography: "{typography.headline}"
    rounded: "{rounded.none}"
    padding: "24px 30px 22px"
  undercard-line:
    backgroundColor: "transparent"
    textColor: "{colors.midnight}"
    typography: "{typography.title}"
    rounded: "{rounded.none}"
    padding: "15px 6px 15px 4px"
  undercard-line-hover:
    backgroundColor: "{colors.sunflower}"
  button:
    backgroundColor: "transparent"
    textColor: "{colors.midnight}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "12px 22px"
  button-hover:
    backgroundColor: "{colors.midnight}"
    textColor: "{colors.sea-teal-stock}"
  button-primary:
    backgroundColor: "{colors.sunflower}"
    textColor: "{colors.midnight}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "12px 22px"
  button-primary-hover:
    backgroundColor: "{colors.midnight}"
    textColor: "{colors.sunflower}"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.midnight}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "8px 13px"
  chip-hover:
    backgroundColor: "{colors.unprinted-paper}"
  chip-on:
    backgroundColor: "{colors.midnight}"
    textColor: "{colors.sunflower}"
  input:
    backgroundColor: "{colors.unprinted-paper}"
    textColor: "{colors.midnight}"
    rounded: "{rounded.none}"
    padding: "11px 14px"
  hero-chip:
    backgroundColor: "{colors.deep-water-stock}"
    rounded: "{rounded.none}"
    height: "68px"
  hero-chip-on:
    backgroundColor: "{colors.sunflower}"
  summary-ticket:
    backgroundColor: "{colors.midnight}"
    textColor: "{colors.sunflower}"
    rounded: "{rounded.none}"
    padding: "14px 18px"
  first-time-flyer:
    backgroundColor: "{colors.sunflower}"
    textColor: "{colors.midnight}"
    rounded: "{rounded.none}"
    padding: "30px 30px 24px"
    width: "min(460px, 100%)"
---

# Design System: golpe

## Overview

**Creative North Star: "The Riso Fight Bill"**

Every out-of-game surface is a risograph fight bill pasted on the Waterfront: tonight's card, printed in the world's own inks on sea-teal stock. The page is paper, not a dark void with a glowing card. Three inks (Sunflower, Coral, Midnight) overprint on that stock, with the grain, halftone screens and slightly-out-of-register plates a real riso run leaves behind. Registration crosshairs at the bill's corners are its frame; the bill itself has no box.

Hierarchy is a fight card's: one main event printed as the only Sunflower slab on the sheet, an undercard of ruled lines in condensed caps, small print behind one disclosure, and the selected fighter printed big beside the bill. One type family carries every voice by moving along its width axis, from 62% in labels to 125% in the wordmark.

**Scope.** This system governs every out-of-game surface. The root menu (home, host, join and the server browser, how to play, options, graphics, sound, the first-time tutorial card) is scoped under `.gm-page`; the Esc menu, its sub-views and the podium under `.gm-skin`, through the same stylesheet; the training panel (`TrainingPanel.tsx`) and the map maker (`mapmakerStyles.ts`, its canvas surround in Deep Water Stock) read the tokens from `src/ui/riso.ts`. The in-match HUD (`src/ui/hudStyles.ts`, `src/ui/fightHudStyles.ts`: a Chrono Trigger battle window in Fire Emblem gold), the tutorial's lesson card and the Tab scoreboard are a separate, deliberately preserved system. Do not apply these tokens to them, and do not replace them with these. The shared `gd-` primitives keep their base layout from `HUD_CSS`; the riso treatment is an override two classes deep under `:is(.gm-page, .gm-skin)`.

**Key Characteristics:**
- Sea-teal stock page, three riso inks, nothing else.
- Square corners everywhere; the only circles are dots (status, live presence, halftone).
- Rules and ink slabs instead of boxes and cards.
- Misregistration as the signature: a coral plate offset under the wordmark, the fighter's name, sheet titles and the portrait.
- Paper grain multiplied over the whole sheet.
- One print-run entrance on load; reduced motion skips it.

## Colors

Sea-teal paper printed in three riso inks; every colour on the page is one of these.

### Primary
- **Sunflower** (`sunflower`): the main event. The Quick match slab, the primary button, the selected hero chip, checked boxes, slider thumbs, the undercard's hover wipe, text selection, and type reversed out of Midnight on active chips, slots and the summary ticket.

### Secondary
- **Coral** (`coral`): the misregistered plate. The wordmark's under-print, the 0.05em/0.045em text-shadow plate under display titles, the portrait silhouette under the figure, the halftone tone in the main event's corner, the live-presence dot, focus outlines on typing wells, hover underline colour, the error slip, the caret.

### Neutral
- **Midnight** (`midnight`): all type, every rule and border, focus rings (3px, offset 3px), the hover fill of outlined buttons, the summary ticket, chip-on and slot-live fills.
- **Midnight Soft** (`midnight-soft`): secondary text only: descriptions, notes, placeholders, the room line. Never rules or fills.
- **Sea-Teal Stock** (`sea-teal-stock`): the page itself. Also the text colour reversed out of a Midnight hover fill.
- **Deep Water Stock** (`deep-water-stock`): the resting background of hero chips and the scrollbar track. A darker pull of the same stock, not a fourth ink.
- **Unprinted Paper** (`unprinted-paper`): the sheet showing through. Restricted to three uses: reversed-out text on Midnight, the wells a player types into, and hover tints (also at 40–45% alpha on browser-row hover and the focused name line).

### Named Rules
**The Stock Contrast Rule.** The stock is #43B3C1, lighter than the Waterfront's deepest water on purpose. Midnight body text on the first-pass #2E9DAE measured about 4.9:1 and Midnight Soft fell under 4.5:1; on this stock they measure about 6.4:1 and 4.8:1. Do not darken the stock toward the skybox water.

**The Unprinted Paper Rule.** Unprinted Paper is never a printed surface of its own: no panels, cards or slabs in it. It appears only as reversed-out text on Midnight, typing wells and hover tints.

**The One Slab Rule.** Each sheet carries at most one solid Sunflower slab at headline weight. On home it is Quick match. Everything else is ruled or outlined.

## Typography

**Display Font:** Archivo variable (wdth 62–125, wght 100–900), self-hosted in `public/assets/fonts/` under the OFL, with `ui-sans-serif, system-ui, sans-serif` as fallback.
**Body Font:** Archivo at 100% width.
**Label/Mono Font:** Archivo at 70–85% width for labels. `ui-monospace, "SF Mono", Menlo, monospace` only for literal room ids and example links.

**Character:** One grotesque family stretched like wood type on a fight poster: wide and black for names, condensed and tracked for the bout lines and labels.

### Hierarchy
- **Wordmark** (900, wdth 125, clamp(76px, 10.4vw, 158px); 48–68px on sub-views; min(24vw, 104px) on phones): the sliced "golpe" only.
- **Display** (900, wdth 125, clamp(40px, 4.6vw, 64px), 0.95, uppercase, coral plate shadow): sheet titles. The fighter's name uses the same voice at line-height 0.9, set vertically (see The Fighter Plate) with a ceiling of clamp(40px, 6.4vw, 96px); the first-time flyer title at 44px.
- **Headline** (900, wdth 125, clamp(34px, 3.6vw, 52px), 0.95, uppercase): the main event's label.
- **Title** (820, wdth 70, clamp(24px, 2.2vw, 30px), uppercase): undercard bout lines. The tutorial entry at 22px.
- **Lede** (560, 17px, 1.35; masthead pitch at clamp(17px, 1.5vw, 21px)): the pitch and the main event's sub-line, max 52ch.
- **Body** (400, 16px, 1.45): descriptions, hero blurb, notes, max 60–70ch; 14–15px for field notes and hints.
- **Label** (750–850, wdth 75–85, 12–15px, letter-spacing 0.04–0.12em, uppercase): buttons, chips, keycaps, hero chip names, kit line, status line, section heads.

### Named Rules
**The Width Axis Rule.** Hierarchy moves along `font-stretch`, not across families: 125% for names and titles, 100% for reading, 62–85% for labels and bout lines. Never add a second display face.

**The Live Type Rule.** The wordmark is live type in three layers, not a raster. It reads "golpe" once, from its aria-label.

## Layout

The bill is a single sheet up to 1320px wide, padded 30px 52px 22px inside a 20px page margin, at least one viewport tall, with registration crosshairs 8px in from each corner (26px; 18px and 4px in on phones).

The fighter plate's height is one variable, `--gm-plate-h`: clamp(280px, 52vh, 520px) on desktop, clamp(260px, 44vh, 380px) at 1020px and below, 250px at 640px and below. The plate and the vertical name both read it.

Home is a two-column grid, bill 1.22fr and fighter 1fr, column gap clamp(32px, 4.5vw, 72px), with areas head / main / foot on the left and the fighter spanning the right. A ruled status line closes the sheet. Sub-views keep a shrunken masthead ruled off at the top, print into a sheet up to 860px, and from 1180px pin the fighter plate as a sticky aside.

Spacing runs on 8 / 12 / 14 / 22 / 30px; 22px separates blocks, 12–15px pads ruled rows.

Responsive behaviour is restacking, never shrinking to a centred card. At 1020px and below home becomes one column and the small print goes to two columns. At 640px and below the main column dissolves so the order becomes head, Quick match, fighter, undercard, small print, footer. Undercard lines wrap description under title, and form rows, browser rows and how-to rows stack.

## Elevation & Depth

Flat. Depth is printed, not lit: plates overlap (coral under Midnight, figure over sun), halftone dots shade, and the grain multiplies over everything at 0.34 opacity. Ink drift adds two radial gradients to the stock, a 14% Midnight pull at the bottom-left and a 7% white lift at the top-right.

### Shadow Vocabulary
- **Misregister plate** (`text-shadow: 0.05em 0.045em 0 var(--gm-coral)`): display titles, the fighter's name, the flyer title. A hard offset in Coral only, read as a second ink pass.
- **Pasted flyer** (`box-shadow: 0 24px 60px rgba(19, 34, 58, 0.45)`): the first-time card only, the one sheet pasted over another, tilted -1.2deg over a 55% Midnight backdrop.

### Named Rules
**The No Glow Rule.** Nothing glows. Selected and active states are ink fills (Sunflower or Midnight), never shadows or halos.

## Shapes

Square. Every control, slab, input, chip, keycap and card has a 0px radius. The only round forms are dots: the status dot, the breathing live-presence dot and the halftone screen.

Borders are 2px Midnight, 3px for the flyer frame and the name line's underline, and 1.5px for form and small-print row rules. Keycaps carry a 4px bottom border. Disabled is dashed, not faded. Arrows and chevrons are stroked SVG with square caps and mitred joins.

## Components

### Buttons
Inked, not lit.
- **Shape:** square (0px), 2px Midnight border.
- **Default:** outlined, condensed uppercase label.
- **Primary:** Sunflower fill.
- **Hover / Focus:** the button floods Midnight in 0.18s and the label reverses to the stock (Sunflower on a primary). Focus is a 3px Midnight outline offset 3px.
- **Disabled:** dashed border, Midnight Soft label, no fade.

### The Main Event
The only Sunflower slab on the sheet: a headline label with an arrow, a lede sub-line, a coral halftone screen (8px pitch) masked into its far corner that slides further in on hover, and a coral breathing dot when the open-room count is real and above zero. It presses 2px on active.

### Undercard Lines
Bouts between rules. A subgrid of title / description / arrow, 2px rules top and bottom of the list. Hover or focus wipes a Sunflower band in from the left (clip-path, 0.35s) and nudges the arrow 5px.

### Chips
- **Style:** outlined, square, label type.
- **State:** hover tints Unprinted Paper; on is Midnight with Sunflower type; disabled is dashed at 70%.

### Inputs / Fields
- **Style:** a Unprinted Paper well, 2px Midnight border, square.
- **Focus:** 3px Coral outline.
- **The name line:** no well; a 3px Midnight underline that turns Coral on focus.
- **Error:** a Coral slip with a Midnight frame. Warning: a Sunflower slip.
- **Checkbox:** square 20px box, Sunflower fill and a drawn Midnight tick when checked.

### Navigation
The masthead wordmark is the way home on sub-views; its coral plate shifts further out of register on hover. Disclosures ("Practice, how to play…", "Advanced") are underlined condensed text with a rotating chevron, underline turning Coral on hover.

### The Fighter Plate
The signature component. The plate is `--gm-plate-h` tall and right-aligned (flex-end, 4% right padding). It stacks a halftone sun drawn as geometry, with dot size falling off from a solid core. Over it sits the portrait's silhouette in Coral, offset 13px right and 9px down, and the portrait prints over both.

The hero name runs up the plate's left margin, the way a bill runs a name up its edge. It is set in Display caps with the coral plate shadow, `writing-mode: vertical-rl` rotated 180deg, and anchored to the feet line. Its ceiling is clamp(40px, 6.4vw, 96px). A measure-and-shrink pass (`useFitName`) scales a long name down until its run fits the plate height. The name crosses the halftone sun, never the figure.

The roster is a fieldset with its border, padding and min-width reset. It holds four square tabs cropped to each fighter's face (a per-hero face point, because the portraits share no head line), each with a Midnight name band that turns Sunflower when selected. Unpicked tabs print the portrait through the four inks (`gm-riso-<hero>`, an SVG filter whose tones are half-equalised from that portrait's own histogram); the picked or hovered tab drops the filter and shows the proof in colour. The big plate stays in full colour: printed in four inks, every hero came out the same yellow figure. Picking a hero re-runs the print.

**The Overprint Rule.** Coral crossing Sunflower is multiplied, never stacked: the plate's coral silhouette, the name's coral offset and the Quick match screen all blend `multiply`, inside an isolated group so they darken only each other and never the stock, and the crossing prints the red-orange a riso drum lays down.

**The Own Picture Rule.** A sub-view's aside never repeats the home plate wholesale: Host prints the fighter's plate, Join the cast in a line, How to play a bust; the settings print nothing.

**The Margin Name Rule.** The fighter's name runs up the plate's margin and fits the plate. It may cross the sun, but it never overprints the figure. A name too long for the plate shrinks; it does not wrap or spill.

### The Summary Ticket
What the host button is about to make, in one line of Sunflower on a Midnight slip.

### Motion
One easing, `cubic-bezier(0.16, 1, 0.3, 1)`. One entrance on load and on a hero pick: coral plates slide into misregister (0.9s), the wordmark's upper half slices (0.7s, delay 0.15s), and the figure and main event roll on top-down (0.8s). Everything is already visible in its final colour; only plates travel. `prefers-reduced-motion` skips it.

## Do's and Don'ts

### Do:
- **Do** print every colour from the seven tokens; Sunflower, Coral and Midnight are the only inks.
- **Do** keep Midnight for all type and rules, and Midnight Soft for secondary text only.
- **Do** use misregistration (a Coral plate 0.03–0.05em or a few px off) as the depth device for display type and portraits.
- **Do** express hierarchy with Archivo's width axis: 125% names, 100% reading, 62–85% labels.
- **Do** separate items with 2px Midnight rules instead of boxing them.
- **Do** show selection as an ink fill: Sunflower, or Midnight with Sunflower type.
- **Do** restack columns on narrow screens and keep the main event second, after the masthead.
- **Do** size the fighter plate from `--gm-plate-h` and fit the vertical name to it.

### Don't:
- **Don't** build a dark page with a glowing centred card; that is the menu this replaced.
- **Don't** round a corner, or glow, blur or soft-shadow a control.
- **Don't** use Unprinted Paper as a panel or slab.
- **Don't** print a second Sunflower slab at headline weight on the same sheet.
- **Don't** darken the stock toward #2E9DAE; Midnight Soft falls under 4.5:1 there.
- **Don't** fade disabled controls; dash them.
- **Don't** carry these tokens into the in-match HUD or the Tab scoreboard.
