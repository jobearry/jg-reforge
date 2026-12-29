## Frontend stack: Angular + Tailwind CSS

- Use standalone Angular components, directives, and pipes; do not add new NgModules.
- Enable `ChangeDetectionStrategy.OnPush` on new components and keep templates side-effect free.
- Prefer signals (`signal`, `computed`, `input`, `output`) for component state and data flow; use RxJS only for async streams/events. Use `inject()` for dependencies.
- Use Angular's built-in control flow (`@if`, `@for` with `track`, `@switch`) instead of `*ngIf` / `*ngFor` / `*ngSwitch`.
- Keep strict TypeScript and Angular strictTemplates passing; never loosen `tsconfig.json` strictness to silence errors.
- Follow `angular.json` schematics and the existing file naming/layout under `src/`.
- Style with Tailwind CSS utilities directly in templates. Keep `styles.css` limited to Tailwind import (`@import "tailwindcss";`), `@theme` design tokens, and truly global base rules.
- Avoid inline `style` attributes, ad-hoc global CSS, or direct DOM access (`document`, `innerHTML`, jQuery); use Angular bindings and signals instead.
- Use Angular forms (Reactive Forms with typed `FormControl`s, or Signal Forms where the Angular version supports it) with validation and accessible labels.
- Check commands in `package.json` first: run build (`npm run build` or `npx ng build`), typecheck, and tests (`npm test` or `npx ng test`) before declaring a task done.
