# 规则示例

打开选项页，每次试一组规则。在「测试工具」中输入表中的网址，或切换到「批量测试」，每行粘贴一个网址。测试使用编辑器里的当前内容，无需保存，也不会访问这些网址。完整语法见[配置参考](../configuration.md)。

## 精确匹配本地端口 {#exact-match}

这条以 `=` 开头的规则允许根地址带上或省略末尾的 `/`。添加路径或更换端口后就不会匹配。

```text
=localhost:3000####https://www.example.com
```

| 测试输入 | 预期结果 |
| --- | --- |
| `http://localhost:3000/` | `https://www.example.com` |
| `http://localhost:3000/extra` | 不跳转 |
| `http://localhost:3001/` | 不跳转 |

## 开头匹配 {#prefix-match}

开头加 `^` 或末尾加 `*` 都能进行开头匹配。API 规则用 `{1}` 保留路径，其余三条都跳到固定地址。

```text
^dev.localhost####https://development.example.com
^api.localhost/*####https://api.example.com/{1}
^localhost:8####https://development.example.com
staging.internal*####https://staging.example.com
```

| 测试输入 | 预期结果 |
| --- | --- |
| `https://dev.localhost/docs` | `https://development.example.com` |
| `https://api.localhost/v1/users` | `https://api.example.com/v1/users` |
| `http://localhost:8080` | `https://development.example.com` |
| `https://staging.internal.example.com` | `https://staging.example.com` |

## 包含匹配 {#simple-string-match}

第一条规则也会匹配查询参数里的 `corp-hr`。测试工具能把 `myapp://` 当作文本匹配，扩展实际只监听 HTTP、HTTPS 和本地文件网址。

```text
corp-hr####https://hr.company.com
myapp://####https://web.myapp.com/
```

| 测试输入 | 预期结果 |
| --- | --- |
| `https://corp-hr.internal.com` | `https://hr.company.com` |
| `https://example.com/?q=corp-hr` | `https://hr.company.com` |
| `myapp://dashboard` | `https://web.myapp.com/` |

## 模板替换 {#template-replace}

每个 `*` 捕获一段内容。用 `{1}` 引用第一段，`{2}` 引用第二段。同一个占位符可以重复使用。

```text
old-domain.com/*####new-domain.com/{1}
example.com/*/page/*####https://newsite.com/{1}/newpage/{2}
user.com/profile/*####newuser.com/{1}/dashboard/{1}
```

| 测试输入 | 预期结果 |
| --- | --- |
| `https://old-domain.com/path/to/page` | `https://new-domain.com/path/to/page` |
| `http://example.com/user/page/settings` | `https://newsite.com/user/newpage/settings` |
| `https://user.com/profile/alice` | `https://newuser.com/alice/dashboard/alice` |

## 提取编码的网址 {#smart-url-extraction}

将 `####` 后的目标留空，引擎会尝试解码匹配内容之后的整段文本，包括后续参数。剩余文本为空时不会跳转。

```text
link.zhihu.com/?target=####
weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=####
```

| 测试输入 | 预期结果 |
| --- | --- |
| `https://link.zhihu.com/?target=https%3A%2F%2Fexample.com%2Fdocs` | `https://example.com/docs` |
| `https://weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=https%3A%2F%2Fexample.com%2Fpage%3Fid%3D123` | `https://example.com/page?id=123` |
| `https://link.zhihu.com/?target=` | 不跳转 |

## 本地文件映射 {#local-file}

测试工具只检查路径，文件可以不存在。要在标签页里验证，请在扩展详情页开启「允许访问文件网址」，然后打开实际文件。若只有一个目标，扩展会在目标网址中加入时间戳参数 `t`。

```text
=file:///Downloads/full/test_local.html####https://www.example.com/full/
=file:///Users/*/dev/*/pickone/*.html####https://production.example.com/{3}
*ChromeStore/localfile/*.html$####https://www.example.com/{2}/
*demo_local.html$####https://www.example.com/demo/
```

| 测试输入 | 预期结果 |
| --- | --- |
| `file:///Downloads/full/test_local.html` | `https://www.example.com/full/` |
| `file:///Users/alice/dev/webapp/pickone/index.html` | `https://production.example.com/index` |
| `file:///work/ChromeStore/localfile/options.html` | `https://www.example.com/options/` |
| `file:///tmp/demo_local.html` | `https://www.example.com/demo/` |

最后两条按网址结尾匹配，也会命中相同后缀的网页。要限定本地文件，请像前两条那样写出完整的 `file:///` 前缀。

## 多结果选择 {#multiple-results}

测试工具按规则顺序列出不同的目标，重复地址只显示一次。实际访问时，扩展会打开选择页。`=search.local` 只写了域名，带路径或子域名的网址也可能匹配。

```text
=search.local####https://www.google.com
=search.local####https://www.bing.com
=search.local####https://www.yahoo.com
^search.localhost####https://www.google.com
^search.localhost####https://www.bing.com
^search.localhost####https://www.yahoo.com
```

| 测试输入 | 预期结果 |
| --- | --- |
| `http://search.local/` | 可选 Google、Bing、Yahoo |
| `http://search.localhost/query` | 可选 Google、Bing、Yahoo |
| `https://research.com/search-results` | 不跳转 |

## 结尾匹配 {#suffix-match}

在模式开头加 `*` 或末尾加 `$`。如果 `config.json` 后面跟着查询参数，网址的结尾也会改变。

```text
*.localprod####https://production.example.com
*config.json$####https://config.example.com
```

| 测试输入 | 预期结果 |
| --- | --- |
| `http://test.localprod` | `https://production.example.com` |
| `https://cdn.example.com/app-config.json` | `https://config.example.com` |
| `https://cdn.example.com/app-config.json?v=2` | 不跳转 |
| `https://cdn.example.com/config.json.backup` | 不跳转 |
