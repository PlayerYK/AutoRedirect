# Troubleshooting

If the page keeps redirecting, turn off **Auto redirect** first. You can still edit, test and save while paused. After making changes, review all saved rules before turning redirects back on.

## Tests pass but pages are not redirecting {#not-working}

Check the top bar first. **Test draft** uses the current editor text. **Auto redirect** uses all saved rules. If you see **11 active** and **Draft (5) · Unsaved** together, real visits still use 11 rules while tests use the five in the editor.

| Status | Next step |
| --- | --- |
| Unsaved draft | Check your test results. Select **Save** while paused or **Save & apply** if redirects are on. |
| Paused · 1 saved | The rule is saved. Real visits still use the original URL. Review your rules and turn on **Auto redirect** when ready. |
| 1 active | One rule is running. Visit your source URL in a new tab and check the final address. |
| Not confirmed | Keep your draft and [check the save status](#confirmation). |

You can also save with `Ctrl+S` (`⌘S` on macOS). If the count is zero, check whether all the rules are commented out. If rules are active, type the full URL including `https://` or `http://` in the address bar so Chrome treats it as an address. Redirects happen when you visit a page. The link text on a page stays the same.

[Check for a missed match](#unmatched) · [Check file permissions](#files) · [Check which visits trigger redirects](./configuration.md#navigation)

## A URL doesn’t match or other pages redirect too {#unmatched}

1. In **Test draft → Single**, paste the original URL and select **Test**. Tests assume HTTPS if you omit the scheme. Include `http://` to test HTTP. Check the host, port, trailing slash and query. `/docs` and `/docs/` can give different results.
2. If an unexpected page redirects, select **Matched line N** to check the rule. Short patterns may also match text in another site’s query. To move only one page, put `=` before its full address, as in `=https://app.example.com/start`.
3. In **Batch**, test a URL that should redirect and another that should stay unchanged. For the domain migration example, **No match** on the second line is the expected result.

Web requests omit the `#fragment` and encode characters such as Chinese text in the path. Matching ignores case. [Compare match types](./configuration.md#patterns).

## I can’t insert a single URL rule {#generator}

Use one full HTTP or HTTPS URL per field without credentials, line breaks or `####`. Remove wildcards (`*`) and fragments (`#`) from the source, and placeholders such as `{1}` from the destination. To keep the paths of several pages, use [domain migration](./test-cases/index.md#migration).

**Redirect a single URL** checks that your current draft can make the redirect in one step. If a line number appears, select **Edit line N** to check for invalid lines, duplicate rules, extra targets or further redirects. Change the destination if it matches the source or differs only by its fragment. After inserting the rule, [test and save it](./guide.md#save).

## Several destinations appear or a choice has expired {#multiple}

Expand **Full address and matching rule** and select a line number to inspect the rule. To keep one destination, comment out any overly broad rules, test again and save. Reordering rules still lets all matches contribute. Duplicate targets appear only once.

Each choice belongs to its tab. Choices expire after 10 minutes or when you change the rules, pause redirects or close the tab. If you see **This choice has expired**, visit the source URL again.

## A redirect loops or hits the limit {#loop}

Pause redirects. In **Single**, check each destination and the line that matched it.

- **Loop** means the next address has already been visited. Look for one rule sending A to B and another sending B back to A. Narrow the match or comment out one rule. Changing only a web page’s `#fragment` can also create a loop.
- **Limit reached** means five automatic redirects have already run and another is needed. Point the source straight to the final destination where possible.

If the stop page offers **Visit original once**, use it to allow this one HTTP(S) GET request in the current tab. AutoRedirect never resubmits POST forms.

::: details Clicking a link also triggers a loop warning

A page script or a link can take a tab back to the original page. The extension allows the first return from within the page. Repeated returns to the same source within 10 seconds of each arrival may trigger loop protection. Try visiting from the address bar. Longer delays or an extension background restart may let scripted loops go undetected. Pause redirects if the loop continues.
:::

## Check file access for local redirects {#files}

1. Open **Help** in the extension to check file URL access.
2. If you need local file redirects, go to **Manage Extensions** in Chrome, open **Details** for AutoRedirect and turn on **Allow access to file URLs**.
3. Paste the real `file:///` URL into **Test draft** and check the path and matching line. Then open the actual file. A successful test only confirms the match.

With one destination, a real file visit adds or updates the timestamp parameter `t`. Choosing between several destinations leaves it unchanged. [Try the file examples](./test-cases/index.md#local-file).

## A save is waiting for confirmation or another window saved changes {#confirmation}

- **The auto redirect setting changed.** Another window changed the switch while you were saving. Your draft is still open and the save stopped. Check the switch before selecting **Save** or **Save & apply** again.
- **Not confirmed** — Keep your draft. Select **Check again** and review the switch and active rule count. **Saved locally** means the write completed but the background process may still be confirming it. Avoid saving again while you wait.
- **Another window saved changes** — Select **Compare**. Minus signs mark the latest saved text and plus signs mark your draft. After **Keep draft**, saving manually will overwrite the newer version. **Load saved rules** discards unsaved changes.
- **Not saved** — Check the [errors and warnings](./configuration.md#diagnostics) below the editor. Fix or comment out invalid lines and try again. If storage is full, copy important text elsewhere first. **Save without backup** also removes any existing backup.

## Restore an earlier version or pause selected rules {#restore}

| Goal | Steps |
| --- | --- |
| Discard unsaved edits | Select **Revert** and confirm to return to the saved text. |
| Undo the last save | Open **Previous**, compare versions and select **Load into draft**. Test again before saving. |
| Pause a few rules | Select only the active rules you want to pause, choose **Comment** or press `Ctrl+/` (`⌘/` on macOS), then save. When resuming, uncomment only the lines you want to use. |
| Clear all rules | Empty the editor and confirm the save. The list stays empty and the switch keeps its setting. |

The extension keeps at most one previous version locally. **Delete backup** removes it permanently and leaves current rules intact. Save or copy any edits you want to keep before closing or refreshing the options page.

## Understand test results {#results}

**Single** and **Batch** run without visiting URLs or changing active rules. Selecting text keeps results intact. Editing a URL makes results stale only for the current mode. Editing rules calls for a fresh test in both modes.

| Result | What to check |
| --- | --- |
| Will redirect to | Check the final URL, matching lines, path and query. |
| No match | The URL stays unchanged. If you expected a redirect, [check the pattern](#unmatched). |
| Choose a target | [Compare the destinations and matching rules](#multiple). |
| Loop | [Find the address about to repeat](#loop). |
| Limit reached | [Check for more than five automatic redirects](#loop). |
| Invalid URL | Select **Edit URL** or **Edit line N** to select the input. Fix it and test again. |
| Error | For an invalid destination, select the matching line and edit the rule. Individual retries are available only when a simulation fails to run. |
| Simulation only | The test can preview the match. The extension won’t open this scheme automatically on a real visit. |

Batch results keep the original input line numbers, skip blank lines and show duplicate URLs separately. Click a row or press `Enter` or `Space` to expand it. Press `Esc` to collapse. Select **Matched line N** to inspect a rule and **Back to result** to continue.

::: details Compare single and batch test screenshots

![A single test showing the destination, matching line and captures](/images/workspace.en.png)

![A batch test with 11 active rules and 5 unsaved draft rules. Line 5 has an edit action.](/images/batch.en.png)
:::

## Copy test logs and report a problem {#logs}

Each test has its own **Test logs**. Choose a log level and use **Copy redacted logs** to hide URLs, credentials and paths. Full logs may contain sensitive data. Review the contents before copying or sharing them.

If you can reproduce the problem, include your Chrome and extension versions, a minimal rule, a test URL and the expected and actual results in [GitHub Issues](https://github.com/PlayerYK/AutoRedirect/issues). Replace real domains, private paths and tokens first.

## Examples are missing after an upgrade {#upgrade}

Saved rules and the switch keep their previous values, including older examples you saved. New versions no longer download rules automatically. If you never saved the examples, reopen them from **Templates** or [Rule examples](./test-cases/index.md). If different URLs match after an upgrade, check [legacy capture numbers](./configuration.md#file-paths) and [punctuation in older rules](./configuration.md#diagnostics).
