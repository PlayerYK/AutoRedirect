AutoRedirect 让你在 Chrome 中用文本规则控制网址跳转。你可以切换开发服务器、迁移域名并保留路径，或在打开本地文件时跳到对应的在线预览页。

## 主要功能

- 按完整网址、开头、结尾或包含的文字匹配。
- 用 * 捕获网址片段，用 {1}、{2} 在目标地址中复用。
- 从中转链接中提取编码后的目标网址。
- 多条规则产生不同目标时，自行选择要打开的页面。
- 保存前先验证单个网址或批量测试多个网址。
- 暂停自动跳转时保留已有规则。

## 使用示例

=https://old.example.com/*####https://new.example.com/{1}

使用这条规则后，访问 https://old.example.com/docs/start 会跳转到 https://new.example.com/docs/start。点击扩展图标，在「测试工具」中即可验证。

## 相关链接

[使用文档](https://playeryk.github.io/AutoRedirect/zh/) · [源代码](https://github.com/PlayerYK/AutoRedirect) · [反馈问题](https://github.com/PlayerYK/AutoRedirect/issues)
