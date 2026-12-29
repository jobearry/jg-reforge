# jg-reforge

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org/) [![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/) [![Commander](https://img.shields.io/badge/Commander-14-4A4A4A)](https://github.com/tj/commander.js) [![Clack](https://img.shields.io/badge/@clack%2Fprompts-0.11-2B2B2B)](https://github.com/bombshell-dev/clack) [![Vitest](https://img.shields.io/badge/Vitest-3.2-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

[![Built on Arch Linux](https://img.shields.io/badge/Built%20on-Arch%20Linux-1793D1?logo=archlinux&logoColor=white)](https://archlinux.org/)

Built on Arch Linux. Windows usage with `npm link` is documented (with caveats) in the [USAGE.md Windows note](USAGE.md#making-jg-reforge-available-everywhere-no-npm-publishing).

`jg-reforge` bootstraps an AI harness for **Zed + OpenCode** into an existing project from composable, layered **profiles**.

It writes project-local agent instructions, settings, commands, skills, and ignore rules so your AI workflow is reviewable, shareable, and versioned with your code. It is **config-only**: it never installs packages or scaffolds app code, and it never rewrites global `~/.config/zed/settings.json` or `~/.config/opencode/opencode.json` (those are only read by `doctor`).

See **[USAGE.md](USAGE.md)** for installation, commands and flags, workflows, conflict handling, `doctor`, and custom profile authoring.

## Current features

### CLI and harness targets

- **Default init action:** `jg-reforge --profile <name>` (or `jg-reforge init --profile <name>`) builds a plan, prints a diff, and applies it — interactively in a terminal or non-interactively in scripts/CI.
- **Target selection:** `--with` chooses which harnesses to configure (`zed`, `opencode`, or both); `--target` operates on another project directory; `--dry-run` previews without writing.
- **Built-in commands:**
  - `profile list` and `profile show` — inspect profiles, inheritance chains, stacks, and resolved rules (with `[user]` markers in `profile list` for custom profiles).
  - `update` — re-apply the recorded profile, stack, and harnesses from `.jg-reforge.json` against the installed CLI's templates.
  - `doctor` — read-only health checks for tools on PATH, JSONC validity, Zed ↔ OpenCode integration, generated profile files/managed blocks, state consistency, recommended `package.json` scripts, and stack dependencies. Returns exit code 1 on errors; warnings are advisory.
- **Interactive & non-interactive flows:** prompts for profile, stack, harnesses, conflict resolution, and confirmation in a TTY; predictable defaults and `--yes` / `--force` flags when non-interactive.

### Layered profiles

- Profiles are declared in `profile.jsonc` with `extends` inheritance, applied **base-first**, and can `extends` multiple layers.
- Built-in profiles:
  - `base` — shared `AGENTS.md`, `.gitignore`, `opencode.jsonc`, `.zed/settings.json`, and `/verify` command.
  - `web` — extends `base`; adds web conventions, ignores, `/web-check`, and a `web-conventions` skill, plus a frontend stack layer.
  - `desktop` and `mobile` — extend `web` (inheriting its stacks) and add native/window or device/offline conventions and ignores.
- **Custom user profiles** live in `~/.config/jg-reforge/profiles/` (or `JG_REFORGE_PROFILES_DIR`), can `extends` built-in or other user profiles, and never shadow built-in names.

### Safe plan/apply engine

- Every run builds a **plan before writing**, renders diffs, and applies files atomically with **rollback on write failure**.
- `.jg-reforge.json` records `{ profile, stack, harnesses, version }` only when a run applies with zero conflicts.
- Four merge strategies let re-runs be idempotent without destroying user edits:
  - `create-only` — create missing files only; never overwrite.
  - `merge-jsonc` — add missing keys via `jsonc-parser` while preserving your values, comments, and formatting.
  - `append-markers` — update only layer-owned managed blocks (`<!-- jg-reforge:begin:... -->` or `#` in `.gitignore`); text outside markers stays yours.
  - `overwrite` — replace existing files only with `--force`.
- Project-local output only; safe to commit and share with your team.

## Stack info

Profiles can declare **frontend stacks** so agent rules match your framework. For `web` (also inherited by `desktop` and `mobile`), pick a stack with `--stack` or the interactive prompt; non-interactive runs default to `angular`, and the choice is saved in `.jg-reforge.json` for `update` and `doctor`.

| Stack | What it targets |
|---|---|
| `angular` (default) | **Angular + Tailwind CSS** — standalone components, signals, built-in control flow, Tailwind utilities (`/angular-feature` + `angular-tailwind` skill) |
| `vanilla` | **Vanilla TypeScript only** — strict TypeScript, no UI framework, safe DOM modules (`/vanilla-module` + `vanilla-typescript` skill) |

Stack rules write harness config only (never app code or installs), replace the shared `web-stack` managed block when switching stacks, and can be extended or overridden by custom profiles.

See [Web stacks in USAGE.md](USAGE.md#web-stacks---stack) for full conventions, switching behavior, and custom stack configuration.
