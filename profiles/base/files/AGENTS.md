# {{projectName}} — AI working instructions

Bootstrapped with `jg-reforge --profile {{profile}}`.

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

Add project-specific rules here.
