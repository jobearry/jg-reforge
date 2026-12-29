# jg-reforge — AI working instructions

Bootstrapped with `jg-reforge --profile base`.

<!-- jg-reforge:begin:base -->
## Working agreements

- Read the relevant code before editing; keep changes scoped to the request.
- Check `package.json` scripts and run typecheck and tests after code changes.
- Never commit API keys, tokens, or `.env` files; use environment variables or the tool's own auth.
- Project harness config lives in `opencode.jsonc` and `.zed/settings.json`; both are safe to edit by hand.
  `jg-reforge update` only adds missing keys and preserves existing values and comments.
- Text below the closing `base` marker is free-form project notes and is never overwritten.
<!-- jg-reforge:end:base -->

## Project notes

- **What this is:** `jg-reforge` is a Node/TypeScript CLI (ESM, Node >= 20) that bootstraps Zed + OpenCode project config from layered profiles.
- **Commands:** `npm run dev -- <args>` (tsx), `npm run build` (tsc → `dist/`), `npm start -- <args>`, `npm test` (vitest), `npm run typecheck`, `npm run doctor`. `npm start`, `npm run doctor`, and global `npm link` run from `dist/`, so run `npm run build` after editing `src/`. Flag scope: root/`init` take `--profile`/`--stack`/`--with`/`--target`/`--dry-run`/`--force`/`--yes`; `update` only takes `--target`/`--dry-run`/`--force` (no `--yes` or `--profile` — it reads `.jg-reforge.json` and only implies `--yes` non-interactively); `doctor` only takes `--target`/`--harnesses`; `profile show` also takes `--stack`.
- **Core modules:** `src/cli.ts` (commander + @clack/prompts), `src/profiles.ts` (manifest, stack overlay & inheritance), `src/engine.ts` (plan/apply with rollback), `src/merge.ts` (JSONC-preserving merge & managed blocks), `src/diff.ts`, `src/doctor.ts`.
- **Profiles:** `profiles/<name>/profile.jsonc` with `extends` and `files` rules (`base`, `web`, `desktop`, `mobile`), plus custom user profiles in `~/.config/jg-reforge/profiles/` or `JG_REFORGE_PROFILES_DIR`. Layers apply base-first; multiple rules may target the same file (each own managed block or merge strategy). Add new templates under `profiles/<name>/files/`.
- **Stacks:** Profiles can declare `stacks` in `profile.jsonc` and stack overlays at `stacks/<name>/profile.jsonc` (relative to `profiles/<name>/`). `web` has `angular` (Angular + Tailwind CSS, default) and `vanilla` (TypeScript only); `desktop`/`mobile` inherit them. Stack instructions share marker `web-stack` so switching stacks replaces that block; chosen stack is stored in `.jg-reforge.json`.
- **Invariants:** builds a plan before writing; `create-only` and `merge-jsonc` never destroy user edits; JSONC merges must preserve comments via `jsonc-parser`; generated project config is local — never rewrite global `~/.config/zed/settings.json` or `~/.config/opencode/opencode.json`.
- **Testing:** add unit tests for merge behavior and end-to-end plan/apply tests against temp directories in `test/`. Run `npm test` and `npm run typecheck` after changes.
- **Dev environment & Windows portability:** This project is developed on Arch Linux. Keep code cross-platform (`node:path` APIs, no unguarded POSIX-only shell commands or paths — check `process.platform`, e.g. `doctor.ts` uses `where` vs `which`). Whenever a feature requires a Windows-specific workaround (PowerShell execution policy, `.cmd`/`.ps1` shims, path/case quirks, symlink permissions, etc.), document it in `USAGE.md` (in the relevant section or a `> **Windows note:**` blockquote), or in another fitting doc outlet (e.g. `README.md` for high-level OS support notes, inline comments for non-obvious code workarounds).
