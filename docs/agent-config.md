# Agent Config Layout

Write once, run everywhere. One source of truth, symlinks for every other
tool's convention. Supported tools: **Antigravity (`agy`)**, **OpenCode**, and
**Claude Code**.

```
AGENTS.md                     # source of truth for project instructions (< 24 KB)
CLAUDE.md         -> AGENTS.md          (symlink)
.agents/skills/<name>/SKILL.md          # source of truth for all skills
.claude/skills    -> ../.agents/skills  (symlink, whole directory)
```

Why this works:
- **Antigravity (`agy`)** reads `AGENTS.md` natively and discovers `.agents/skills/*/SKILL.md` natively — zero `GEMINI.md` or `.gemini/` symlinks are needed.
- **OpenCode** reads `AGENTS.md` natively and discovers skills in `.agents/skills/`, `.claude/skills/`, and `.opencode/skills/` — so it needs no symlink at all.
- **Claude Code** reads `CLAUDE.md` and only discovers project skills in `.claude/skills/` — both are satisfied by the symlinks above.
- The `.claude/skills` symlink points at the *directory*, not individual skills, so a new skill added to `.agents/skills/` shows up in all three tools with **zero** extra setup.

## Size budget (`agy` 24 KB rule cap)
`agy` caps each rule file at **24,000 bytes** and truncates on line boundaries when over the cap. Keep `AGENTS.md` under **24,000 bytes** (target ≤ 22 KB) so `## Commands` and `## Skills` at the bottom are never cut off — check with `wc -c AGENTS.md`, and move deep prose into `docs/` or `specs/` with a one-line pointer in `AGENTS.md`.

## Rules
- **Never** edit `CLAUDE.md` or anything under `.claude/skills/` — they are symlinks. Edit `AGENTS.md` and `.agents/skills/` instead.
- **Never** create a real `CLAUDE.md` file or a real `.claude/skills/` directory; that forks the knowledge and the tools drift apart.
- New skill = new folder `.agents/skills/<kebab-name>/SKILL.md`. Nothing else to wire up (also add one pointer line in `AGENTS.md`'s `## Skills` section).
- Symlinks are committed to git (git stores them as symlinks), so a fresh clone works immediately.

## SKILL.md frontmatter (must satisfy all tools)
```yaml
---
name: kebab-case-name        # required, must equal the folder name, ^[a-z0-9]+(-[a-z0-9]+)*$
description: One line...     # required, when to use the skill + trigger keywords
---
```
Keep frontmatter to the fields all three tools understand (`name` and `description`). Avoid tool-specific keys such as `compatibility:` (OpenCode-only) — they make a skill read as single-tool.

## Recreating the symlinks
```bash
ln -sfn AGENTS.md CLAUDE.md
mkdir -p .claude && ln -sfn ../.agents/skills .claude/skills
```

## Adding another tool later
Point its expected path at the same source, e.g. Cursor: `ln -sfn ../.agents/skills .cursor/skills`. Do not copy files.
