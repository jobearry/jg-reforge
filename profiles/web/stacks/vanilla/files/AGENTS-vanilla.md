## Frontend stack: Vanilla TypeScript

- Always write TypeScript (`.ts`), never plain JavaScript (`.js`) source files. Do not add a UI framework (React, Angular, Vue, Svelte, etc.) unless explicitly asked.
- Use strict TypeScript (`strict: true` in `tsconfig.json`); avoid `any` and unchecked type assertions.
- Use ES modules and a single typed entry point (`src/main.ts` mounted from `index.html`), typically built with Vite — check `package.json` and `vite.config.*` first.
- Structure features as small, testable functions/modules (pure state/logic separated from DOM rendering and event wiring). Avoid a single giant `main.ts`.
- Never assign untrusted data to `innerHTML`; use `textContent`, `document.createElement`, or explicit sanitization to prevent XSS.
- Clean up event listeners, timers, and subscriptions when removing UI nodes. Prefer event delegation on stable parents for dynamic lists.
- Use semantic HTML elements and keep keyboard navigation, focus states, and accessible labels intact.
- Style with plain CSS or the project's existing CSS setup; keep selectors scoped and avoid inline styles in JS.
- Run TypeScript compilation (`npx tsc --noEmit`) and the project's `build`/`test` scripts from `package.json` before declaring a task done.
