# 测试清单

[English](./TESTING_GUIDE.en.md) · [开发与打包](../CONTRIBUTING.zh-CN.md) · [示例和预期结果](../docs/zh/test-cases/index.md)

## 自动化测试

在项目根目录运行 `npm test`。它依次验证中文配置、英文配置和工具函数。可按需单独运行。

| 命令 | 检查内容 |
| --- | --- |
| `npm run test:zh` | [中文默认规则](./example_config.zh-CN.txt) |
| `npm run test:en` | [英文默认规则](./example_config.en.txt) |
| `node test/test_utils.js` | 转义、协议判断、异常输入、跳转链和配置缓存 |

两个语言入口共用 [config-rules.js](./config-rules.js) 的测试输入和预期结果，分别加载各自的配置。追加 `-- --quiet` 可只看单个语言的汇总。新增规则时，至少覆盖一个命中和一个不应命中的网址。关心多步跳转时，还要检查完整的跳转链。

## 浏览器回归

用独立的 Chrome 测试配置加载 [`src/`](../src/)，保留自己的常用规则。先在选项页的测试工具里验证，再保存测试配置并检查真实导航。内置测试调用规则引擎，无法验证后台是否收到了浏览器事件。

- **匹配与提取**。对照示例检查根路径、查询参数、多个捕获组和空目标。比较单条测试与批量测试的结果。
- **导航**。关闭扩展开关后检查原地址。开启后检查单目标跳转、多目标选择和重复目标合并。测试本地文件时开启文件网址访问权限。
- **缓存**。修改并保存一条已触发过的规则，确认新标签页使用新目标。若结果不同，分别检查选项页测试日志、Service Worker 控制台和本地存储。
- **搜索结果页**。用 `=https://old.example.com/*####https://new.example.com/{1}` 检查一个包含旧域名链接的结果页。仅展示链接时应留在结果页，访问链接后才应跳转。若出现提前跳转，记录触发的主框架请求与标签页变化，再判断原因。

## 编辑器光标和选区（[Issue #2](https://github.com/PlayerYK/AutoRedirect/issues/2)）

1. 在选项页的开发者工具中临时添加 `#jump_list, .highlight-layer { font-family: Arial !important; }`。
2. 在编辑器空行粘贴 `=https://example.com/iiiiiiiiiiiiiiiiiiiiii####https://example.org/test`，无需保存。
3. 将光标移到行尾，确认它紧跟最后一个字符。选中目标网址，检查选区是否从 `####` 之后开始，到行尾结束。
4. 把开头的 `=` 分别换成 `^` 和 `*`，再加长连续的 `i` 直到出现横向滚动，重复检查。
