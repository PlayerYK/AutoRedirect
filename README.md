# AutoRedirect

[简体中文](./README.zh-CN.md) · [Chrome Web Store](https://chromewebstore.google.com/detail/edgiaaakbcjloebnmehbnfiajbhcpbcf) · [Documentation](https://playeryk.github.io/AutoRedirect/) · [Report an issue](https://github.com/PlayerYK/AutoRedirect/issues)

AutoRedirect is a Manifest V3 Chrome extension that redirects page visits using plain-text rules. You can switch development environments, move a site while keeping its paths, extract a destination from a link, or map a local file to a web page.

## Try a rule

Click the extension icon and add this line in the rules editor.

```text
=https://old.example.com/*####https://new.example.com/{1}
```

In **Test Tool**, try `https://old.example.com/docs/start`. The result should be `https://new.example.com/docs/start`. The editor uses the current text for tests, so you can try several URLs before you select **Save Configuration**.

- [Getting started](./docs/guide.md) covers editing, batch tests and troubleshooting.
- [Rule syntax](./docs/configuration.md) covers matching, wildcards and multiple destinations.
- [Examples](./docs/test-cases/index.md) pairs rules with test inputs and expected results.

## Development

Load [`src/`](./src/) as an unpacked extension. Run `npm test` to check both example configurations and the engine utilities. Build and package commands change the version.

See [Contributing](./CONTRIBUTING.md) for setup, tests, documentation and release packaging.

[MIT License](./LICENSE)
