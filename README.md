# jg-reforge

A CLI that bootstraps an AI harness (Zed + OpenCode) for a project from composable **profiles**.

```sh
jg-reforge --profile web                  # bootstrap web (defaults to Angular + Tailwind CSS non-interactively)
jg-reforge --profile web --stack angular  # Angular + Tailwind CSS stack (standalone, signals, Tailwind)
jg-reforge --profile web --stack vanilla  # Vanilla TypeScript stack (no UI framework, typically Vite)
jg-reforge --profile web --target ../app   # bootstrap a different directory
jg-reforge --profile web --dry-run        # preview changes without writing
jg-reforge --profile web --with zed,opencode
jg-reforge profile list                   # base, web, desktop, mobile (+ user profiles)
jg-reforge profile show web --stack vanilla
jg-reforge update                         # re-apply the profile in .jg-reforge.json
jg-reforge update --target ../app          # re-apply in another directory
jg-reforge doctor                         # check tools, profile state, and Zed/OpenCode integration
jg-reforge doctor --harnesses zed          # limit checks to one harness
```

Run with `npm run dev -- ...` during development, or `npm run build && npm start -- ...`. To use `jg-reforge` from any directory on your machine without publishing, run `npm link` once in this repo.

See [USAGE.md](USAGE.md) for the full guide: workflows, flags, merge/conflict behavior, `doctor`, and custom profiles.

## How profiles work

`--profile` selects the **project type**; `--with` selects which **harnesses** to configure (`zed`, `opencode`, both by default). Profiles live in `profiles/<name>/profile.jsonc` and can `extends` other profiles. Layers are applied base-first:

```
base    →  shared AGENTS.md, .gitignore, opencode.jsonc, .zed/settings.json, /verify
web     →  extends base, adds web instructions, ignores, /web-check, web-conventions skill, plus a stack layer
           stacks: angular (Angular + Tailwind CSS, default) or vanilla (TypeScript only, no framework)
desktop →  extends web (inherits stacks), adds desktop/native conventions and ignores
mobile  →  extends web (inherits stacks), adds mobile/device conventions and ignores
```

### Stacks (`--stack`)

A profile can declare `stacks` in `profile.jsonc`. Each stack has a `name`, optional `label`/`description`, and `default: true` on the default choice. Stack-specific rules live in `stacks/<name>/profile.jsonc` inside the profile directory, with template `source` paths relative to `stacks/<name>/`.

In an interactive terminal, omitting `--stack` prompts you to pick a stack (with the default preselected). Non-interactive runs use the default stack (`angular` for `web`). The chosen stack is saved in `.jg-reforge.json` so `update` and `doctor` use the same stack. Profiles that `extends` a profile with stacks inherit its stacks (set `"stacks": []` to opt out). Passing `--stack` to a profile with no stacks is an error.

Stack `AGENTS.md` and `.gitignore` rules use the shared `web-stack` marker so switching stacks replaces the stack block cleanly. Commands and skills are `create-only`, so files created by an earlier stack are left untouched when you switch. Harness rules never run app scaffolding (`ng new`, `npm create`, etc.) and never install packages.

You can also define your own profiles in `~/.config/jg-reforge/profiles/<name>/profile.jsonc` (or set `JG_REFORGE_PROFILES_DIR`). Custom profiles can `extends` any built-in or user profile using the same `files` rules, `stacks`, and templates; built-in profile names cannot be shadowed.

Each file rule declares a merge strategy so re-running never destroys your edits:

| Strategy | Behavior |
|---|---|
| `create-only` | Create if missing; never overwrite |
| `merge-jsonc` | Deep-merge additive keys; preserves comments and your values |
| `append-markers` | Update a layer-owned managed block (`<!-- jg-reforge:begin:web -->`); append it if absent |
| `overwrite` | Only with `--force` |

The engine builds a **plan** first, prints a diff, then applies it with rollback on write failure. Generating and committing the resulting files makes the AI harness reviewable and shared.

All generated config is project-local; global `~/.config/zed/settings.json` and `~/.config/opencode/opencode.json` are only inspected by `doctor`, never rewritten.

## Development

```sh
npm install
npm run typecheck
npm test
npm run build
```

## Roadmap

- [x] **M0** — CLI skeleton, `profile list/show`, `--dry-run`, diff rendering, `doctor`
- [x] **M1** — `base` layer, plan/apply engine, `create-only` + `merge-jsonc` + `append-markers`, `update`
- [x] **M2** — `web` profile (instructions, commands, skill, ignores)
- [x] **M3** — Interactive prompts polish, `--force`/`--yes` flows, richer `doctor` checks
- [x] **M4** — `desktop`/`mobile` layers, custom user profiles, npm distribution
- [x] **M5** — Web frontend stacks (`--stack angular` with Tailwind CSS, `--stack vanilla` for TypeScript)
