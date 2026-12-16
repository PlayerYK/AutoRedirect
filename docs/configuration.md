# Rule reference

## One rule per line

```text
# Send only the local service's home page to the test site
=localhost:3000####https://www.example.com
```

Use one `####` between the pattern and the destination. Blank lines and lines starting with `#` after leading whitespace are ignored. Put each comment on its own line. A trailing `#` and any text after it become part of the destination.

## Choose a match type

| Type | Pattern | When it matches |
| --- | --- | --- |
| Exact | `=https://app.example.com/start` | The whole URL matches the pattern. Adding `?page=2` prevents a match. |
| Prefix | `^https://app.example.com/v1/` or `https://app.example.com/v1/*` | The URL starts with the given text. The second form also captures the rest. |
| Suffix | `config.json$` or `*config.json` | The URL ends in `config.json`. A query string after it prevents a match. |
| Contains | `/legacy/docs/` | The text occurs anywhere in the URL, including the query string. |

If a pattern has several markers, the engine checks for a leading `=` first, then prefix markers, then suffix markers. Other patterns use contains matching. Matching ignores case, even in paths.

**Include the scheme and path to restrict a rule to one site.** For example, `=dev.local` can also match `https://a.dev.local/path`. Use `=https://dev.local/` for the HTTPS home page alone. The trailing slash at the site root is generally optional. Paths such as `/docs` and `/docs/` remain distinct.

## Rewrite a path with wildcards

```text
=https://old.example.com/*/page/*####https://new.example.com/{1}/view/{2}
```

The input `https://old.example.com/team/page/42?mode=full` becomes `https://new.example.com/team/view/42?mode=full`.

- In this fully qualified pattern, the two `*` wildcards capture `team` and `42?mode=full` from left to right. A capture can be empty or span several path segments.
- You can reuse a placeholder. Reference only existing captures, since an out-of-range placeholder stays in the result.
- If the destination is a domain and path without a scheme, HTTP inputs keep HTTP. Other inputs default to HTTPS. Write a complete destination to fix the scheme.

## Extract a destination from a link

```text
link.zhihu.com/?target=####
```

Keep the separator and leave the destination empty. The engine takes everything after the matching text and attempts to decode it once. It keeps the raw text if decoding fails and skips the rule if nothing remains. A trailing parameter such as `&source=...` stays in the result. Check the full destination in Test Tool.

## Multiple targets and local files

- The extension checks every rule in order and removes identical destination strings. It redirects directly to a single result or opens a choice page for several distinct results.
- Automatic redirects apply to HTTP and HTTPS page navigations and permitted local files. The test tool can match custom scheme strings, but the background worker does not listen for those navigations.
- To limit a rule to local files, include `file:///`, as in `=file:///*/demo_local.html`. A filename suffix alone can also match web pages. For a single local file result, the extension sets a timestamp parameter `t` on the destination. Test Tool displays the result before this step.

[See eight worked examples](./test-cases/index.md) · [Troubleshoot redirects](./guide.md#troubleshooting)
