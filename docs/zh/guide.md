# 使用指南

从 [Chrome 应用商店](https://chromewebstore.google.com/detail/edgiaaakbcjloebnmehbnfiajbhcpbcf) 安装 AutoRedirect，点击扩展图标打开选项页。初次使用时，如果本地没有配置，扩展会按浏览器界面语言下载并保存示例规则。先检查已有规则，只保留需要的部分。

## 试着迁移一个域名

假设站点从 `old.example.com` 迁移到了 `new.example.com`，原来的路径和查询参数都要保留。把下面一行追加到编辑器，先不用保存。

```text
=https://old.example.com/*####https://new.example.com/{1}
```

打开「测试工具」，切到「批量测试」，粘贴下面两个地址，每行一个。

```text
https://old.example.com/docs/start?lang=zh
https://other.example.com/docs/start
```

点击「批量测试」。第一条应转到 `https://new.example.com/docs/start?lang=zh`，第二条不应命中这条规则。若出现额外结果，切到「单条测试」查看命中规则和日志，检查已有规则是否也匹配。

## 保存或暂停

- 测试工具读取当前编辑器中的规则，无需先保存，也不会打开目标网页。
- 把示例域名改为实际域名，确认结果后点「保存配置」或按 `Ctrl+S`（macOS 为 `⌘S`）。
- 选中一行或多行，按 `Ctrl+/`（macOS 为 `⌘/`）切换注释，再保存配置。要暂停全部自动跳转，关闭选项页顶部的开关。
- 本地配置为空时，扩展可能重新下载示例。要保留一份没有活动规则的配置，可只保存一行注释。

## 排查意外跳转 {#troubleshooting}

| 现象 | 检查方法 |
| --- | --- |
| 地址栏输入后变成了搜索 | 用包含 `https://` 或 `http://` 的完整网址测试。 |
| 其他页面也跳转 | 检查短词是否匹配了路径或查询参数。只想匹配一个页面时，用 `=` 加完整网址。 |
| 出现多个目标 | 查看选择页上的命中规则。把范围过大的规则注释掉，调换顺序仍会匹配。 |
| 本地文件没有跳转 | 在 Chrome 的扩展详情中开启「允许访问文件网址」，确认文件路径与规则一致。 |
| 跳转反复发生 | 先关掉自动跳转，用单条测试查看跳转链，检查目标是否再次命中规则。 |

如果能稳定复现异常，请在 [GitHub Issues](https://github.com/PlayerYK/AutoRedirect/issues) 提供 Chrome 和扩展版本、最小规则、输入网址及预期和实际结果。先替换私人路径、令牌等敏感信息。

继续阅读[配置参考](./configuration.md)或[规则示例](./test-cases/index.md)。
