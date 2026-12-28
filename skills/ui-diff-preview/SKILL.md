---
name: ui-diff-preview
description: Compare real web interfaces before and after a change. Use for component-level 2x screenshots, light/dark review, side-by-side interactive previews, annotations, and verified offline HTML using URLs, Git refs, worktrees or static builds.
---

# Compare real interfaces

Run `node <skill-dir>/scripts/preview.mjs` from the project. Node 22+ and npm are needed. First use prepares Playwright and Chromium outside the project. Use `setup` to prepare the cache and `doctor` to check it.

- For running sites use `serve --before-url http://localhost:3000 --after-url http://localhost:3001 --open`. Keep the server running during review. Managed Chrome adds the bridge to external URLs that allow framing.
- For a Git project use `serve --before HEAD --after worktree --build-cmd "npm run build" --dist dist --open`. Compare prebuilt directories with `--before-prebuilt old --after-prebuilt new`. For SSR use `--start-cmd "npm run start"` with PORT or the `{port}` placeholder.
- For a self-contained page use `export` with the same local build or directory inputs and `--out preview.html`. Only deliver a file that passed offline replay. If resources need a server, report the reason and use serve.

## Review workflow

1. Inspect the actual diff and the running UI. Enumerate affected components, menus, dialogs, loading and empty states. Use the real frontend and synthetic data. Verify the surrounding layout, not a recreation of the widget.
2. Create a [shot list](references/shots.md) mapping each changed state to an ID. Pass `--spec shots.json`. Without it only the initial viewport is compared. Use [an adapter](references/adapter.md) for custom readiness, themes, navigation or backend fixtures.
3. Check every required ID on both sides. Report failures and expected absences separately. Inspect the overview at full size and operate the interactive view. Press A for annotations and T for theme.
4. Return the HTML or local service URL, what changed, and any uncovered states. Reports can contain application code, rendered personal data and mock payloads. Review them before sharing.

See [runtime and compatibility](references/compatibility.md) for isolation, installation and offline constraints.
