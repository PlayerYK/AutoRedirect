# Rule examples

In Options, try one block of rules at a time. Enter a URL from the table in **Test Tool** or paste one URL per line in **Batch Test**. Tests use the current editor text without saving it or visiting the URLs. See [Rule syntax](../configuration.md) for the full reference.

## Match a local port exactly {#exact-match}

The `=` rule here matches the root URL with or without a trailing slash. Adding a path or changing the port prevents a match.

```text
=localhost:3000####https://www.example.com
```

| Test URL | Expected result |
| --- | --- |
| `http://localhost:3000/` | `https://www.example.com` |
| `http://localhost:3000/extra` | No redirect |
| `http://localhost:3001/` | No redirect |

## Match a prefix {#prefix-match}

Use `^` at the start or `*` at the end. The API rule copies the rest of the path with `{1}`. The other rules use fixed destinations.

```text
^dev.localhost####https://development.example.com
^api.localhost/*####https://api.example.com/{1}
^localhost:8####https://development.example.com
staging.internal*####https://staging.example.com
```

| Test URL | Expected result |
| --- | --- |
| `https://dev.localhost/docs` | `https://development.example.com` |
| `https://api.localhost/v1/users` | `https://api.example.com/v1/users` |
| `http://localhost:8080` | `https://development.example.com` |
| `https://staging.internal.example.com` | `https://staging.example.com` |

## Find text anywhere in a URL {#simple-string-match}

The first rule also matches `corp-hr` in a query string. The test tool can evaluate `myapp://` as text, but the extension only watches HTTP, HTTPS and local file URLs.

```text
corp-hr####https://hr.company.com
myapp://####https://web.myapp.com/
```

| Test URL | Expected result |
| --- | --- |
| `https://corp-hr.internal.com` | `https://hr.company.com` |
| `https://example.com/?q=corp-hr` | `https://hr.company.com` |
| `myapp://dashboard` | `https://web.myapp.com/` |

## Rewrite a path {#template-replace}

Each `*` captures a part of the URL. Use `{1}` for the first capture, `{2}` for the second, or repeat a placeholder to reuse a value.

```text
old-domain.com/*####new-domain.com/{1}
example.com/*/page/*####https://newsite.com/{1}/newpage/{2}
user.com/profile/*####newuser.com/{1}/dashboard/{1}
```

| Test URL | Expected result |
| --- | --- |
| `https://old-domain.com/path/to/page` | `https://new-domain.com/path/to/page` |
| `http://example.com/user/page/settings` | `https://newsite.com/user/newpage/settings` |
| `https://user.com/profile/alice` | `https://newuser.com/alice/dashboard/alice` |

## Extract an encoded URL {#smart-url-extraction}

Leave the destination empty after `####`. The engine tries to decode everything after the matched text, including any extra parameters. An empty remainder produces no destination.

```text
link.zhihu.com/?target=####
weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=####
```

| Test URL | Expected result |
| --- | --- |
| `https://link.zhihu.com/?target=https%3A%2F%2Fexample.com%2Fdocs` | `https://example.com/docs` |
| `https://weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=https%3A%2F%2Fexample.com%2Fpage%3Fid%3D123` | `https://example.com/page?id=123` |
| `https://link.zhihu.com/?target=` | No redirect |

## Map local files to web pages {#local-file}

The test tool accepts file paths even if the files do not exist. To test in a tab, enable file URL access in the extension details and open a real file. For a single destination, the extension adds a timestamp in the `t` query parameter.

```text
=file:///Downloads/full/test_local.html####https://www.example.com/full/
=file:///Users/*/dev/*/pickone/*.html####https://production.example.com/{3}
*ChromeStore/localfile/*.html$####https://www.example.com/{2}/
*demo_local.html$####https://www.example.com/demo/
```

| Test URL | Expected result |
| --- | --- |
| `file:///Downloads/full/test_local.html` | `https://www.example.com/full/` |
| `file:///Users/alice/dev/webapp/pickone/index.html` | `https://production.example.com/index` |
| `file:///work/ChromeStore/localfile/options.html` | `https://www.example.com/options/` |
| `file:///tmp/demo_local.html` | `https://www.example.com/demo/` |

The last two rules also match web URLs with the same suffix. To limit a rule to local files, include `file:///` as in the first two rules.

## Offer multiple destinations {#multiple-results}

The test tool lists each distinct destination once, in rule order. During navigation, the extension opens a page where you can choose one. The bare domain in `=search.local` can also match paths and subdomains.

```text
=search.local####https://www.google.com
=search.local####https://www.bing.com
=search.local####https://www.yahoo.com
^search.localhost####https://www.google.com
^search.localhost####https://www.bing.com
^search.localhost####https://www.yahoo.com
```

| Test URL | Expected result |
| --- | --- |
| `http://search.local/` | Google, Bing and Yahoo as choices |
| `http://search.localhost/query` | Google, Bing and Yahoo as choices |
| `https://research.com/search-results` | No redirect |

## Match a suffix {#suffix-match}

Start the pattern with `*` or end it with `$`. A query string after `config.json` changes the end of the URL.

```text
*.localprod####https://production.example.com
*config.json$####https://config.example.com
```

| Test URL | Expected result |
| --- | --- |
| `http://test.localprod` | `https://production.example.com` |
| `https://cdn.example.com/app-config.json` | `https://config.example.com` |
| `https://cdn.example.com/app-config.json?v=2` | No redirect |
| `https://cdn.example.com/config.json.backup` | No redirect |
