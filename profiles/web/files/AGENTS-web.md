## Web profile conventions

- Prefer TypeScript with strict types across app and config code.
- Keep components small and pure where practical; isolate side effects.
- Verify accessibility (keyboard navigation, labels, contrast) when changing UI.
- Run the browser/build checks defined in `package.json` before declaring a task done.
- Avoid adding browser-only globals to shared logic without guarding for SSR/tests.
