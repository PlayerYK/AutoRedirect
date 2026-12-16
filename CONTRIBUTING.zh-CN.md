# AutoRedirect 开发指南

[English](./CONTRIBUTING.md) · [项目首页](./README.zh-CN.md) · [测试清单](./test/TESTING_GUIDE.zh-CN.md)

## 开始开发

从 `master` 创建开发分支。使用 Node.js 18 或更高版本和 npm，在仓库根目录执行以下命令。

```sh
npm ci
npm test
```

扩展直接使用原生 JavaScript，无需编译。打开 `chrome://extensions/`，启用「开发者模式」，点击「加载已解压的扩展程序」并选择 [`src/`](./src/)。修改后重新加载扩展，并重新打开选项页。

每轮修改完成时递增一次版本号，默认升补丁版本。若本轮未通过构建或打包升版，执行 `node -e "require('./build.js').bumpVersion()"` 同步版本号，保留现有 `dist/`。

## 代码入口

| 任务 | 文件 |
| --- | --- |
| 权限、扩展版本、页面入口 | [manifest.json](./src/manifest.json) |
| 运行配置、扩展开关和消息调度 | [background.js](./src/script/background.js) |
| 标签导航、选择会话、循环保护和单次放行 | [navigation.js](./src/script/navigation.js) |
| 模式解析、诊断、模板替换和跳转链 | [redirect-engine.js](./src/script/redirect-engine.js) |
| 读取、串行写入、版本核对和本地备份 | [config-manager.js](./src/script/config-manager.js) |
| 选项页、保存状态和模板 | [options.html](./src/options.html)、[options.css](./src/options.css) 和 [options.js](./src/script/options.js) |
| 编辑、测试和通用界面 | [editor.js](./src/script/editor.js)、[tester.js](./src/script/tester.js) 和 [ui.js](./src/script/ui.js) |
| 多目标选择页 | [chose.html](./src/chose.html) 和 [chose.js](./src/script/chose.js) |
| 界面翻译 | [i18n.js](./src/script/i18n.js) 和 [中英文消息](./src/_locales/) |

标志母稿为 [logo.svg](./src/images/logo.svg)。修改标志后，运行 `bash scripts/export-icons.sh` 更新扩展启停图标、文档标志和网站图标。仅重新导出时需要 `rsvg-convert` 和 ImageMagick 7（`magick`）。

## 验证改动

- 规则或模板有改动时，同步更新 [中文示例](./test/example_config.zh-CN.txt)、[英文示例](./test/example_config.en.txt)、[共享测试用例](./test/config-rules.js) 和两种语言的规则文档。两个示例文件的有效规则与顺序应一致。
- 新功能补测试。界面文字使用 `chrome.i18n.getMessage`，同步维护两个语言包。动态内容插入 HTML 前使用 `RedirectEngine.escapeHtml` 转义。
- 提交前运行 `npm test`，覆盖两套示例、引擎、配置与导航。`npm ci` 会通过 `prepare` 配置 [pre-push 钩子](./.githooks/pre-push)，推送前再次运行这组测试。
- 另按[测试清单](./test/TESTING_GUIDE.zh-CN.md)准备 Puppeteer，在隔离的 Chrome 配置中运行 `npm run test:browser` 并完成手工复核。模拟和真实访问都要验证，覆盖保存后立即访问、后台重启、多标签、清空和升级。
- 提交 PR 时说明改动目的和验证结果。报告问题时附上 Chrome 和扩展版本、最小规则、输入、预期结果和实际结果，并移除敏感数据。

## 文档与示例兼容

[英文站](./docs/)与[中文站](./docs/zh/)使用相同的页面结构。用 `npm run docs:dev` 编写文档，运行 `npm run docs:build` 后用 `npm run docs:preview` 验证成品。

旧版扩展仍可能自动下载并启用 [中文配置](./docs/public/example_config.zh-CN.txt) 和 [英文配置](./docs/public/example_config.en.txt)。请保留文件名和全部原文，包括注释、空行和换行符。新规则和回归样例放在 `test/`，不要复制到 `docs/public/`。

VitePress 将两份旧版配置原样发布到站点根目录。[构建脚本](./docs/.vitepress/config.mjs)校验产物的 SHA-256，并为旧示例链接生成跳转页。运行 `npm run test:docs` 可检查两份下载文件是否各保留 27 条规则。[部署工作流](./.github/workflows/deploy-docs.yml)在推送到 `master` 或手动触发时发布到 GitHub Pages。

## 准备发布包

在 macOS 或 Linux 上运行[构建脚本](./build.js)。打包还需要系统命令 `zip`。如要保留上一版安装包，先将它复制到 `dist/` 之外。

**下面的命令每执行一次都会递增版本号并清空 `dist/`。** 按目的选择一条。

| 目的 | 命令 | 输出 |
| --- | --- | --- |
| 检查升版后的展开目录 | `npm run build` | `dist/manifest.json` 和扩展文件 |
| 准备商店 ZIP | `npm run package`（别名 `npm run pack`） | 展开目录和 `dist/AutoRedirect-<version>.zip` |

默认递增补丁版本。需要次版本或主版本时，分别追加 `-- --minor` 或 `-- --major`。脚本以 `src/manifest.json` 为准，同步 `package.json` 和 `package-lock.json`。打包后检查版本一致、ZIP 根目录含 `manifest.json`，并加载 `dist/` 做回归验证。

商店描述统一使用[中文纯文本](./store/description.zh-CN.txt)和[英文纯文本](./store/description.en.txt)。权限说明、宣传图和分语言截图也保存在 [store/](./store/)。上传和发布由维护者另行操作。
