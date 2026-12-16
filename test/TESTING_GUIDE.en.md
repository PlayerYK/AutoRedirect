# Test checklist

[简体中文](./TESTING_GUIDE.zh-CN.md) · [Development and packaging](../CONTRIBUTING.md) · [Examples and expected results](../docs/test-cases/index.md)

## Automated tests

Run `npm test` at the repository root. It checks both sets of rule examples, utilities, the engine, configuration and navigation. You can also run each suite separately.

| Command | Coverage |
| --- | --- |
| `npm run test:zh` | [Chinese examples](./example_config.zh-CN.txt) |
| `npm run test:en` | [English examples](./example_config.en.txt) |
| `node test/test_utils.js` | Escaping, scheme checks, malformed input, redirect chains and configuration caching |
| `node test/test_engine.js` | Line diagnostics, six outcomes, hop limits, captures and log isolation |
| `node test/test_configuration.js` | Upgrades, cold starts, conflicting saves, missing acknowledgements and backups |
| `node test/test_navigation.js` | Stale events, tab isolation, one-time bypass, expiry and file loads |

Both language entry points use the inputs and expected results in [config-rules.js](./config-rules.js) with their own configuration file. Append `-- --quiet` to either language command for a summary. Include positive and negative examples for new rules. Check the entire chain when a change affects multiple steps.

The legacy HTML path, domain migration and single URL exercises stay commented out in the test files. Each runs in a separate draft. Downloads for older extensions live in [docs/public](../docs/public/). The site build checks the SHA-256 hash of each download. Site tests also compare the output with the original files and check for 27 active rules per language.

Run `npm run test:docs` separately to build and check the documentation in both languages. Use `npm run docs:preview` to compare the two Getting started results with the extension. Switch languages and check the examples, copy buttons and troubleshooting links.

## Browser checks

`npm run test:browser` requires a separate Puppeteer installation and Chrome for Testing. The launcher checks local modules and then global packages. The tested versions are Puppeteer 24.4.0 and Chrome for Testing 134. To install test tools in a temporary directory without changing the project dependencies, run the following commands.

```sh
tools_dir="$(mktemp -d)"
npm install --prefix "$tools_dir" puppeteer@24.4.0
NODE_PATH="$tools_dir/node_modules" npm run test:browser
```

Set `CHROME_PATH` to use a Chrome for Testing executable that supports loading extensions from the command line. These tests use temporary profiles and random loopback ports. The upgrade test simulates the previous storage format with the same extension ID in a disposable copy. Set `AR_SCREENSHOTS` to save screenshots of the workspace.

On Chrome builds supporting `Extensions.loadUnpacked`, run `AR_INSTALL_CDP=1 CHROME_PATH="/path/to/chrome" npm run test:browser`. This launches a temporary browser with extension debugging enabled and uses a private pipe to load the unpacked sources. Use only the disposable test profiles.

- `test_browser.js` checks real destinations, pause, worker restart, reload, multiple tabs, loop handling and upgrades. It also covers a 10.5-second HTTP redirect, script returns, encoded paths, fragments, invalid ports, session recovery and GET / POST target filtering.
- Run `AR_BROWSER_ROUNDS=10 node test/test_browser.js` for ten rounds of navigation checks or `node test/test_browser.js --upgrade-only` for the upgrade fixture alone.
- Run `npm run test:upgrade` to upgrade 0.2.19 (Git commit `e5a46ca`) in place and restart Chrome in disposable profiles. It checks the original text, switch, legacy headings, nested paths and backup restoration. For shallow clones, point `AR_PREVIOUS_SRC` to the older extension. Set `AR_TARGET_SRC` to the extracted release to verify a ZIP. Both paths should contain `manifest.json` directly.
- `test_files.js` covers local files, query parameters and fragments. If the browser denies file access, record skipped cases and repeat with file access enabled.
- Run `AR_DENY_FILE_ACCESS=1 node test/test_files.js` separately. It enables Developer mode in a fresh disposable profile and turns off file access for the test extension. Web redirects should still work and local files should stay open. This check depends on Chrome's extension settings UI.
- `test_workspace.js` exercises both locales, cross-window saves and toggles, lost confirmations, CRLF, duplicate and blank input lines, retry after execution failures, file capture numbering, simulation-only schemes, keyboard navigation, emulated forced colors and responsive layouts.
- `test_editor.js` leaves scrollbars visible and checks long lines, alignment with the native editor, 125% and 200% zoom, shortcuts during composition and undo after commenting multiple lines. Manually verify real IME input, high contrast, screen reader announcements and clipboard permissions.
- `test_onboarding.js` checks keyboard access, expected and unexpected results, isolated replay, localized help links and the choice to stay paused or enable redirects after the first save.
- `test_generator.js` checks both entry points, URL normalization, invalid input, navigation to a conflicting line, draft changes before insertion, narrow layouts and undo.

For an optional comparison, run `node test/test_performance.js /path/to/before/src ./src` with a complete copy of the earlier workspace. Omit both arguments to measure only the current sources. The test uses the same synthetic rules for 100, 1,000 and 10,000 lines. It measures initial rendering, typing, simulated bulk paste, undo, scrolling, 100 batch inputs, long tasks and JS heap usage. Times are in milliseconds. The paste simulation leaves the system clipboard alone. Check the hit counts and input integrity. Record the architecture and browser version and repeat the comparison before drawing conclusions.

## Manual checks for onboarding and single URLs

Load [`src/`](../src/) in a fresh Chrome profile. Repeat in English and Chinese. Use the example URLs for simulation only. For real navigation, use test URLs you control.

1. Check that **Auto redirect** starts paused. Use the keyboard to select **Insert migration example**, then **Run batch**. The first result should be `https://new.example.com/docs/start?lang=zh`. The second, `https://other.example.com/docs/start`, should show **No match**. No pages should open and nothing should be saved.
2. Select **Help → Replay example**, run the batch and press Esc. Check that the draft, selection, test inputs, results and switch are unchanged. **Use your own URLs** should select the sample line. Editing it should mark the results as outdated and end the guide.
3. Clear the practice draft. In **Templates → Redirect a single URL**, enter `https://APP.example.com:443/start` and `https://app.example.com/welcome`. The preview should show `https://app.example.com/start` as the source. A wildcard or fragment in the source, `{1}` in the destination, multiple lines or identical URLs should each prevent insertion.
4. Restore the valid URLs and select **Insert into draft**. Check that test inputs remain intact and the insertion is unsaved and undoable. Run a batch with the source URL and a copy with `?mode=preview` appended. Only the first should redirect. Generate the same rule again and select **Edit line 1**. This should select the original rule without appending a duplicate.
5. Replace the practice rule with your own test rule, test again and select **Save**. Verify the saved count and select **Later** to stay paused. In a fresh profile, check that the enable button appears only after save confirmation. All saved rules should activate only after you choose to enable them.

## Manual navigation checks

Verify the draft in **Test draft** first, then save the test configuration and check real navigation. The built-in tests exercise the engine without testing browser events.

- **Matching and extraction.** Check root URLs, queries, multiple captures and empty targets against the examples. Compare Single Test with Batch Test.
- **Navigation.** Check the original URL with redirects off. Enable redirects and check single targets, the choice page and duplicate targets. Allow access to file URLs for local files.
- **Caching.** Change a rule that already fired, save it and check the new destination in a fresh tab. If results differ, compare the Options test log, service worker console and local storage.
- **Search results.** With `=https://old.example.com/*####https://new.example.com/{1}`, check a results page that links to the old domain. The page should stay open until you visit the link. If Chrome redirects early, record main-frame requests and tab changes before diagnosing the cause.

## Editor caret and selection ([Issue #2](https://github.com/PlayerYK/AutoRedirect/issues/2))

1. In DevTools on the Options page, temporarily add `#jump_list, .highlight-layer { font-family: Arial !important; }`.
2. Paste `=https://example.com/iiiiiiiiiiiiiiiiiiiiii####https://example.org/test` on a blank line without saving.
3. Move the caret to the end of the line. It should sit just after the last character. Select the target URL and verify that the selection runs from just after `####` to the end of the line.
4. Repeat with `^` and `*` in place of the leading `=`, then add enough consecutive `i` characters to test horizontal scrolling.
