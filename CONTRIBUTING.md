# Developing AutoRedirect

[简体中文](./CONTRIBUTING.zh-CN.md) · [Project overview](./README.md) · [Test checklist](./test/TESTING_GUIDE.en.md)

## Get started

Create a branch from `master`. With Node.js 18 or newer and npm, run the following commands at the repository root.

```sh
npm ci
npm test
```

The extension runs directly from plain JavaScript. Open `chrome://extensions/`, enable **Developer mode**, choose **Load unpacked** and select [`src/`](./src/). Reload the extension and reopen Options after editing. Local development needs no version bump.

## Where to make changes

| Task | Files |
| --- | --- |
| Permissions, version and entry points | [manifest.json](./src/manifest.json) |
| Navigation, extension status and multiple destinations | [background.js](./src/script/background.js) |
| Patterns, template replacement and redirect chains | [redirect-engine.js](./src/script/redirect-engine.js) |
| In-memory cache, local storage and default rules | [config-manager.js](./src/script/config-manager.js) |
| Options and the built-in test tool | [options.html](./src/options.html) and [options.js](./src/script/options.js) |
| Destination selection | [chose.html](./src/chose.html) and [chose.js](./src/script/chose.js) |
| Interface localization | [i18n.js](./src/script/i18n.js) and [messages](./src/_locales/) |

## Verify changes

- For rule or template changes, update the [English examples](./test/example_config.en.txt), [Chinese examples](./test/example_config.zh-CN.txt), [shared test cases](./test/config-rules.js) and both versions of the rule documentation. Keep active rules in the same order in both example files.
- Cover new features with tests. Use `chrome.i18n.getMessage` for interface text, update both locales and escape dynamic HTML with `RedirectEngine.escapeHtml`.
- Run `npm test` before committing. Use the [test checklist](./test/TESTING_GUIDE.en.md) for affected browser behavior. The `prepare` script run by `npm ci` configures the [pre-push hook](./.githooks/pre-push) to repeat the suite before a push.
- Describe the purpose and verification steps in your pull request. For bug reports, include Chrome and extension versions, a minimal rule, input URL, expected result and actual result. Redact private data.

## Documentation and default rules

Keep [English](./docs/) and [Chinese](./docs/zh/) pages in sync. Use `npm run docs:dev` while writing. Run `npm run docs:build`, then `npm run docs:preview` to check the generated site.

The [site build](./docs/.vitepress/config.mjs) copies both example files to the root of `docs/.vitepress/dist/` and generates redirects for old example links. Changes to the examples affect new installations because the extension fetches them when there is no local configuration. The [Pages workflow](./.github/workflows/deploy-docs.yml) publishes the site on pushes to `master` or manual dispatch.

## Prepare a release

Run the [build script](./build.js) on macOS or Linux. Packaging also requires the system `zip` command. Copy any previous archive you need to keep outside `dist/` first.

**Each command below increments the version and clears `dist/`.** Choose one.

| Goal | Command | Output |
| --- | --- | --- |
| Inspect an unpacked build with a new version | `npm run build` | `dist/manifest.json` and extension files |
| Prepare a Chrome Web Store ZIP | `npm run package` (alias `npm run pack`) | Unpacked files and `dist/AutoRedirect-<version>.zip` |

The default bump is a patch. Append `-- --minor` or `-- --major` for a minor or major release. The script reads the version from `src/manifest.json` and updates it along with `package.json` and `package-lock.json`. Check that all versions agree, that the ZIP has `manifest.json` at its root and that the unpacked `dist/` passes browser checks. Store descriptions live in [store/](./store/). Upload and publication are separate maintainer actions.
