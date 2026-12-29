---
name: Angular and Tailwind CSS
description: Build or review Angular components, templates, services, signals, forms, and Tailwind CSS styling following modern Angular conventions
---

## Workflow

1. Read `AGENTS.md`, `angular.json`, `tsconfig.json`, and `package.json` to check the Angular version, project targets (application vs library), test runner, and Tailwind setup.
2. Match existing conventions in `src/` before generating files; prefer standalone components and Angular CLI generators (`ng generate`) when scaffolding.
3. Write components with `ChangeDetectionStrategy.OnPush`, signal inputs/outputs, `@if`/`@for` control flow, and `inject()` for dependencies. Keep services injectable and stateless unless they own state signals.
4. Style with Tailwind CSS utility classes, consistent spacing/color tokens from `styles.css` (`@theme`), responsive prefixes, and visible focus states. Avoid large custom CSS blocks.
5. Ensure keyboard accessibility, labels/roles, and error/loading/empty states in templates.
6. Run the project's build and test commands from `package.json` before reporting completion.
