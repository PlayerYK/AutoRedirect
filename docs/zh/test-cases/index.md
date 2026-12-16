# 规则示例

每次试一组。把规则粘贴到编辑器，把测试网址粘贴到「测试草稿 → 批量」，然后点「批量测试」。模拟不会访问网页，也无需保存。

下方结果假设只有这一组规则。已有其他规则时，展开结果检查命中行。试完请移除不需要的示例，再决定是否保存。

## 只改一个网址 {#single-url}

在「模板 → 只改一个网址」里填写原网址和目标网址，核对预览后点「插入到草稿」。也可直接复制下面这条规则，把应用入口从 `/start` 改到 `/welcome`。

```text
=https://app.example.com/start####https://app.example.com/welcome
```

```text
https://app.example.com/start
https://app.example.com/start?mode=preview
```

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://app.example.com/welcome` |
| 2 | 未命中，保持原址 |

`=` 后的完整网址要连同查询参数一起匹配，忽略大小写。第二个网址多了查询参数，所以保持原址。[无法插入规则？](../troubleshooting.md#generator)

## 域名迁移，保留路径和查询参数 {#migration}

与工作台「域名迁移」模板相同。将 `old.example.com` 改为 `new.example.com`，保留路径和查询参数。

```text
=https://old.example.com/*####https://new.example.com/{1}
```

```text
https://old.example.com/docs/start?lang=zh
https://other.example.com/docs/start
```

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://new.example.com/docs/start?lang=zh` |
| 2 | 未命中，保持原址 |

这里 `*` 捕获 `docs/start?lang=zh`，`{1}` 把它放回新网址。要自用，先换掉两个域名和测试网址，再按[快速上手](../guide.md#save)验证。

## 切换测试环境 {#environment}

在「模板」里选择「切换环境」也能插入这条规则。访问应用的任一 HTTPS 页面时，打开测试站上的相同路径。

```text
=https://app.example.com/*####https://staging.example.com/{1}
```

```text
https://app.example.com/reports
https://other.example.com/reports
```

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://staging.example.com/reports` |
| 2 | 未命中，保持原址 |

它也会匹配第一个示例的 `/start`。只需要换一个页面时，用[单页规则](#single-url)。

## 跳过中转页，提取目标网址 {#smart-url-extraction}

目标留空，扩展就会尝试解码匹配文字后面的内容。第一条是「中转链接」模板。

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

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://example.org/help` |
| 2 | 未命中，保持原址 |
| 3 | `https://example.com/docs` |
| 4 | `https://example.com/page?id=123` |
| 5 | 未命中，保持原址 |

只解码一次，末尾其他参数也会带到目标。启用前在草稿中核对完整网址，尤其是目标主机。[了解提取范围](../configuration.md#extract)

## 用模板重写路径 {#template-replace}

每个 `*` 捕获一段内容。`{1}` 和 `{2}` 按从左到右的顺序引用这些内容，也可以多次使用同一个编号。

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

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://new-domain.com/path/to/page` |
| 2 | `https://new-domain.com/docs?lang=zh` |
| 3 | 未命中，保持原址 |
| 4 | `https://newsite.com/user/newpage/settings` |
| 5 | `https://newuser.com/alice/dashboard/alice` |

前两行输入沿用 HTTPS。第一条规则以 `*` 结尾，只匹配开头，所以第三个网址的查询参数里即使有旧域名，也不会改写。[查看捕获编号](../configuration.md#captures)

## 把本地文件映射到网页 {#local-file}

测试草稿只检查网址，文件可以不存在。要验证真实文件，请先检查[文件权限](../troubleshooting.md#files)。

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

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://www.example.com/full/` |
| 2 | `https://production.example.com/index` |
| 3 | `https://www.example.com/options/` |
| 4 | `https://www.example.com/demo/` |
| 5 | 未命中，保持原址 |

仅限本地文件时，像前两条一样写出 `file:///`。后两条匹配后缀，也可能命中网页。实际访问文件且只有一个目标时，扩展会添加或更新[时间戳参数 `t`](../configuration.md#file-paths)。

## 为一个网址提供多个目标 {#multiple-results}

将同一来源分别指向多个目标。扩展按规则顺序列出不同地址，实际访问时会在当前标签页打开选择页。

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

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | 待选择，提供 Google、Bing 和 Yahoo |
| 2 | 待选择，提供 Google、Bing 和 Yahoo |
| 3 | 未命中，保持原址 |

展开「完整网址与命中规则」可查看来源。这里只写了 `=search.local`，带路径或子域名的网址也可能命中。[排查意外的多结果](../troubleshooting.md#multiple)

## 只匹配本地端口的首页 {#exact-match}

精确匹配 `localhost:3000` 的 HTTP 和 HTTPS 首页。根路径末尾的 `/` 可以省略。

```text
=localhost:3000####https://www.example.com
```

```text
http://localhost:3000/
http://localhost:3000/extra
http://localhost:3001/
```

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://www.example.com` |
| 2 | 未命中，保持原址 |
| 3 | 未命中，保持原址 |

加上路径或更换端口都会让这条规则失效。只想匹配 HTTP 时，把来源写成 `=http://localhost:3000/`。

## 按网址前缀分流 {#prefix-match}

在开头写 `^` 或末尾写 `*`。第二条规则用 `{1}` 保留 API 路径，其余三条跳到固定地址。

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

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://development.example.com` |
| 2 | `https://api.example.com/v1/users` |
| 3 | `https://development.example.com` |
| 4 | `https://staging.example.com` |
| 5 | 未命中，保持原址 |

`^localhost:8` 也能匹配 `8000` 等端口。要限制到一个主机和端口，可写 `^http://localhost:8080/`。

## 匹配网址中包含的文字 {#simple-string-match}

第一条使用包含匹配。无论 `corp-hr` 出现在主机名、路径还是查询参数里，都会命中。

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

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://hr.company.com` |
| 2 | `https://hr.company.com` |
| 3 | `https://web.myapp.com/`（仅模拟） |
| 4 | 未命中，保持原址 |

第三个输入使用自定义协议，只能模拟。扩展监听 HTTP、HTTPS 和已获授权的本地文件网址。[查看实际跳转范围](../configuration.md#navigation)

## 按文件名或网址后缀匹配 {#suffix-match}

用 `*` 开头或用 `$` 结尾。文件名后面出现查询参数或其他文字时，网址的后缀就变了。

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

| 输入行号 | 预期结果 |
| --- | --- |
| 1 | `https://production.example.com` |
| 2 | `https://config.example.com` |
| 3 | 未命中，保持原址 |
| 4 | 未命中，保持原址 |

后缀匹配可以跨站点生效。只想处理一个站点时，使用[完整网址模式](../configuration.md#patterns)。

---

[语法参考](../configuration.md) · [排查问题](../troubleshooting.md) · [旧版示例文本](https://playeryk.github.io/AutoRedirect/example_config.zh-CN.txt)
