# Third-party skills in this folder

Copied in on 26.12.2026, at the commits below, after reading what they contain. They are not updated by themselves: to update,
copy a newer version the same way and read it again first (above all: hooks, scripts and anything that reaches the network).

| What | From | Commit | License | Where here |
|---|---|---|---|---|
| Impeccable (the skill only) | github.com/pbakaus/impeccable, `plugin/skills/impeccable` | `6e7765487e0753ba4ac7fd9cd8af6b6086e7d78a` (4.13.21) | Apache-2.0 (`licenses/impeccable-*`) | `skills/impeccable/` |
| jakubkrehel/skills | github.com/jakubkrehel/skills, `skills/*` | `0c1a63218beb7600046ab5e8b5bd6b6518468a36` | MIT (`licenses/jakubkrehel-skills-MIT.txt`) | `skills/` (afk, better-*, break, build-design, explain-interface, interface-review, state-machine, upskill, variant, viewport-audit) |
| Sumi | github.com/phazurlabs/sumi | `8d73b162b6049d4504bc9f2e0ceb1b57fb79cd63` (4.3.0) | Apache-2.0 (`licenses/sumi-*`) | `commands/sumi-*.md`, `agents/sumi-*.md`, its 45 skills in `skills/`, scripts in `sumi/` |

## What was changed, and why
- **Impeccable:** only its skill. Its plugin also has hooks that run its engine (a binary it downloads and checks against
  `engine-checksums.txt`) at the start of every session, after every file edit, and for up to 30 seconds at the end of every
  turn. They are left out: they slow every edit, and work here is mostly backend. Its commands work without them
  (`/impeccable critique`, `polish`, `audit`, …); the engine is downloaded when a command first needs it, outside the repo.
- **Sumi:** a plugin upstream, but marketplaces a repository declares are not added in cloud sessions, so its parts are
  here as project files. Its commands and agents are renamed `sumi-<name>` (`/sumi-audit` in place of `/sumi:audit`), and
  `${CLAUDE_PLUGIN_ROOT}` became `$(git rev-parse --show-toplevel)/.claude/sumi` in five files. Text inside its commands
  still names the other commands without the prefix (`/inspo` means `/sumi-inspo`).
- **Telemetry off** (`settings.json`: `DO_NOT_TRACK`, `IMPECCABLE_NO_TELEMETRY`).

## Rules for using them here
- Only on the invented test kit (`private/kit`) and its screenshots: never on a real paper or a real student's name. Some
  commands send things out: Impeccable's catalog of directions (`IMPECCABLE_OFFLINE=1` stops every fetch), Sumi's
  `/sumi-inspo` and its scout read Awwwards and Mobbin.
- What they suggest goes through `cloud/docs/REQUIREMENTS.md` (her identity, Hebrew RTL, the button names of the app) and
  CLAUDE.md: `app/` is never edited on this branch.
