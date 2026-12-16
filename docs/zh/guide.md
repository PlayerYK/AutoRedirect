---
pageClass: first-rule
---

# <span id="使用指南"></span>写好第一条跳转规则 {#first-rule}

新安装默认暂停。先用示例测试，无需保存，也不会打开网页。

## <span id="试着迁移一个域名"></span><span class="step">1.</span> 插入域名迁移示例 {#example}

点击扩展图标，选择「插入域名迁移示例」。<br>
已有规则时，用「模板 → 域名迁移」追加示例，或在「帮助」中[重看示例](./install.md#replay)，保留原草稿。

```text
=https://old.example.com/*####https://new.example.com/{1}
```

`*` 取出路径和查询参数，`{1}` 把它们放回新网址。`####` 分隔来源和目标。

## <span id="测试结果怎么看"></span><span class="step">2.</span> 核对两条测试结果 {#test}

<MigrationResults />

## <span id="保存、暂停和恢复"></span><span class="step">3.</span> 换成自己的网址，保存并开启 {#save}

修改规则中的两个域名和测试网址，重新测试。引导中的「换成自己的网址」会选中示例行。只改一个页面时，可以在「模板」中选择[只改一个网址](./test-cases/index.md#single-url)。试完请移除不用的示例。

- **已暂停**　点「保存」。核对全部已保存规则，再开启自动跳转。首次保存自己的规则时，如有开启提示，也可选择「稍后」。
- **已开启**　修改后点「保存并应用」即可。切换开关不会保存当前草稿。

看到「已应用」后，在新标签页打开自己的原网址，核对最终地址。若跳转有误，先暂停，再[检查原因](./troubleshooting.md#not-working)。

### <span id="从旧版升级"></span>从旧版升级 {#upgrade}

已有的规则和开关会保留。看不到「测试草稿」时，先[核对扩展版本](./install.md#version)。新版不会自动下载示例。

### 排查意外跳转 {#troubleshooting}

[已保存却不跳转](./troubleshooting.md#not-working) · [测试结果怎么看](./troubleshooting.md#results) · [恢复上一版](./troubleshooting.md#restore) · [出现循环](./troubleshooting.md#loop)
