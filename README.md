# AutoRedirect

[简体中文](./README.zh-CN.md) · [Chrome Web Store](https://chromewebstore.google.com/detail/edgiaaakbcjloebnmehbnfiajbhcpbcf) · [Documentation](https://playeryk.github.io/AutoRedirect/) · [Report an issue](https://github.com/PlayerYK/AutoRedirect/issues)

AutoRedirect is a Manifest V3 Chrome extension that redirects page visits using plain-text rules. You can switch development environments, move a site while keeping its paths, extract a destination from a link, or map a local file to a web page.

## Try a domain migration

New installs start paused with no rules. Click the extension icon and select **Insert migration example**. AutoRedirect fills in this rule and two test URLs.

```text
=https://old.example.com/*####https://new.example.com/{1}
```

In **Test draft**, select **Run batch**. The test runs without saving or opening any pages.

| Test URL | Expected result |
| --- | --- |
| `https://old.example.com/docs/start?lang=zh` | `https://new.example.com/docs/start?lang=zh` |
| `https://other.example.com/docs/start` | No match, URL unchanged |

Already have rules? Open **Help → Replay example** to try the example in isolation. Your draft, test inputs and switch stay unchanged. To edit the example, choose **Templates → Domain migration**.

## Use your own URLs

- **Move a site.** When both results match the example, select **Use your own URLs**. Replace both domains in the rule and update your test URLs. The `*` captures the path and query, and `{1}` inserts them into the new URL.
- **Move one page.** Choose [Redirect a single URL](https://playeryk.github.io/AutoRedirect/test-cases/#single-url) on the welcome screen or under **Templates**. Enter the source and destination URLs, check the preview and select **Insert into draft**.

Remove unused examples and test again. While paused, select **Save** and review all saved rules before turning on **Auto redirect**. If redirects are already on, select **Save & apply**. The switch never saves a draft.

Rules are stored locally. To restore an earlier version, open **Previous**, compare the changes and load it into the draft. Saving an empty list keeps it empty.

[Get started](https://playeryk.github.io/AutoRedirect/guide.html#first-rule) · [Rule examples](https://playeryk.github.io/AutoRedirect/test-cases/) · [Rule syntax](https://playeryk.github.io/AutoRedirect/configuration.html#syntax) · [Troubleshooting](https://playeryk.github.io/AutoRedirect/troubleshooting.html#not-working)

## Development

Load [`src/`](./src/) as an unpacked extension. Run `npm test` to check the bilingual examples, engine, configuration and navigation logic. See the [test checklist](./test/TESTING_GUIDE.en.md) for separate browser checks. Build and package commands change the version.

See [Contributing](./CONTRIBUTING.md) for setup, tests, documentation and release packaging.

[MIT License](./LICENSE)
