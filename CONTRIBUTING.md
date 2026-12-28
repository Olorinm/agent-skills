# Testing

Run from the repository root using Node 22 or 24.

```sh
npm ci --prefix tests
node skills/ui-diff-preview/scripts/preview.mjs setup
node tests/run.mjs
```

Select `core`, `frameworks`, `gitTest` or `negative` as arguments to run individual groups. Tests build real applications inside a temporary directory. No remote running application is required. Check both the overview and the interactive view before submitting a UI change.

Use synthetic fixtures. Scan proposed files and history with Gitleaks and review screenshots before publication.
