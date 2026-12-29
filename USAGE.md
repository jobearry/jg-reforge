# Using jg-reforge

A practical guide to the CLI **as currently implemented**. `jg-reforge` generates project-local AI harness config for **Zed + OpenCode** from layered profiles. It is config-only: it never installs software, and it never rewrites global `~/.config/zed/settings.json` or `~/.config/opencode/opencode.json` (those are only read by `doctor`).

## 1. Running the CLI

From this checkout:

```sh
npm run dev -- <args>              # run TypeScript source via tsx (no build needed)
npm run build && npm start -- <args>   # compile to dist/ and run node dist/index.js
npm run doctor                     # shorthand for `node dist/index.js doctor`
```

### Making `jg-reforge` available everywhere (no npm publishing)

From the repo root, run once:

```sh
npm link          # runs `prepare` → builds dist/, symlinks `jg-reforge` onto your global npm bin
```

Then use `jg-reforge` from **any directory** on this machine:

```sh
jg-reforge --version
jg-reforge --profile web --dry-run
jg-reforge --profile web
jg-reforge doctor
```

Because it's a symlink to this checkout, edits here take effect immediately (after `npm run build` if you changed source). To remove the global command later: `npm unlink -g jg-reforge` (run from outside the repo, or `cd` elsewhere first).

Other ways to get the same binary without publishing:

```sh
npm pack                                  # produces jg-reforge-0.1.0.tgz
npx -y ./jg-reforge-0.1.0.tgz --profile web
npm install -g ./jg-reforge-0.1.0.tgz     # standalone global install from the tarball
npx -y github:jobearry/jg-reforge --profile web   # after pushing (runs `prepare` on install)
```

`--version` prints the version from `package.json`.

## 2. Commands and flags

| Command / flag | What it does |
|---|---|
| `jg-reforge --profile <name>` or `jg-reforge init --profile <name>` | **Default action:** build a plan, print a diff, and apply it |
| `-p, --profile <name>` | Project profile (`base`, `desktop`, `mobile`, `web`, or a custom one). Required in non-interactive shells; prompted in a TTY |
| `-s, --stack <name>` | Frontend stack for profiles that declare stacks (`web`/`desktop`/`mobile`: `angular` or `vanilla`). Prompted in a TTY; defaults to `angular` when non-interactive. Error on profiles without stacks |
| `-w, --with <harnesses>` | Comma-separated targets: `zed`, `opencode`, or both (default: both) |
| `-t, --target <dir>` | Operate on another directory instead of the current one (init/root, `update`, `doctor`). Relative paths resolve from your cwd; `{{projectName}}` becomes the target directory's basename |
| `-n, --dry-run` | Print the plan/diff only; write nothing |
| `-f, --force` | Turn conflicts into overwrites (see [Conflicts](#conflicts-and---force)) |
| `-y, --yes` | Skip interactive confirmation prompts |
| `jg-reforge profile list` | List available profiles, their inheritance chains, and `[user]` markers |
| `jg-reforge profile show <name>` | Show a profile's layer chain, harnesses, stacks, and resolved file rules (supports `--stack <name>`) |
| `jg-reforge update` | Re-apply the profile/harnesses recorded in `.jg-reforge.json` (supports `--target`, `--dry-run`, `--force`) |
| `jg-reforge doctor` | Read-only health check (supports `--target`, `--harnesses <list>`) |

## 3. Standard workflow

**In an existing project you want to add an AI harness to:**

```sh
# 1. See what's available and what a profile will touch
jg-reforge profile list
jg-reforge profile show web
jg-reforge --profile web --dry-run

# 2. Apply (interactive: prompts to confirm, and offers to overwrite conflicts)
jg-reforge --profile web

# 3. Verify tools/config
jg-reforge doctor

# 4. Commit the generated files so the harness is shared and reviewable
```

Use `--target` to bootstrap a different project from anywhere:

```sh
jg-reforge --profile desktop --target ../my-desktop-app --dry-run
jg-reforge --profile desktop --target ../my-desktop-app
jg-reforge update --target ../my-desktop-app
jg-reforge doctor --target ../my-desktop-app
```

**Non-interactive / CI usage** (TTY is detected via stdin+stdout; without a TTY, prompts are skipped):

```sh
jg-reforge --profile web --yes                  # uses default stack (angular)
jg-reforge --profile web --stack vanilla --yes  # Vanilla TypeScript stack
jg-reforge --profile web --stack angular --dry-run
```

In an interactive terminal, omitting `--stack` on a profile with stacks shows a select prompt (`angular` preselected). Non-interactive runs pick the default stack (`angular` for `web`). The selected stack is saved in `.jg-reforge.json`.

`update` reads `.jg-reforge.json` (including `stack`); in a non-interactive shell it implies `--yes`, so it applies without prompting (still prints the plan/diff first).

## 4. Built-in profiles

Layers are applied **base-first**; a child profile `extends` its parents. `profile show <name>` is the authoritative list of rules for any profile.

```
base    →  AGENTS.md (create-only), .gitignore, opencode.jsonc, .zed/settings.json, .opencode/commands/verify.md
web     →  extends base; appends AGENTS.md + .gitignore blocks; /web-check, web-conventions skill; plus selected stack layer
desktop →  extends web (inherits stacks); appends desktop AGENTS.md + .gitignore blocks
mobile  →  extends web (inherits stacks); appends mobile AGENTS.md + .gitignore blocks
```

### Web stacks (`--stack`)

`web` (and `desktop`/`mobile`, which inherit its stacks) offers two stacks:

| Stack | Focus | Extra files (besides shared `web` files) |
|---|---|---|
| `angular` (default) | Angular + Tailwind CSS: standalone components, signals, `@if`/`@for`, typed forms, Tailwind utilities | `web-stack` blocks in `AGENTS.md` and `.gitignore` (`.angular/`); `/angular-feature` command; `angular-tailwind` skill |
| `vanilla` | Vanilla TypeScript only (no UI framework), strict types, safe DOM APIs, small modules (typically Vite) | `web-stack` blocks in `AGENTS.md` and `.gitignore` (`*.tsbuildinfo`); `/vanilla-module` command; `vanilla-typescript` skill |

Stacks configure the **AI harness only**: they never run `ng new` / `npm create`, never create `package.json` or `angular.json`, and never install packages.

- Both stacks write `AGENTS.md` and `.gitignore` into the shared `web-stack` managed block. **Switching stacks replaces that block** so you don't get Angular rules mixed with Vanilla rules.
- Stack commands and skills use `create-only`. Switching stacks does not delete command/skill files created by the previous stack — remove them manually if you no longer want them.
- `--with zed` skips all OpenCode commands and skills, including stack-specific ones.

All `AGENTS.md` and `.gitignore` additions use **managed blocks** named after the declaring profile (or the rule's `marker`), e.g. `<!-- jg-reforge:begin:web -->` / `<!-- jg-reforge:end:web -->` in `AGENTS.md` and `# jg-reforge:begin:web` / `# jg-reforge:end:web` in `.gitignore`. Text outside these blocks is yours.

## 5. Generated files

| File | Purpose |
|---|---|
| `AGENTS.md` | Working instructions for AI agents. Managed blocks are updated by `update`; **free-form text below the closing `base` marker is never overwritten** — put project-specific notes there |
| `opencode.jsonc` | OpenCode project config (`$schema`, `instructions: ["AGENTS.md"]`, `formatter`, `watcher.ignore`). Merged additively; your keys and comments win |
| `.zed/settings.json` | Project-local Zed settings (`tab_size`, `format_on_save`). Merged additively; your keys and comments win |
| `.gitignore` | Managed ignore blocks per layer/stack; your own ignore lines stay untouched |
| `.opencode/commands/verify.md` | `/verify` command: run typecheck and tests |
| `.opencode/commands/web-check.md` | `/web-check` command (web/desktop/mobile): run typecheck, lint, and build |
| `.opencode/skills/web-conventions/SKILL.md` | Web conventions skill (web/desktop/mobile) |
| `.opencode/commands/angular-feature.md`, `.opencode/skills/angular-tailwind/SKILL.md` | Angular + Tailwind CSS command and skill (`--stack angular`) |
| `.opencode/commands/vanilla-module.md`, `.opencode/skills/vanilla-typescript/SKILL.md` | Vanilla TypeScript command and skill (`--stack vanilla`) |
| `.jg-reforge.json` | State file: `{ "profile": "...", "stack": "...", "harnesses": [...], "version": "..." }` (`stack` omitted for profiles without stacks). Written only when the plan applied with zero conflicts; `update` and `doctor` read it |

`{{projectName}}`, `{{profile}}`, and (when a stack is selected) `{{stack}}` placeholders in templates are substituted at plan time.

## 6. Merge strategies and safety

The engine always builds a **plan before writing**, prints a unified diff/preview, and applies files atomically with rollback on write failure. Re-running a cleanly applied profile is a no-op.

| Strategy | Behavior |
|---|---|
| `create-only` | Create if missing; leave an existing file completely alone |
| `merge-jsonc` | Deep-insert only missing keys using `jsonc-parser.modify`, preserving comments and existing values |
| `append-markers` | Replace the managed block for that layer; append one if absent; error on a single orphan marker |
| `overwrite` | Refuse unless `--force` (not used by built-in profiles) |

Harness filtering (`--with`): rules with a `harness` field only apply when that harness is selected; shared rules (like `AGENTS.md` and `.gitignore`) always apply.

### Conflicts and `--force`

Conflicts happen when JSONC is invalid, a managed block has only one marker, or an `overwrite` rule targets an existing file. Conflicted files are **skipped**, and `.jg-reforge.json` is not written while conflicts remain.

- **Interactive:** you're asked `N file(s) conflict. Overwrite them to apply a clean plan?` — answering yes rebuilds the plan with `force: true` and shows the new diff before asking to apply.
- **`--force`:** bypasses the conflict. For invalid JSONC or `overwrite` rules this replaces the whole file with the template; for orphan-marker `append-markers` conflicts it writes a fresh, cleanly marked managed block. **Use with care on JSONC files** — a forced overwrite of invalid JSONC discards your existing content.

## 7. `doctor`

`doctor` is read-only. It checks:

- `.jg-reforge.json`: presence, valid JSONC, `profile`, `stack` (if present), `harnesses`
- Node version (`>= 20`), `opencode` on PATH
- JSONC validity of project `opencode.jsonc`, `.zed/settings.json`, and global `~/.config/opencode/opencode.json` / `~/.config/zed/settings.json`
- Zed ↔ OpenCode integration in global Zed settings (API provider vs ACP external agent)
- Profile-generated files and managed blocks (including `web-stack` when a stack is active) for the state's profile/stack and harnesses
- State consistency: recorded `version` vs installed CLI version, and harness-scoped files that exist for a harness excluded by `.jg-reforge.json`
- Recommended `package.json` scripts (`typecheck`, `test`, `build`)
- Stack dependencies in `package.json`: `@angular/core` and `tailwindcss` for `angular`, `typescript` for `vanilla` (warnings if `package.json` or those dependencies are missing)

`OK` = good, `WARN` = advisory, `FAIL` = error (**exit code 1**). Warnings alone do not fail the command. Typical warnings: no `.jg-reforge.json` yet, a missing generated file or managed block (`run jg-reforge update`), version drift or harness/state mismatch, missing package scripts, or Zed using only the OpenCode API provider instead of ACP (`zed: acp registry`).

Use `jg-reforge doctor --harnesses zed` to limit harness-specific checks, or `--target <dir>` to check another project.

## 8. Custom user profiles

Put a manifest at `~/.config/jg-reforge/profiles/<name>/profile.jsonc` (or point `JG_REFORGE_PROFILES_DIR` at another root). Custom profiles appear in `profile list` with `[user]` and can `extends` built-in or other user profiles. Built-in names cannot be shadowed.

Example (`~/.config/jg-reforge/profiles/api/profile.jsonc`):

```jsonc
{
  "name": "api",
  "description": "API service conventions",
  "extends": ["base"],
  "files": [
    {
      "source": "files/AGENTS-api.md",
      "target": "AGENTS.md",
      "strategy": "append-markers",
      "marker": "api"
    }
  ]
}
```

- `source` is relative to the profile's directory; put templates under `files/`.
- `target` is relative to the target project root.
- `strategy` is one of the four above; `harness` (`zed` | `opencode`) limits a rule to that harness; `marker` overrides the managed block ID (defaults to the declaring profile's `name`).
- `extends` is checked for cycles; `{{projectName}}`, `{{profile}}`, and `{{stack}}` (when a stack is active) work in custom templates too.

Then use it like any built-in profile: `jg-reforge --profile api --dry-run`.

### Adding stacks to a custom profile

Declare `stacks` in `profile.jsonc` and put each stack's manifest at `stacks/<name>/profile.jsonc` next to the profile directory. Inside that overlay manifest, `files` rules' `source` paths are relative to `stacks/<name>/`:

```jsonc
// ~/.config/jg-reforge/profiles/my-web/profile.jsonc
{
  "name": "my-web",
  "description": "Web with custom stacks",
  "extends": ["base"],
  "stacks": [
    { "name": "angular", "label": "Angular + Tailwind CSS", "default": true },
    { "name": "vanilla", "label": "Vanilla (TypeScript)" }
  ],
  "files": []
}
```

```jsonc
// ~/.config/jg-reforge/profiles/my-web/stacks/angular/profile.jsonc
{
  "files": [
    {
      "source": "files/AGENTS-angular.md",
      "target": "AGENTS.md",
      "strategy": "append-markers",
      "marker": "my-web-stack"
    }
  ]
}
```

Use the same `marker` across stacks that target `AGENTS.md` / `.gitignore` if you want switching stacks to replace (rather than accumulate) their blocks. Profiles extending a profile with stacks inherit them; `"stacks": []` opts out.

## 9. Limitations to keep in mind

- Config-only: missing tools (e.g. `opencode` on PATH) are reported by `doctor`, never installed.
- Global Zed/OpenCode configs are only inspected, never modified.
- No automatic upstream template pull: `update` re-applies the templates bundled with the installed version of `jg-reforge` against the profile recorded in `.jg-reforge.json`.
- `--target`, `--dry-run`, `--force`, and `--yes` apply to init/update/doctor as noted above; `profile list` and `profile show` always describe the profiles bundled with the CLI and your user profile directory.
