# 测试清单

[English](./TESTING_GUIDE.en.md) · [开发与打包](../CONTRIBUTING.zh-CN.md) · [示例和预期结果](../docs/zh/test-cases/index.md)

## 自动化测试

在项目根目录运行 `npm test`。它依次验证两种语言的规则示例、工具函数、引擎、配置与导航。可按需单独运行。

| 命令 | 检查内容 |
| --- | --- |
| `npm run test:zh` | [中文规则示例](./example_config.zh-CN.txt) |
| `npm run test:en` | [英文规则示例](./example_config.en.txt) |
| `node test/test_utils.js` | 转义、协议判断、异常输入、跳转链和配置缓存 |
| `node test/test_engine.js` | 诊断行号、六种终态、步数边界、捕获和日志隔离 |
| `node test/test_configuration.js` | 迁移、冷启动、版本冲突、确认丢失和备份 |
| `node test/test_navigation.js` | 迟到事件、跨标签选择、单次放行、过期与文件加载 |

两个语言入口共用 [config-rules.js](./config-rules.js) 的测试输入和预期结果，分别加载各自的配置。追加 `-- --quiet` 可只看单个语言的汇总。新增规则时，至少覆盖一个命中和一个不应命中的网址。关心多步跳转时，还要检查完整的跳转链。

测试文件中的旧版 HTML 路径、域名迁移和单网址练习均保留为注释，逐条在空白草稿中验证。旧版扩展下载的文件独立保存在 [docs/public](../docs/public/)。文档构建会核对两个文件的 SHA-256，站点测试还会比较原文并检查每种语言各有 27 条有效规则。

另外运行 `npm run test:docs` 构建并检查双语文档站。用 `npm run docs:preview` 打开本地预览，对照扩展核对快速上手的两个结果。切换语言后，检查示例、复制按钮和排查链接。

## 浏览器回归

`npm run test:browser` 使用单独安装的 Puppeteer 和 Chrome for Testing。脚本先查找本地 Puppeteer，再查找全局安装。已验证 Puppeteer 24.4.0 和 Chrome for Testing 134。若尚未安装，以下命令可将测试依赖放在临时目录，避免修改项目依赖。

```sh
tools_dir="$(mktemp -d)"
npm install --prefix "$tools_dir" puppeteer@24.4.0
NODE_PATH="$tools_dir/node_modules" npm run test:browser
```

可通过 `CHROME_PATH` 指定支持命令行加载扩展的 Chrome for Testing 可执行文件。浏览器测试在独立的临时配置中运行，测试站点仅监听本机随机端口。升级测试用相同扩展标识和旧版存储结构模拟升级，不接触个人配置。可设置 `AR_SCREENSHOTS` 指定工作台截图输出目录。

支持 `Extensions.loadUnpacked` 的新版 Chrome 可用 `AR_INSTALL_CDP=1 CHROME_PATH="/path/to/chrome" npm run test:browser`。这个选项仅用于隔离测试，启动带扩展调试权限的临时浏览器，通过进程私有管道加载源码。不要指定日常使用的浏览器配置目录。

- `test_browser.js` 检查真实落地、暂停、后台重启、刷新、多标签、循环终止和升级。专项回归涵盖 10.5 秒后返回的 302、页面脚本回跳、中文路径、片段、无效端口、会话初始化失败和 GET / POST 候选分流。仅在临时副本中模拟版本切换。
- 用 `AR_BROWSER_ROUNDS=10 node test/test_browser.js` 连续执行 10 轮导航回归，或用 `node test/test_browser.js --upgrade-only` 单独验证升级。
- 运行 `npm run test:upgrade`，以 Git 提交 `e5a46ca` 中的 0.2.19 为起点，在隔离的 Chrome 配置中原位升级并重启，核对规则原文、开关、旧标题、嵌套路径和上一版恢复。浅克隆可用 `AR_PREVIOUS_SRC` 指定旧版目录。验收发行包时用 `AR_TARGET_SRC` 指向解压目录。两个目录下都应直接包含 `manifest.json`。
- `test_files.js` 检查本地文件、查询参数与片段。若当前浏览器未授权文件访问，确认拒绝访问的结果，记录跳过项并在已授权环境补测。
- 可另跑 `AR_DENY_FILE_ACCESS=1 node test/test_files.js`。脚本在新的临时配置中打开开发者模式，关闭当前测试扩展的文件访问，核验普通网页仍可跳转、本地文件留在原址。此项依赖 Chrome 扩展详情页的控件。
- `test_workspace.js` 检查中英文界面、跨窗口保存和开关、确认丢失、CRLF、空行与重复输入定位、执行异常重试、文件捕获编号、自定义协议、键盘返回、强制颜色模拟和两栏布局。
- `test_editor.js` 保留常驻滚动条，检查长行末尾、行号、高亮和原生编辑器的位置、125% 与 200% 缩放、组字时快捷键及批量注释撤销。另用真实输入法、系统高对比度、读屏和剪贴板权限人工复核。
- `test_onboarding.js` 检查键盘进入引导、正反例结果、独立重看、双语帮助链接，以及首次保存后继续暂停或主动开启的行为。
- `test_generator.js` 检查两个入口、网址规范化、输入限制、冲突行定位、插入前复查、窄屏布局和撤销。

性能对照可单独运行 `node test/test_performance.js /path/to/before/src ./src`，首个目录需包含改动前的完整工作台。不传参数只测当前源码。两版使用相同环境和合成规则，输出 100、1,000、10,000 行的首屏、连续输入、模拟整段粘贴、撤销、滚动、100 个网址批测、长任务与 JS 堆用量。耗时以毫秒计，粘贴模拟不读取系统剪贴板。检查命中数与输入完整性，记录架构和浏览器版本，多轮比较后再做性能判断。

## 新手引导与单网址规则验收

在新的 Chrome 测试配置中加载 [`src/`](../src/)，分别用中英文验收。示例网址只用于模拟。验证真实跳转时，请使用自己可控的测试地址。

1. 确认新安装时「自动跳转」已暂停。用键盘选「插入域名迁移示例」再点「批量测试」。第一条应跳到 `https://new.example.com/docs/start?lang=zh`，第二条 `https://other.example.com/docs/start` 应未命中。全程不打开网页、不保存。
2. 在「帮助 → 重看示例」中运行批量测试，用 Esc 关闭。草稿、选区、测试输入、结果和开关应保持不变。点「换成自己的网址」应选中示例行。修改规则后旧结果应标为过期，引导应结束。
3. 清空练习草稿，从「模板 → 只改一个网址」输入 `https://APP.example.com:443/start` 和 `https://app.example.com/welcome`。预览中的原网址应为 `https://app.example.com/start`。原网址含 `*` 或片段、目标含 `{1}`、粘贴多行或两个网址相同时，均应禁止插入。
4. 恢复有效网址，点「插入到草稿」。已有测试输入应保留，规则可以撤销，仍未保存。批量测试原网址和追加 `?mode=preview` 的网址，仅第一条应跳转。再次生成同一规则，点击「修改第 1 行」应选中已有规则，不追加重复行。
5. 换成自己的测试规则，重新测试后点「保存」。核对已保存条数，点「稍后」应继续暂停。再用全新配置检查开启按钮只在确认保存后出现，需主动点击才开启全部已保存规则。

## 真实导航验收

先在选项页的测试工具里验证，再保存测试配置并检查真实导航。内置测试调用规则引擎，无法验证后台是否收到了浏览器事件。

- **匹配与提取**。对照示例检查根路径、查询参数、多个捕获组和空目标。比较单条测试与批量测试的结果。
- **导航**。关闭扩展开关后检查原地址。开启后检查单目标跳转、多目标选择和重复目标合并。测试本地文件时开启文件网址访问权限。
- **缓存**。修改并保存一条已触发过的规则，确认新标签页使用新目标。若结果不同，分别检查选项页测试日志、Service Worker 控制台和本地存储。
- **搜索结果页**。用 `=https://old.example.com/*####https://new.example.com/{1}` 检查一个包含旧域名链接的结果页。仅展示链接时应留在结果页，访问链接后才应跳转。若出现提前跳转，记录触发的主框架请求与标签页变化，再判断原因。

## 编辑器光标和选区（[Issue #2](https://github.com/PlayerYK/AutoRedirect/issues/2)）

1. 在选项页的开发者工具中临时添加 `#jump_list, .highlight-layer { font-family: Arial !important; }`。
2. 在编辑器空行粘贴 `=https://example.com/iiiiiiiiiiiiiiiiiiiiii####https://example.org/test`，无需保存。
3. 将光标移到行尾，确认它紧跟最后一个字符。选中目标网址，检查选区是否从 `####` 之后开始，到行尾结束。
4. 把开头的 `=` 分别换成 `^` 和 `*`，再加长连续的 `i` 直到出现横向滚动，重复检查。
