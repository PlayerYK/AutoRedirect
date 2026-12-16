# Rule examples

Try one group at a time. Paste the rules into **Rules** and the test URLs into **Test draft → Batch**, then select **Run batch**. Tests run without saving or opening the URLs.

The results below assume this is the only group in the editor. If you already have rules, expand a result to check which lines matched. Remove any examples you don’t need before saving.

## Redirect a single URL {#single-url}

In **Templates → Redirect a single URL**, enter the source and destination URLs, check the preview and select **Insert into draft**. Or copy this rule to move the app’s entry page from `/start` to `/welcome`.

```text
=https://app.example.com/start####https://app.example.com/welcome
```

```text
https://app.example.com/start
https://app.example.com/start?mode=preview
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://app.example.com/welcome` |
| 2 | No match, URL unchanged |

The full URL after `=` must match, including any query. Matching ignores case. The extra query in the second URL prevents a match. [Can’t insert a rule?](../troubleshooting.md#generator)

## Move a domain and keep its paths {#migration}

This is the **Domain migration** template in the extension. It changes `old.example.com` to `new.example.com` and keeps paths and queries.

```text
=https://old.example.com/*####https://new.example.com/{1}
```

```text
https://old.example.com/docs/start?lang=zh
https://other.example.com/docs/start
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://new.example.com/docs/start?lang=zh` |
| 2 | No match, URL unchanged |

Here `*` captures `docs/start?lang=zh` and `{1}` inserts it into the new URL. Replace both domains and the test inputs with yours before [saving and checking the result](../guide.md#save).

## Switch to a staging site {#environment}

Select **Switch environments** under **Templates** to insert this rule. It maps the app’s HTTPS pages to the same paths on staging.

```text
=https://app.example.com/*####https://staging.example.com/{1}
```

```text
https://app.example.com/reports
https://other.example.com/reports
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://staging.example.com/reports` |
| 2 | No match, URL unchanged |

This rule also matches `/start` from the first example. Use the [single-page rule](#single-url) to move just one page.

## Extract the destination from a link {#smart-url-extraction}

Leave the target empty to decode the text after the match. The first rule is the **Unwrap a link** template.

```text
go.example.com/?target=####
link.zhihu.com/?target=####
weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=####
```

```text
https://go.example.com/?target=https%3A%2F%2Fexample.org%2Fhelp
https://go.example.com/about
https://link.zhihu.com/?target=https%3A%2F%2Fexample.com%2Fdocs
https://weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=https%3A%2F%2Fexample.com%2Fpage%3Fid%3D123
https://link.zhihu.com/?target=
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://example.org/help` |
| 2 | No match, URL unchanged |
| 3 | `https://example.com/docs` |
| 4 | `https://example.com/page?id=123` |
| 5 | No match, URL unchanged |

Decoding runs once and includes any trailing parameters. Check the full destination, especially its hostname, before enabling. [See what gets extracted](../configuration.md#extract).

## Rewrite a path with a template {#template-replace}

Each `*` captures text. Use `{1}` and `{2}` to insert those values from left to right. Repeat a placeholder to reuse a value.

```text
old-domain.com/*####new-domain.com/{1}
example.com/*/page/*####https://newsite.com/{1}/newpage/{2}
user.com/profile/*####newuser.com/{1}/dashboard/{1}
```

```text
https://old-domain.com/path/to/page
https://old-domain.com/docs?lang=zh
https://search.example.org/?q=https://old-domain.com/docs
http://example.com/user/page/settings
https://user.com/profile/alice
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://new-domain.com/path/to/page` |
| 2 | `https://new-domain.com/docs?lang=zh` |
| 3 | No match, URL unchanged |
| 4 | `https://newsite.com/user/newpage/settings` |
| 5 | `https://newuser.com/alice/dashboard/alice` |

The first two inputs keep HTTPS. The trailing `*` makes the first rule a prefix match, so the old domain inside the third input’s query stays untouched. [Check capture numbers](../configuration.md#captures).

## Map a local file to a web page {#local-file}

Draft tests check the URL even when the file does not exist. To try a real file, [check file access](../troubleshooting.md#files) first.

```text
=file:///Downloads/full/test_local.html####https://www.example.com/full/
=file:///Users/*/dev/*/pickone/*.html####https://production.example.com/{3}
*ChromeStore/localfile/*.html$####https://www.example.com/{2}/
*demo_local.html$####https://www.example.com/demo/
```

```text
file:///Downloads/full/test_local.html
file:///Users/alice/dev/webapp/pickone/index.html
file:///work/ChromeStore/localfile/options.html
file:///tmp/demo_local.html
file:///tmp/demo_local.txt
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://www.example.com/full/` |
| 2 | `https://production.example.com/index` |
| 3 | `https://www.example.com/options/` |
| 4 | `https://www.example.com/demo/` |
| 5 | No match, URL unchanged |

Use `file:///` as in the first two rules to limit matching to files. The other two match suffixes on web URLs too. A real file visit with one destination adds or updates the [timestamp parameter `t`](../configuration.md#file-paths).

## Offer several destinations for one URL {#multiple-results}

Give the same source several targets. The test lists distinct destinations in rule order. Visiting the URL opens a choice in the current tab.

```text
=search.local####https://www.google.com
=search.local####https://www.bing.com
=search.local####https://www.yahoo.com
^search.localhost####https://www.google.com
^search.localhost####https://www.bing.com
^search.localhost####https://www.yahoo.com
```

```text
http://search.local/
http://search.localhost/query
https://research.com/search-results
```

| Input line | Expected result |
| --- | --- |
| 1 | Choose between Google, Bing and Yahoo |
| 2 | Choose between Google, Bing and Yahoo |
| 3 | No match, URL unchanged |

Expand **Full address and matching rule** to inspect each option. The bare domain `=search.local` can also match paths and subdomains. [Troubleshoot unexpected choices](../troubleshooting.md#multiple).

## Match the home page on a local port {#exact-match}

Match the HTTP and HTTPS home pages on `localhost:3000`. The trailing `/` at the root is optional.

```text
=localhost:3000####https://www.example.com
```

```text
http://localhost:3000/
http://localhost:3000/extra
http://localhost:3001/
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://www.example.com` |
| 2 | No match, URL unchanged |
| 3 | No match, URL unchanged |

Adding a path or changing the port prevents a match. Use `=http://localhost:3000/` to restrict the rule to HTTP.

## Route requests by URL prefix {#prefix-match}

Use a leading `^` or a trailing `*`. The second rule keeps the API path with `{1}`. The other three have fixed targets.

```text
^dev.localhost####https://development.example.com
^api.localhost/*####https://api.example.com/{1}
^localhost:8####https://development.example.com
staging.internal*####https://staging.example.com
```

```text
https://dev.localhost/docs
https://api.localhost/v1/users
http://localhost:8080
https://staging.internal.example.com
http://localhost:9000/
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://development.example.com` |
| 2 | `https://api.example.com/v1/users` |
| 3 | `https://development.example.com` |
| 4 | `https://staging.example.com` |
| 5 | No match, URL unchanged |

`^localhost:8` also matches ports such as `8000`. Use `^http://localhost:8080/` to pin the scheme, host and port.

## Find text anywhere in a URL {#simple-string-match}

The first rule matches URLs containing `corp-hr` in the host, path or query string.

```text
corp-hr####https://hr.company.com
myapp://####https://web.myapp.com/
```

```text
https://corp-hr.internal.com
https://example.com/?q=corp-hr
myapp://dashboard
https://example.com/?q=hr
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://hr.company.com` |
| 2 | `https://hr.company.com` |
| 3 | `https://web.myapp.com/` (simulation only) |
| 4 | No match, URL unchanged |

The third input uses a custom scheme and works only in simulations. AutoRedirect watches HTTP, HTTPS and permitted file URLs. [Check which visits trigger redirects](../configuration.md#navigation).

## Match a file name or URL suffix {#suffix-match}

Start with `*` or end with `$`. Query parameters or text after the file name change the suffix.

```text
*.localprod####https://production.example.com
*config.json$####https://config.example.com
```

```text
http://test.localprod
https://cdn.example.com/app-config.json
https://cdn.example.com/app-config.json?v=2
https://cdn.example.com/config.json.backup
```

| Input line | Expected result |
| --- | --- |
| 1 | `https://production.example.com` |
| 2 | `https://config.example.com` |
| 3 | No match, URL unchanged |
| 4 | No match, URL unchanged |

A suffix can match across sites. Use a [full URL pattern](../configuration.md#patterns) to restrict a rule to one site.

---

[Rule syntax](../configuration.md) · [Troubleshooting](../troubleshooting.md) · [Legacy example file](https://playeryk.github.io/AutoRedirect/example_config.en.txt)
