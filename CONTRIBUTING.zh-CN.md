# AutoRedirect 开发指南

[English](./CONTRIBUTING.md) · [项目首页](./README.zh-CN.md) · [测试清单](./test/TESTING_GUIDE.zh-CN.md)

## 开始开发

从 `master` 创建开发分支。使用 Node.js 18 或更高版本和 npm，在仓库根目录执行以下命令。

```sh
npm ci
npm test
```

扩展直接使用原生 JavaScript，无需编译。打开 `chrome://extensions/`，启用「开发者模式」，点击「加载已解压的扩展程序」并选择 [`src/`](./src/)。修改后重新加载扩展，并重新打开选项页。日常调试无需运行升版命令。

## 代码入口

| 任务 | 文件 |
| --- | --- |
| 权限、扩展版本、页面入口 | [manifest.json](./src/manifest.json) |
| 页面导航、扩展开关和多目标跳转 | [background.js](./src/script/background.js) |
| 模式解析、模板替换和跳转链 | [redirect-engine.js](./src/script/redirect-engine.js) |
| 内存缓存、本地存储和默认规则 | [config-manager.js](./src/script/config-manager.js) |
| 选项页与内置测试工具 | [options.html](./src/options.html) 和 [options.js](./src/script/options.js) |
| 多目标选择页 | [chose.html](./src/chose.html) 和 [chose.js](./src/script/chose.js) |
| 界面翻译 | [i18n.js](./src/script/i18n.js) 和 [中英文消息](./src/_locales/) |

## 验证改动

- 规则或模板有改动时，同步更新 [中文示例](./test/example_config.zh-CN.txt)、[英文示例](./test/example_config.en.txt)、[共享测试用例](./test/config-rules.js) 和两种语言的规则文档。两个示例文件的有效规则与顺序应一致。
- 新功能补测试。界面文字使用 `chrome.i18n.getMessage`，同步维护两个语言包。动态内容插入 HTML 前使用 `RedirectEngine.escapeHtml` 转义。
- 提交前运行 `npm test`，按[测试清单](./test/TESTING_GUIDE.zh-CN.md)检查受影响的浏览器行为。`npm ci` 会通过 `prepare` 配置 [pre-push 钩子](./.githooks/pre-push)，推送前再次运行全套测试。
- 提交 PR 时说明改动目的和验证结果。报告问题时附上 Chrome 和扩展版本、最小规则、输入、预期结果和实际结果，并移除敏感数据。

## 文档与默认配置

[英文站](./docs/)与[中文站](./docs/zh/)使用相同的页面结构。用 `npm run docs:dev` 编写文档，运行 `npm run docs:build` 后用 `npm run docs:preview` 验证成品。

[站点构建配置](./docs/.vitepress/config.mjs)将两份示例复制到 `docs/.vitepress/dist/` 根目录，并为旧示例链接生成跳转页。扩展在没有本地配置时会从站点下载这些规则，修改示例会影响新安装的用户。[部署工作流](./.github/workflows/deploy-docs.yml)在推送到 `master` 或手动触发时发布到 GitHub Pages。

## 准备发布包

在 macOS 或 Linux 上运行[构建脚本](./build.js)。打包还需要系统命令 `zip`。如要保留上一版安装包，先将它复制到 `dist/` 之外。

**下面的命令每执行一次都会递增版本号并清空 `dist/`。** 按目的选择一条。

| 目的 | 命令 | 输出 |
| --- | --- | --- |
| 检查升版后的展开目录 | `npm run build` | `dist/manifest.json` 和扩展文件 |
| 准备商店 ZIP | `npm run package`（别名 `npm run pack`） | 展开目录和 `dist/AutoRedirect-<version>.zip` |

默认递增补丁版本。需要次版本或主版本时，分别追加 `-- --minor` 或 `-- --major`。脚本以 `src/manifest.json` 为准，同步 `package.json` 和 `package-lock.json`。打包后检查版本一致、ZIP 根目录含 `manifest.json`，并加载 `dist/` 做回归验证。商店文案保存在 [store/](./store/)。上传和发布由维护者另行操作。
