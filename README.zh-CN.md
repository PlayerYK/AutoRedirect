# AutoRedirect

[English](./README.md) · [Chrome 应用商店](https://chromewebstore.google.com/detail/edgiaaakbcjloebnmehbnfiajbhcpbcf) · [在线文档](https://playeryk.github.io/AutoRedirect/zh/) · [反馈问题](https://github.com/PlayerYK/AutoRedirect/issues)

AutoRedirect 是基于 Manifest V3 的 Chrome 扩展。用纯文本规则切换开发环境、迁移域名并保留路径、提取中转链接的目标地址，或把本地文件映射到网页。

## 试一条规则

点击扩展图标，在规则编辑器里添加一行。

```text
=https://old.example.com/*####https://new.example.com/{1}
```

在「测试工具」里输入 `https://old.example.com/docs/start`，预期结果为 `https://new.example.com/docs/start`。测试时直接读取编辑器里的内容，可以先批量验证多个网址，确认后再点「保存配置」。

- [使用指南](./docs/zh/guide.md)介绍规则编辑、批量测试和常见问题。
- [配置参考](./docs/zh/configuration.md)说明匹配方式、通配符和多目标选择。
- [规则示例](./docs/zh/test-cases/index.md)列出可复制的规则、测试输入和预期结果。

## 本地开发

在 Chrome 开发者模式下加载 [`src/`](./src/) 目录。运行 `npm test` 验证中英文示例和引擎工具函数。构建和打包命令都会修改版本号。

环境准备、测试、文档和打包流程见[开发指南](./CONTRIBUTING.zh-CN.md)。

[MIT 许可证](./LICENSE)
