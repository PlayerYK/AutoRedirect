# Test checklist

[简体中文](./TESTING_GUIDE.zh-CN.md) · [Development and packaging](../CONTRIBUTING.md) · [Examples and expected results](../docs/test-cases/index.md)

## Automated tests

Run `npm test` at the repository root. It checks the Chinese configuration, the English configuration and the utilities in order. To run a single suite, use one of these commands.

| Command | Coverage |
| --- | --- |
| `npm run test:zh` | [Chinese default rules](./example_config.zh-CN.txt) |
| `npm run test:en` | [English default rules](./example_config.en.txt) |
| `node test/test_utils.js` | Escaping, scheme checks, malformed input, redirect chains and configuration caching |

Both language entry points use the inputs and expected results in [config-rules.js](./config-rules.js) with their own configuration file. Append `-- --quiet` to either language command for a summary. Include positive and negative examples for new rules. Check the entire chain when a change affects multiple steps.

## Browser checks

Load [`src/`](../src/) in a separate Chrome profile to preserve your everyday rules. Verify the draft in Test Tool first, then save the test configuration and check real navigation. The built-in tests exercise the engine without testing browser events.

- **Matching and extraction.** Check root URLs, queries, multiple captures and empty targets against the examples. Compare Single Test with Batch Test.
- **Navigation.** Check the original URL with redirects off. Enable redirects and check single targets, the choice page and duplicate targets. Allow access to file URLs for local files.
- **Caching.** Change a rule that already fired, save it and check the new destination in a fresh tab. If results differ, compare the Options test log, service worker console and local storage.
- **Search results.** With `=https://old.example.com/*####https://new.example.com/{1}`, check a results page that links to the old domain. The page should stay open until you visit the link. If Chrome redirects early, record main-frame requests and tab changes before diagnosing the cause.

## Editor caret and selection ([Issue #2](https://github.com/PlayerYK/AutoRedirect/issues/2))

1. In DevTools on the Options page, temporarily add `#jump_list, .highlight-layer { font-family: Arial !important; }`.
2. Paste `=https://example.com/iiiiiiiiiiiiiiiiiiiiii####https://example.org/test` on a blank line without saving.
3. Move the caret to the end of the line. It should sit just after the last character. Select the target URL and verify that the selection runs from just after `####` to the end of the line.
4. Repeat with `^` and `*` in place of the leading `=`, then add enough consecutive `i` characters to test horizontal scrolling.
