---
name: Vanilla TypeScript
description: Build or review framework-free TypeScript DOM features, modules, state, and event handling (typically with Vite)
---

## Workflow

1. Read `AGENTS.md`, `package.json`, `tsconfig.json`, and `vite.config.*` (if present) to check build tooling and TypeScript strictness.
2. Keep source files in TypeScript only (`.ts`). Do not introduce UI frameworks or React/Angular/Vue patterns.
3. Separate pure data/state logic from DOM manipulation so logic can be unit tested without a browser. Return cleanup functions from mount/attach helpers so listeners and timers can be disposed.
4. Use safe DOM APIs (`textContent`, `createElement`, `classList`, `dataset`) rather than string-concatenated `innerHTML`.
5. Verify with `npx tsc --noEmit` and the `build`/`test` scripts in `package.json` before reporting completion.
