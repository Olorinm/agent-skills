# Runtime

Use --repo to select a Git root. Local refs run in detached checkouts. worktree overlays tracked edits, removals and unignored new files. Existing source directories are copied without node_modules or Git metadata. Use --cwd for a package directory, --install-cmd for custom setup, --build-cmd for the bundle and --dist for its directory. Specify --before-build-cmd and --after-build-cmd to override each side independently. Commands, checkouts and adapters execute trusted code with your local privileges. Use --path for a route such as a Storybook iframe URL. --timeout is the per-action Playwright timeout in milliseconds. Set --startup-timeout in milliseconds if you want a startup deadline. Paths passed to --cwd refer to a directory in the project. Build commands run inside its temporary checkout.

Serve binds to loopback. Use separate hosts for independent cookie state. External pages require --open for managed injection unless they already cooperate. Embedded pages must allow framing. Blocked frames offer standalone links. A separate browser opening the service cannot inject custom behavior into arbitrary third-party frames.

Export accepts local HTML and static builds. It embeds styles, fonts, images and resolvable modules, then stops local sources and replays the declared scenarios offline. Hash routing can work. Server rendering, history navigation, complex loaders, persistent storage, external APIs and service workers generally require serve. Verification covers the declared states only. Do not treat a report as anonymized or open untrusted active content.

Use UI_DIFF_CACHE to place dependencies in a writable directory. Playwright uses its own browser cache and supports PLAYWRIGHT_BROWSERS_PATH, HTTPS_PROXY and PLAYWRIGHT_DOWNLOAD_HOST. For --open an installed Chrome can supply the visible browser. Set UI_DIFF_CHANNEL=chrome to explicitly use it. Linux may need system libraries installed by the Playwright CLI.

## Tested examples

| Fixture | Delivery tested | Why |
| --- | --- | --- |
| Static HTML, React with Vite, Vue with Vite | Offline export | Each build resolves local assets and replays the declared interactions |
| API and WebSocket fixture | Offline export with a shim | Synthetic replies run in the browser |
| Next.js static and SSR | Serve | The static page calls the History API during hydration. SSR also needs a server |
| Storybook | Serve with `--path '/iframe.html?id=card--primary&viewMode=story'` | The fixture uses an explicit base URL and a story query |

These outcomes apply to the included fixtures. Test the actual build and its declared states before choosing delivery.
