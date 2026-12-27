# jg-reforge

A CLI that bootstraps an AI harness (Zed + OpenCode) for a project from composable **profiles**.

```sh
jg-reforge --profile web                  # bootstrap the current directory
jg-reforge --profile web --target ../app   # bootstrap a different directory
jg-reforge --profile web --dry-run        # preview changes without writing
jg-reforge --profile web --with zed,opencode
jg-reforge profile list                   # base, web, desktop, mobile (+ user profiles)
jg-reforge profile show web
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
web     →  extends base, adds web instructions, ignores, /web-check, web-conventions skill
desktop →  extends web, adds desktop/native conventions and ignores
mobile  →  extends web, adds mobile/device conventions and ignores
```

You can also define your own profiles in `~/.config/jg-reforge/profiles/<name>/profile.jsonc` (or set `JG_REFORGE_PROFILES_DIR`). Custom profiles can `extends` any built-in or user profile using the same `files` rules and templates; built-in profile names cannot be shadowed.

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
