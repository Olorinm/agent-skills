# Project integration

--adapter takes a trusted ES module exporting an object or an async factory receiving CLI options. See [example](../examples/adapter.mjs).

- ready is a CSS selector. --ready overrides it.
- theme defaults to media. Alternatives include `{type:'class',dark:'dark',light:'light'}`, `{type:'attribute',name:'data-theme'}`, or `{type:'custom'}` with browser hooks. Add selector to target a scope. Use real rendering assertions for custom themes. A media query only confirms the browser preference.
- sync maps clicks on a selector to stable keys from a named attribute. Only opt into equivalent, non-destructive UI actions.
- setup({context, role, theme, interactive, url}) can configure Playwright requests. Interactive URL panes share a context, scope handlers to their own URLs. A Node hook cannot run inside a saved document.
- --shim points to trusted browser JS, executed before application scripts. It can provide [synthetic data](../examples/mock.js) and set window.uiDiff with optional ready(), setTheme(theme,role), verifyTheme(theme), getSyncKey(event), applySync(key), getRoute(), onRoute(notify), navigate(key). Supply browser-side fixtures for offline mode. Server-side rendering needs working data at build or request time.
- before and after can supply different build options. build({root, repo, role, cwd, options, run}) can prepare isolated dependencies and return an absolute static build directory. Only write to root. Browser code returned by init(role) becomes part of the report.
