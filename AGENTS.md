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
- **Commands:** `npm run dev -- <args>` (tsx), `npm run build` (tsc → `dist/`), `npm start -- <args>`, `npm test` (vitest), `npm run typecheck`, `npm run doctor`. `--target <dir>` works on init/root, `update`, and `doctor`.
- **Core modules:** `src/cli.ts` (commander + @clack/prompts), `src/profiles.ts` (manifest loading & inheritance), `src/engine.ts` (plan/apply with rollback), `src/merge.ts` (JSONC-preserving merge & managed blocks), `src/diff.ts`, `src/doctor.ts`.
- **Profiles:** `profiles/<name>/profile.jsonc` with `extends` and `files` rules (`base`, `web`, `desktop`, `mobile`), plus custom user profiles in `~/.config/jg-reforge/profiles/` or `JG_REFORGE_PROFILES_DIR`. Layers apply base-first; multiple rules may target the same file (each own managed block or merge strategy). Add new templates under `profiles/<name>/files/`.
- **Invariants:** builds a plan before writing; `create-only` and `merge-jsonc` never destroy user edits; JSONC merges must preserve comments via `jsonc-parser`; generated project config is local — never rewrite global `~/.config/zed/settings.json` or `~/.config/opencode/opencode.json`.
- **Testing:** add unit tests for merge behavior and end-to-end plan/apply tests against temp directories in `test/`. Run `npm test` and `npm run typecheck` after changes.
