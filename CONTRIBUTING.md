# Developing AutoRedirect

[简体中文](./CONTRIBUTING.zh-CN.md) · [Project overview](./README.md) · [Test checklist](./test/TESTING_GUIDE.en.md)

## Get started

Create a branch from `master`. With Node.js 18 or newer and npm, run the following commands at the repository root.

```sh
npm ci
npm test
```

The extension runs directly from plain JavaScript. Open `chrome://extensions/`, enable **Developer mode**, choose **Load unpacked** and select [`src/`](./src/). Reload the extension and reopen Options after editing.

Bump the version once per completed change, using a patch increment by default. If the build or packaging step has not already bumped it, run `node -e "require('./build.js').bumpVersion()"` to synchronize the version and keep `dist/` intact.

## Where to make changes

| Task | Files |
| --- | --- |
| Permissions, version and entry points | [manifest.json](./src/manifest.json) |
| Active configuration, auto redirect status and messages | [background.js](./src/script/background.js) |
| Tab navigation, choices, loop protection and one-time visits | [navigation.js](./src/script/navigation.js) |
| Patterns, diagnostics, template replacement and redirect chains | [redirect-engine.js](./src/script/redirect-engine.js) |
| Reads, serialized writes, revision checks and local backups | [config-manager.js](./src/script/config-manager.js) |
| Options, save state and templates | [options.html](./src/options.html), [options.css](./src/options.css) and [options.js](./src/script/options.js) |
| Editor, tests and shared interface | [editor.js](./src/script/editor.js), [tester.js](./src/script/tester.js) and [ui.js](./src/script/ui.js) |
| Destination selection | [chose.html](./src/chose.html) and [chose.js](./src/script/chose.js) |
| Interface localization | [i18n.js](./src/script/i18n.js) and [messages](./src/_locales/) |

After editing [logo.svg](./src/images/logo.svg), run `bash scripts/export-icons.sh` to refresh the active and paused icons, documentation logo and favicon. Only this export step requires `rsvg-convert` and ImageMagick 7 (`magick`).

## Verify changes

- For rule or template changes, update the [English examples](./test/example_config.en.txt), [Chinese examples](./test/example_config.zh-CN.txt), [shared test cases](./test/config-rules.js) and both versions of the rule documentation. Keep active rules in the same order in both example files.
- Cover new features with tests. Use `chrome.i18n.getMessage` for interface text, update both locales and escape dynamic HTML with `RedirectEngine.escapeHtml`.
- Run `npm test` before committing to check the bilingual examples, engine, configuration and navigation. The `prepare` script run by `npm ci` configures the [pre-push hook](./.githooks/pre-push) to repeat the suite before a push.
- Follow the [test checklist](./test/TESTING_GUIDE.en.md) to set up Puppeteer separately, run `npm run test:browser` in an isolated Chrome profile and complete the manual checks. Test simulations and navigation after a save, a worker restart, parallel visits, clearing the list and upgrades.
- Describe the purpose and verification steps in your pull request. For bug reports, include Chrome and extension versions, a minimal rule, input URL, expected result and actual result. Redact private data.

## Documentation and example compatibility

Keep [English](./docs/) and [Chinese](./docs/zh/) pages in sync. Use `npm run docs:dev` while writing. Run `npm run docs:build`, then `npm run docs:preview` to check the generated site.

Older extensions may automatically download and activate the [English](./docs/public/example_config.en.txt) and [Chinese](./docs/public/example_config.zh-CN.txt) rules. Preserve their filenames and exact contents, including comments, blank lines and line endings. Keep new examples and regression fixtures in `test/`. Never copy them to `docs/public/`.

VitePress publishes both legacy files at the site root. The [site build](./docs/.vitepress/config.mjs) verifies their SHA-256 hashes and generates redirects for old example links. Run `npm run test:docs` to check that each download still contains 27 rules. The [Pages workflow](./.github/workflows/deploy-docs.yml) publishes the site on pushes to `master` or manual dispatch.

## Prepare a release

Run the [build script](./build.js) on macOS or Linux. Packaging also requires the system `zip` command. Copy any previous archive you need to keep outside `dist/` first.

**Each command below increments the version and clears `dist/`.** Choose one.

| Goal | Command | Output |
| --- | --- | --- |
| Inspect an unpacked build with a new version | `npm run build` | `dist/manifest.json` and extension files |
| Prepare a Chrome Web Store ZIP | `npm run package` (alias `npm run pack`) | Unpacked files and `dist/AutoRedirect-<version>.zip` |

The default bump is a patch. Append `-- --minor` or `-- --major` for a minor or major release. The script reads the version from `src/manifest.json` and updates it along with `package.json` and `package-lock.json`. Check that all versions agree, that the ZIP has `manifest.json` at its root and that the unpacked `dist/` passes browser checks.

Keep the [English](./store/description.en.txt) and [Chinese](./store/description.zh-CN.txt) store descriptions in plain text. The [store/](./store/) directory also contains permission explanations, banners and localized screenshots. Upload and publication are separate maintainer actions.
