# Rule syntax

<span id="rule-reference"></span><span id="configuration-reference"></span><span id="common-use-cases"></span>To move a single page, try [redirecting one URL](./test-cases/index.md#single-url). To preserve paths across a site, see [domain migration](./test-cases/index.md#migration).

## One rule per line and the #### separator {#syntax}

<span id="one-rule-per-line"></span><span id="rule-format"></span>Four hashes (`####`) separate the match pattern on the left from the destination on the right. This rule moves the app’s entry page from `/start` to `/welcome`.

```text
=https://app.example.com/start####https://app.example.com/welcome
```

- A leading `=` selects exact matching. Other match types use different markers.
- Leave the destination empty to [extract a URL from a link](#extract).
- Put each comment on its own line, starting with `#`. A trailing `#` and any text after it become part of the destination. Blank lines and comments count toward line numbers but do not add rules.
- When you select a mix of rules and comments, toggling comments adds `# ` to each nonblank line. Toggle the same selection again and previously disabled rules stay disabled.

## Choose a match type {#patterns}

<span id="choose-a-match-type"></span><span id="matching-modes"></span>For one specific page, include the scheme, host and path. **Matching ignores case**, even in paths.

| Match type | Pattern | Scope |
| --- | --- | --- |
| [Exact](./test-cases/index.md#single-url) | `=https://app.example.com/start` | The entire URL must fit the pattern. Adding `?page=2` prevents a match. |
| [Prefix](./test-cases/index.md#prefix-match) | `^https://app.example.com/v1/` or `https://app.example.com/v1/*` | The URL starts with the given text. The second form also captures the rest. |
| [Suffix](./test-cases/index.md#suffix-match) | `config.json$` or `*config.json` | The URL ends in `config.json`. A trailing query prevents a match. |
| [Contains](./test-cases/index.md#simple-string-match) | `/legacy/docs/` | The text can occur anywhere in the URL, including the query string. |

<span id="rule-matching-order"></span>If a pattern has several markers, the engine checks for exact, prefix, suffix and contains matching in that order. For example, `=https://old.example.com/*` matches the whole URL and captures the rest in `*`. Across rules, the engine [collects all usable targets](#targets).

<span id="best-practices"></span>Omitting the scheme can broaden a match. For example, `=dev.local` can also match `https://a.dev.local/path`. Use `=https://dev.local/` for the HTTPS home page alone. The final slash at a site root is usually optional. Paths such as `/docs` and `/docs/` remain distinct.

## Rewrite a path with wildcards {#captures}

<span id="rewrite-a-path-with-wildcards"></span><span id="url-template-replacement"></span>In a full URL pattern, each `*` captures text, counting from left to right. Use `{1}` and `{2}` to insert those values into the destination.

```text
=https://old.example.com/*/page/*####https://new.example.com/{1}/view/{2}
```

| Check | Value |
| --- | --- |
| Input | `https://old.example.com/team/page/42?mode=full` |
| First `*` | `{1}` captures `team` |
| Second `*` | `{2}` captures `42?mode=full` |
| Destination | `https://new.example.com/team/view/42?mode=full` |

A capture can be empty or span several path segments. You can reuse a placeholder. An out-of-range placeholder stays in the result. If a target domain omits the scheme, HTTP inputs keep HTTP and other inputs default to HTTPS. Supply a full destination to fix the scheme.

## Extract a destination from a link {#extract}

<span id="extract-a-destination-from-a-link"></span><span id="automatic-url-extraction"></span>Keep the separator and leave the destination empty. The engine reads all text after the match and tries to decode it once. It keeps the raw text if decoding fails and skips the rule if nothing remains.

```text
go.example.com/?target=####
```

A trailing parameter such as `&source=...` stays in the result. Check the full target in **Test draft**, especially the hostname and any extra parameters. [Try these links](./test-cases/index.md#smart-url-extraction).

## How several rules determine a destination {#targets}

<span id="multiple-targets-and-local-files"></span><span id="multiple-results-selection"></span>AutoRedirect checks all rules in order and resolves relative destinations before merging duplicates. From `https://routes.example/start`, both `/finish` and `https://routes.example/finish` count as one target. The first matching line stays visible.

- **No usable target** leaves the original page open. Missing hosts and invalid ports prevent navigation. If only invalid destinations match, the test points to the offending rule. Custom schemes are for simulation only. Usable targets take priority.
- **One usable target** goes through loop and hop checks. Each chain allows up to five automatic redirects. At that point the chain can still finish normally or offer a choice. The extension stops before repeating an address.
- **Several distinct usable targets** open a [choice page](./troubleshooting.md#multiple). Each tab keeps its own choices across page refreshes. Choices expire after 10 minutes or when you change rules, pause redirects or close the tab.

## Which visits trigger a redirect? {#navigation}

Automatic redirects apply to top-level HTTP and HTTPS navigation and permitted local files. Displaying a link alone does not trigger it. The original request may already have been sent. **Visit original once** on a choice or stopped redirect page applies only to an eligible HTTP(S) GET request for that visit in the current tab. AutoRedirect never resubmits form data.

Draft tests display the original input. Starting with the first match, HTTP(S) rules use the address Chrome requests. For example, `/中文#section` matches as `/%E4%B8%AD%E6%96%87`. Web requests omit the fragment, so wildcards cannot capture it. A destination can include a `#fragment`, but changing only the web fragment triggers loop protection. File URL loop checks include the fragment.

## Local files and timestamps {#file-paths}

<span id="local-file-redirection"></span>To limit a rule to local files, include `file:///` as in `=file:///*/demo_local.html`. A filename suffix alone can also match web pages. [See the file examples](./test-cases/index.md#local-file).

For a file URL with one destination, the extension sets or replaces the target’s timestamp parameter `t`, keeping other parameters and the fragment. The draft shows the rule’s original target and uses a test timestamp to match the next rule. Its value changes on a real visit. Choosing between multiple destinations leaves the timestamp unchanged.

<span id="migrate-older-path-rules"></span>
::: details Capture numbers in older path rules

The older rule `=/docs/*.html####https://example.org/{2}` still produces `https://example.org/index` for both `file:///Users/name/docs/index.html` and `https://x.test/docs/index.html`. Here `{1}` also captures just the wildcard, keeping the parent directory and host out of the destination. In `=/docs/*/*.html`, `{2}` and `{3}` refer to the first and second stars.

For `=docs/*.html`, use `{1}` for both web pages and files. For example, `https://x.test/docs/a/docs/b.html` captures `a/docs/b`. The older placeholder `{2}` works only on the web and `{4}` only for files. If a destination uses a placeholder specific to the other scheme, the extension skips that rule for this visit.

A dotted pattern such as `=docs.v1/*.html` matches a directory named `docs.v1` on disk and only the host `docs.v1` on the web. Check the draft test for the available placeholders for each input.

Use an explicit file scheme to avoid ambiguity with multiple stars and to avoid matching web pages. For example, `=file:///*/docs/*.html####https://example.org/{2}` numbers stars strictly from left to right. In that pattern `{1}` includes the parent directories. Reference only the parts you intend to send and check the draft result first.
:::

## Errors and warnings {#diagnostics}

<span id="troubleshooting"></span>Select the error and warning count below the editor, then select a message to jump to its line.

- **Errors** prevent saving. Check for a missing separator, a missing source such as `####example.org`, or a pattern that cannot be parsed. Tests list any invalid lines they skip.
- **Warnings** allow saving. Check for out-of-range placeholders, overly broad patterns, duplicate pairs and extra separators. For `a####b####c`, only `b` is used as the destination.

::: details Comments and punctuation in older rules

You can keep, move or restore headings such as `#### Section 1`, `####Docs` and `#### docs.example.com` from your saved rules or the previous version. New lines such as `####Docs` or `#### https://example.org` trigger a missing-source error. Start new comments with one hash and a space, as in `# Docs`.

Punctuation in a host or path matches literally. For example, `old-domain.com/*` cannot match `old-domainXcom/docs`. The question mark in `=old.example/path?value=foo` is required even though the scheme is omitted. After an upgrade, review rules that depended on regular expression behavior.
:::

[Browse all examples](./test-cases/index.md) · [Troubleshoot redirects](./troubleshooting.md)
