# Getting started

Install AutoRedirect from the [Chrome Web Store](https://chromewebstore.google.com/detail/edgiaaakbcjloebnmehbnfiajbhcpbcf). Click the extension icon to open Options. If there is no local configuration, the extension downloads and saves example rules based on your browser language. Review the rules and keep only the ones you need.

## Try a domain migration

Suppose a site moved from `old.example.com` to `new.example.com` and you want to keep paths and query strings. Add this line to the editor and leave it unsaved.

```text
=https://old.example.com/*####https://new.example.com/{1}
```

Open **Test Tool**, select **Batch Test** and paste these two URLs on separate lines.

```text
https://old.example.com/docs/start?lang=zh
https://other.example.com/docs/start
```

Click **Batch Test**. The first URL should resolve to `https://new.example.com/docs/start?lang=zh`. The second should not match this rule. If you see other results, use **Single Test** to inspect the matching rules and logs.

## Save or pause

- Tests use the current editor text without saving it or opening the destination.
- Replace the example domains with yours. After checking the results, click **Save Configuration** or press `Ctrl+S` (`⌘S` on macOS).
- Select one or more lines, press `Ctrl+/` (`⌘/` on macOS) to toggle comments, then save. Use the switch at the top of Options to pause all automatic redirects.
- An empty configuration can cause the extension to reload the examples. To keep a configuration with no active rules, save a single comment line.

## Troubleshooting {#troubleshooting}

| Symptom | What to check |
| --- | --- |
| Chrome searches for the address | Try a complete URL starting with `https://` or `http://`. |
| Other pages redirect too | A short pattern may also match a path or query. For one specific page, use `=` and the complete URL. |
| Several destinations appear | Inspect the matched rules on the choice page. Comment out broad rules. Changing the order still leaves them active. |
| A local file stays open | Enable **Allow access to file URLs** in Chrome's extension details and check the file path. |
| A page redirects repeatedly | Pause automatic redirects. Use Single Test to see whether a destination matches another rule in the chain. |

To [report an issue](https://github.com/PlayerYK/AutoRedirect/issues), include your Chrome and extension versions, a minimal rule, the input URL, and the expected and actual results. Remove private paths and tokens first.

See the [rule reference](./configuration.md) and [worked examples](./test-cases/index.md).
