# 语法参考

<span id="配置参考"></span><span id="常见使用场景"></span>想给某个网址换个去处？先试[只改一个网址](./test-cases/index.md#single-url)。如果需要保留整个站点的路径，请看[域名迁移](./test-cases/index.md#migration)。

## 每行一条规则与分隔符 {#syntax}

<span id="每行一条规则"></span><span id="规则格式"></span>用四个井号 `####` 把左边的匹配模式和右边的目标网址分开。下面这条规则把应用的入口从 `/start` 改到 `/welcome`。

```text
=https://app.example.com/start####https://app.example.com/welcome
```

- `=` 指定精确匹配。其他匹配方式有自己的写法。
- 目标可以留空，用于[提取中转链接中的网址](#extract)。
- 用 `#` 开头单独写一行注释。写在目标后面的 `#` 和文字会成为网址的一部分。空行和注释都算行号，不算规则数。
- 同时选中规则和注释时，切换注释会给每个非空行加一层 `# `。对同一选区再切换一次，原先停用的规则仍然停用。

## 选择匹配方式 {#patterns}

<span id="选择匹配方式"></span><span id="匹配模式说明"></span>要限制到一个网页，请写完整协议、主机和路径。**匹配忽略大小写**，包括路径。

| 场景 | 匹配模式 | 边界 |
| --- | --- | --- |
| [精确匹配](./test-cases/index.md#single-url) | `=https://app.example.com/start` | 完整网址符合模式才命中。加上 `?page=2` 后不再命中。 |
| [前缀匹配](./test-cases/index.md#prefix-match) | `^https://app.example.com/v1/` 或 `https://app.example.com/v1/*` | 从开头匹配。后一种写法还能捕获剩余部分。 |
| [后缀匹配](./test-cases/index.md#suffix-match) | `config.json$` 或 `*config.json` | 网址以 `config.json` 结尾。加上查询参数后不命中。 |
| [包含匹配](./test-cases/index.md#simple-string-match) | `/legacy/docs/` | 网址的任意位置都能命中，包括查询参数。 |

<span id="规则匹配顺序"></span>一个模式含多种标记时，按精确、前缀、后缀、包含的顺序确定类型。例如 `=https://old.example.com/*` 要求整个网址符合模式，`*` 可以捕获后续内容。不同规则之间仍会[收集全部可用目标](#targets)。

<span id="最佳实践建议"></span>省略协议可能扩大匹配范围。例如 `=dev.local` 也能命中 `https://a.dev.local/path`。只匹配 HTTPS 首页时，用 `=https://dev.local/`。根网址最后的斜杠通常可以省略，但 `/docs` 和 `/docs/` 是两个不同的路径。

## 用通配符改写路径 {#captures}

<span id="用通配符改写路径"></span><span id="url模板替换功能"></span>在完整网址中，每个 `*` 从左到右依次捕获一段内容。用 `{1}` 和 `{2}` 把它们放到目标网址中。

```text
=https://old.example.com/*/page/*####https://new.example.com/{1}/view/{2}
```

| 核对项 | 内容 |
| --- | --- |
| 输入 | `https://old.example.com/team/page/42?mode=full` |
| 第一个 `*` | `{1}` 取到 `team` |
| 第二个 `*` | `{2}` 取到 `42?mode=full` |
| 目标 | `https://new.example.com/team/view/42?mode=full` |

捕获内容可以为空，也可以跨越多个路径段。同一占位符可以重复使用，越界的编号会原样保留。目标省略协议时，HTTP 来源沿用 HTTP，其他来源默认用 HTTPS。要固定协议，请写完整目标网址。

## 从中转链接提取网址 {#extract}

<span id="从中转链接提取网址"></span><span id="url提取功能"></span>保留分隔符，目标留空。扩展会读取匹配文字后的整段内容，尝试解码一次。解码失败时保留原文，剩余内容为空时跳过这条规则。

```text
go.example.com/?target=####
```

如果目标后还有 `&source=...`，它也会被保留。请在「测试草稿」中核对完整目标，尤其是主机和多余参数。[试一组中转链接](./test-cases/index.md#smart-url-extraction)

## 多条规则如何决定目标 {#targets}

<span id="多个目标与本地文件"></span><span id="多结果选择"></span>扩展按配置顺序检查全部规则，先解析相对地址，再合并相同目标。例如从 `https://routes.example/start` 出发，`/finish` 和 `https://routes.example/finish` 只算一个目标，保留第一条命中行。

- **没有可用目标**时停在原页。主机缺失或端口无效会阻止跳转，只有无效目标时测试会指出规则行。自定义协议只供模拟，和可用目标同时命中时优先使用可用目标。
- **一个可用目标**会先检查循环和跳转次数。每条链最多执行 5 次自动跳转。到达上限后仍可正常结束或提供多个选项，即将重复访问已有地址时会停止。
- **多个不同的可用目标**会打开[选择页](./troubleshooting.md#multiple)。每个标签页独立保存候选，刷新本页仍可选择。候选最多保留 10 分钟，更换规则版本、暂停或关闭标签页会使旧选择失效。

## 哪些访问会实际跳转 {#navigation}

自动跳转处理 HTTP 和 HTTPS 顶层页面导航，以及已获访问权限的本地文件。在网页中显示链接不会触发跳转。原网址的请求可能已经发出。选择页或停止页上的「仅本次访问原址」仅对符合条件的 HTTP(S) GET 请求有效，只放行当前标签页的这一次访问，不重放表单提交。

草稿保留原始输入供核对。HTTP(S) 从第一次匹配起就使用浏览器实际请求的地址，例如 `/中文#目录` 会按 `/%E4%B8%AD%E6%96%87` 匹配。网页请求不含 `#片段`，通配符也不会捕获它。目标可以带片段，但只更改网页片段会触发循环保护。本地文件的片段参与循环判断。

## 本地文件与时间戳 {#file-paths}

<span id="本地文件重定向说明"></span>要限定本地文件，请写出 `file:///`，例如 `=file:///*/demo_local.html`。仅写文件名后缀时，也可能命中网页。[查看文件映射示例](./test-cases/index.md#local-file)

文件只有一个目标时，实际跳转会在目标网址中添加或更新时间戳参数 `t`，保留其他参数和片段。草稿显示规则生成的原目标，后续匹配使用模拟时间戳。实际访问时数值会变化。多目标选择不加时间戳。

<span id="迁移旧路径规则"></span>
::: details 旧路径规则中的捕获编号

旧规则 `=/docs/*.html####https://example.org/{2}` 对 `file:///Users/name/docs/index.html` 和 `https://x.test/docs/index.html` 都得到 `https://example.org/index`。这里 `{1}` 也只取星号捕获，不会带出上级目录或主机。旧式路径 `=/docs/*/*.html` 的 `{2}` 和 `{3}` 依次对应两个星号。

省略开头斜杠时，`=docs/*.html` 用 `{1}` 就能兼顾网页和文件。例如 `https://x.test/docs/a/docs/b.html` 会捕获 `a/docs/b`。旧编号 `{2}` 仅适用于网页，`{4}` 仅适用于文件。若目标引用了另一种协议专用的编号，本次跳转会跳过这条规则。

包含点号的 `=docs.v1/*.html` 在本地文件中匹配 `docs.v1` 目录，在网页中限定主机为 `docs.v1`。请在草稿测试中查看当前输入可用的编号。

建议改用明确的文件协议，例如 `=file:///*/docs/*.html####https://example.org/{2}`。此时编号严格从左到右，`{1}` 会包含上级目录。仅引用需要传递的部分，先在草稿中核对结果。
:::

## 错误和警告 {#diagnostics}

<span id="故障排除"></span>点编辑器下方的错误或警告计数，再点一条提示定位原行。

- **错误**会阻止保存。检查是否缺少分隔符、遗漏来源（如 `####example.org`）或写了无法解析的模式。测试时会列出跳过的错误行。
- **警告**允许保存。检查越界占位符、覆盖范围过大的模式、重复的来源和目标，以及多余分隔符。`a####b####c` 仅使用 `b` 作为目标。

::: details 从旧配置迁移注释和标点

已保存版本或上一版里的旧标题（如 `#### 标题`、`####文档` 和 `#### docs.example.com`）可以保留、移动或恢复。新写的 `####文档` 或 `#### https://example.org` 会提示缺少来源。写新注释时请用一个井号加空格，例如 `# 文档`。

域名和路径中的标点按原字符匹配。比如 `old-domain.com/*` 不会命中 `old-domainXcom/docs`。即使省略协议，`=old.example/path?value=foo` 中的问号也不能省略。升级后请复查曾依赖正则表达式含义的规则。
:::

[查看全部规则示例](./test-cases/index.md) · [排查跳转问题](./troubleshooting.md)
