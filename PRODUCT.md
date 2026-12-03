# Product

<!-- impeccable:product-schema 1 -->

> Written 2026-12-02 without an interview: the owner delegated every decision
> ("decide yourself everything"). Facts below come from the repository
> (CLAUDE.md, specs/, the shipped game); lines marked *(inferred)* are the
> agent's reading, not the owner's words.

## Platform

web

## Users

- Players who open a shared link or the bare URL and want to be in a fight
  within seconds — on a desktop with mouse and keyboard, on a gamepad, or on
  a phone with the two-thumb deck.
- Friends inviting friends: the room URL is the invitation, so the person
  arriving often did not choose the game, they were sent it. *(inferred)*
- Map makers who build arenas in `?mapmaker=true` and send them as PRs.
- Agents and probes, which boot straight from launch keys in the URL and
  must never see a click.

## Product Purpose

golpe is an online-first 2D hero shooter: GunZ: The Duel's K-Style sword
and gun movement rebuilt in two dimensions on a deterministic simulation
shared by client and server. Success out of game is a stranger reaching a
fight fast, a returning player finding their hero, settings and friends
without friction, and the game looking like something worth sharing.

## Positioning

Free, in the browser, no install: one link puts you in a real-time
authoritative match. Every fighter is a hero — a melee weapon, a ranged
weapon, a unique ultimate and an item — and the swordplay (chains, blocks,
guard breaks, the butterfly) is the identity.

## Operating Context

- The root URL is a menu; the menu is a URL generator, never a matchmaker.
  Every choice becomes a query string the same parser reads at boot.
- Out-of-game surfaces: the root menu (home, host, join + server browser,
  how to play, options/controls, graphics, sound, move list), the first-time
  tutorial card, the name prompt, the room-password prompt, the
  connection-lost prompt, and the Esc menu.
- In-match HUD and the Tab scoreboard are considered good by the owner and
  are out of scope for out-of-game redesigns.

## Capabilities and Constraints

- Modes: deathmatch (up to 16), team deathmatch, 5 control points,
  training room, guided tutorial, map maker, LAN host pack.
- Heroes: Lia (sword + rifle), Anands (dagger storm), Jeffs (executioner,
  shotgun + smoke), Ibiriki (viking, axes, bloodlust).
- React 19 overlay compiled by the React Compiler; CSS lives in TS string
  modules (`menuStyles.ts`, `hudStyles.ts`).
- Probes (`scripts/menu-probe.ts`) drive the menu by its DOM; agent paths
  must keep working.
- Every menu must work with mouse, keyboard, gamepad-adjacent focus and
  touch (`pointer: coarse`).

## Brand Commitments

- Name: **golpe** (lowercase wordmark).
- The game world is a hand-painted solarpunk pixel-art Waterfront
  (aqueduct, waterfalls, glass dome, giant tree, ringed planet, sun),
  plus Castle, Meadow and Snow themes.
- Hero art: chibi pixel fighters with rendered portraits
  (`public/assets/<hero>-portrait.png`).
- In-match HUD language: Chrono Trigger battle window in Fire Emblem gold.

## Evidence on Hand

- Portraits: `public/assets/{lia,anands,jeffs,ibiriki}-portrait.png`.
- Skybox layers: `public/assets/skybox/hand/` (sky, far, mid, near, movers).
- Logo source: `scripts/make-logo.py`, `art/logo/`.
- No player counts, reviews, press or rankings exist; none may be invented.

## Product Principles

1. The primary action is one click from the bare URL.
2. The URL is the state; the menu only writes it.
3. Show the heroes — a hero shooter's front page is its cast.
4. Nothing on a pre-match screen may block the agentic path.
