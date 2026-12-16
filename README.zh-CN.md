# AutoRedirect

[English](./README.md) · [Chrome 应用商店](https://chromewebstore.google.com/detail/edgiaaakbcjloebnmehbnfiajbhcpbcf) · [在线文档](https://playeryk.github.io/AutoRedirect/zh/) · [反馈问题](https://github.com/PlayerYK/AutoRedirect/issues)

AutoRedirect 是基于 Manifest V3 的 Chrome 扩展。用纯文本规则切换开发环境、迁移域名并保留路径、提取中转链接的目标地址，或把本地文件映射到网页。

## 试一次域名迁移

新安装时规则为空，自动跳转已暂停。点击扩展图标，选择「插入域名迁移示例」。扩展会填入这条规则和两个测试网址。

```text
=https://old.example.com/*####https://new.example.com/{1}
```

在「测试草稿」中点「批量测试」。无需保存，也不会打开网页。

| 测试网址 | 预期结果 |
| --- | --- |
| `https://old.example.com/docs/start?lang=zh` | `https://new.example.com/docs/start?lang=zh` |
| `https://other.example.com/docs/start` | 未命中，保持原址 |

已有规则时，可从「帮助 → 重看示例」单独试用，不会改动草稿、测试输入或开关。要继续编辑示例，选择「模板 → 域名迁移」。

## 换成自己的网址

- **迁移整个站点**　测试符合预期后，点「换成自己的网址」，替换规则中的两个域名和测试网址。`*` 捕获路径和查询参数，`{1}` 把它们放回新网址。
- **只改一个页面**　从首次打开的页面或「模板」中选择[只改一个网址](https://playeryk.github.io/AutoRedirect/zh/test-cases/#single-url)，填写原网址和目标网址，核对预览后点「插入到草稿」。

移除不用的示例，重新测试。暂停时点「保存」，核对全部已保存规则后再开启「自动跳转」。已经开启时点「保存并应用」。切换开关不会保存草稿。

规则保存在本地。需要恢复时，可比较「上一版」并载入草稿。清空后保存不会重新下载示例。

[快速上手](https://playeryk.github.io/AutoRedirect/zh/guide.html#first-rule) · [规则示例](https://playeryk.github.io/AutoRedirect/zh/test-cases/) · [语法参考](https://playeryk.github.io/AutoRedirect/zh/configuration.html#syntax) · [排查问题](https://playeryk.github.io/AutoRedirect/zh/troubleshooting.html#not-working)

## 本地开发

在 Chrome 开发者模式下加载 [`src/`](./src/) 目录。运行 `npm test` 检查双语示例、规则引擎、配置和导航逻辑。浏览器回归另见[测试清单](./test/TESTING_GUIDE.zh-CN.md)。构建和打包命令都会修改版本号。

环境准备、测试、文档和打包流程见[开发指南](./CONTRIBUTING.zh-CN.md)。

[MIT 许可证](./LICENSE)
