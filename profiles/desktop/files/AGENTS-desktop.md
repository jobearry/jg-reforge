## Desktop profile conventions

- Keep OS-specific APIs and native integrations behind a thin platform abstraction.
- Handle signing, permissions, and auto-updates in packaging/build scripts, not application logic.
- Verify window lifecycle, offline behavior, and keyboard shortcuts on each target OS.
- Run the project's typecheck, lint, and build commands before declaring a task done.
