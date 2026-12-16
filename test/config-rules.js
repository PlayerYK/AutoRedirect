const fs = require("node:fs");
const path = require("node:path");

globalThis.chrome ??= { i18n: { getMessage: () => "" } };
const { analyzeRules, simulate } = require("../src/script/redirect-engine.js");

// Both example files must produce the same redirects. Keep each pair of labels with its inputs and expected result.
function makeTestCases(t) {
  const searchTargets = ["https://www.google.com", "https://www.bing.com", "https://www.yahoo.com"];

  return [
    {
      category: t("Exact match", "精确匹配"),
      tests: [
        {
          name: t("Exact match localhost:3000", "精确匹配 localhost:3000"),
          input: "http://localhost:3000",
          expected: "https://www.example.com"
        },
        {
          name: t(
            "Exact match failure - localhost:3001 (should not match)",
            "精确匹配失败 - localhost:3001（不应匹配）"
          ),
          input: "http://localhost:3001",
          expected: null
        },
        {
          name: t(
            "Exact match failure - mylocalhost:3000 (should not match)",
            "精确匹配失败 - mylocalhost:3000（不应匹配）"
          ),
          input: "http://mylocalhost:3000",
          expected: null
        }
      ]
    },
    {
      category: t("Prefix match", "开头匹配"),
      tests: [
        {
          name: t("Prefix match ^dev.localhost", "开头匹配 ^dev.localhost"),
          input: "https://dev.localhost",
          expected: "https://development.example.com"
        },
        {
          name: t("Prefix match ^dev.localhost with path", "开头匹配 ^dev.localhost 带路径"),
          input: "https://dev.localhost/path/to/page",
          expected: "https://development.example.com"
        },
        {
          name: t("Prefix match ^api.localhost", "开头匹配 ^api.localhost"),
          input: "https://api.localhost/",
          expected: "https://api.example.com/"
        },
        {
          name: t("Prefix match ^localhost:8", "开头匹配 ^localhost:8"),
          input: "http://localhost:8080",
          expected: "https://development.example.com"
        },
        {
          name: t("Prefix match ^localhost:8 - port 8001", "开头匹配 ^localhost:8 - 端口8001"),
          input: "http://localhost:8001",
          expected: "https://development.example.com"
        },
        {
          name: t("Prefix match staging.internal*", "开头匹配 staging.internal*"),
          input: "https://staging.internal.example.com",
          expected: "https://staging.example.com"
        },
        {
          name: t("Prefix match staging.internal* with subdomain", "开头匹配 staging.internal* 带子域名"),
          input: "https://staging.internal.test.com",
          expected: "https://staging.example.com"
        }
      ]
    },
    {
      category: t("URL Template Replacement Feature", "URL模板替换功能"),
      tests: [
        {
          name: t("Basic domain replacement - old-domain.com", "基础域名替换 - old-domain.com"),
          input: "https://old-domain.com/path/to/page",
          expected: "https://new-domain.com/path/to/page"
        },
        {
          name: t("Basic domain replacement - old-domain.com/aaa", "基础域名替换 - old-domain.com/aaa"),
          input: "https://old-domain.com/aaa",
          expected: "https://new-domain.com/aaa"
        },
        {
          name: t("Web requests preserve the query but omit the fragment", "网页请求保留查询参数，忽略网址片段"),
          input: "https://old-domain.com/docs?lang=zh#start",
          expected: "https://new-domain.com/docs?lang=zh"
        },
        {
          name: t("A link inside the search query does not match the prefix", "查询中出现旧网址不触发前缀规则"),
          input: "https://search.example.org/?q=https://old-domain.com/docs",
          expected: null
        },
        {
          name: t("Complex path rewriting - example.com", "复杂路径重写 - example.com"),
          input: "http://example.com/user123/page/settings",
          expected: "https://newsite.com/user123/newpage/settings"
        },
        {
          name: t("Complex path rewriting - example.com multi-level path", "复杂路径重写 - example.com 多级路径"),
          input: "http://example.com/admin/page/config",
          expected: "https://newsite.com/admin/newpage/config"
        },
        {
          name: t("Reuse placeholders - user.com", "重复使用占位符 - user.com"),
          input: "https://user.com/profile/john",
          expected: "https://newuser.com/john/dashboard/john"
        },
        {
          name: t("Reuse placeholders - user.com different user", "重复使用占位符 - user.com 不同用户"),
          input: "https://user.com/profile/alice",
          expected: "https://newuser.com/alice/dashboard/alice"
        }
      ]
    },
    {
      category: t("Automatic URL Extraction Feature", "自动URL提取功能"),
      tests: [
        {
          name: t("Zhihu link URL extraction", "知乎链接URL提取"),
          input: "https://link.zhihu.com/?target=https%3A//www.github.com",
          expected: "https://www.github.com"
        },
        {
          name: t("Zhihu link URL extraction - complex URL", "知乎链接URL提取 - 复杂URL"),
          input: "https://link.zhihu.com/?target=https%3A//stackoverflow.com/questions/123",
          expected: "https://stackoverflow.com/questions/123"
        },
        {
          name: t("WeChat link URL extraction", "微信链接URL提取"),
          input: "https://weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=https%3A//www.example.com",
          expected: "https://www.example.com"
        },
        {
          name: t("WeChat link URL extraction - with parameters", "微信链接URL提取 - 带参数"),
          input:
            "https://weixin110.qq.com/cgi-bin/readtemplate?t=safety/index&url=https%3A//www.example.com/page%3Fid%3D123",
          expected: "https://www.example.com/page?id=123"
        }
      ]
    },
    {
      category: t("Exact Local File Redirection", "精确本地文件重定向"),
      tests: [
        {
          name: t("Complete file:// protocol path matching (most precise)", "完整file://协议路径匹配（最精确）"),
          input: "file:///Downloads/full/test_local.html",
          expected: "https://www.example.com/full/"
        }
      ]
    },
    {
      category: t("Cross-User Local File Redirection", "跨用户本地文件重定向"),
      tests: [
        {
          name: t("Cross-user universal mapping - user John", "跨用户通用映射 - 用户 John"),
          input: "file:///Users/John/dev/myproject/pickone/test.html",
          expected: "https://production.example.com/test"
        },
        {
          name: t("Cross-user universal mapping - user alice", "跨用户通用映射 - 用户alice"),
          input: "file:///Users/alice/dev/webapp/pickone/index.html",
          expected: "https://production.example.com/index"
        },
        {
          name: t("Cross-user universal mapping - placeholder {3} test", "跨用户通用映射 - 占位符{3}测试"),
          input: "file:///Users/bob/dev/testproject/pickone/main.html",
          expected: "https://production.example.com/main"
        }
      ]
    },
    {
      category: t("Specific Project Local File Redirection", "特定项目本地文件重定向"),
      tests: [
        {
          name: t("ChromeStore project file redirection - options", "ChromeStore项目文件重定向 - options"),
          input: "file:///Users/ExtTeam/dev/ChromeStore/localfile/options.html",
          expected: "https://www.example.com/options/"
        },
        {
          name: t("ChromeStore project file redirection - popup", "ChromeStore项目文件重定向 - popup"),
          input: "file:///Users/ExtTeam/dev/ChromeStore/localfile/popup.html",
          expected: "https://www.example.com/popup/"
        },
        {
          name: t(
            "ChromeStore project file redirection - placeholder {2} test",
            "ChromeStore项目文件重定向 - 占位符{2}测试"
          ),
          input: "file:///Users/test/dev/ChromeStore/localfile/settings.html",
          expected: "https://www.example.com/settings/"
        }
      ]
    },
    {
      category: t("Universal Local File Redirection", "通用本地文件重定向"),
      tests: [
        {
          name: t("Universal demo_local.html redirection", "通用demo_local.html重定向"),
          input: "file:///Users/other/dev/project/demo_local.html",
          expected: "https://www.example.com/demo/"
        },
        {
          name: t("Universal demo_local.html redirection - different path", "通用demo_local.html重定向 - 不同路径"),
          input: "file:///var/www/html/demo_local.html",
          expected: "https://www.example.com/demo/"
        }
      ]
    },
    {
      category: t("Intranet patterns and custom schemes", "内网规则与自定义协议"),
      tests: [
        {
          name: t("Enterprise intranet - internal-* template matching", "企业内网环境 - internal-* 模板匹配"),
          input: "https://internal-hr.company.com",
          expected: "https://gateway.company.com/redirect?to=hr.company.com"
        },
        {
          name: t("Enterprise intranet - corp-hr substring matching", "企业内网环境 - corp-hr 包含匹配"),
          input: "https://corp-hr.internal.com",
          expected: "https://hr.company.com"
        },
        {
          name: t("Enterprise intranet - corp-finance substring matching", "企业内网环境 - corp-finance 包含匹配"),
          input: "https://corp-finance.internal.com",
          expected: "https://finance.company.com"
        },
        {
          name: t("Custom protocol - myapp://", "自定义协议 - myapp://"),
          input: "myapp://dashboard",
          expected: "https://web.myapp.com/"
        },
        {
          name: t("Custom protocol - electron-app://", "自定义协议 - electron-app://"),
          input: "electron-app://settings",
          expected: "https://app.example.com/"
        }
      ]
    },
    {
      category: t("Multiple Result Selection Tests", "多结果选择测试"),
      tests: [
        {
          name: t("Multiple rule matching - =search.local (exact match)", "多规则匹配 - =search.local（精确匹配）"),
          input: "http://search.local",
          expected: [...searchTargets]
        },
        {
          name: t(
            "Multiple rule matching - ^search.localhost (prefix match)",
            "多规则匹配 - ^search.localhost（开头匹配）"
          ),
          input: "http://search.localhost",
          expected: [...searchTargets]
        },
        {
          name: t("Multiple rule matching - ^search.localhost with path", "多规则匹配 - ^search.localhost 带路径"),
          input: "http://search.localhost/query",
          expected: [...searchTargets]
        },
        {
          name: t(
            "Avoid accidental trigger - research.com (should not match)",
            "避免意外触发 - research.com（不应匹配）"
          ),
          input: "https://research.com/search-results",
          expected: null
        },
        {
          name: t(
            "Avoid accidental trigger - searchengine (should not match)",
            "避免意外触发 - searchengine（不应匹配）"
          ),
          input: "https://example.com/searchengine/docs",
          expected: null
        }
      ]
    },
    {
      category: t("Suffix Match Mode", "结尾匹配模式"),
      tests: [
        {
          name: t("Suffix match *.localprod", "结尾匹配 *.localprod"),
          input: "http://test.localprod",
          expected: "https://production.example.com"
        },
        {
          name: t("Suffix match *.localprod - staging environment", "结尾匹配 *.localprod - staging环境"),
          input: "http://staging.localprod",
          expected: "https://production.example.com"
        },
        {
          name: t("Suffix match *config.json$", "结尾匹配 *config.json$"),
          input: "https://cdn.example.com/app-config.json",
          expected: "https://config.example.com"
        },
        {
          name: t("Suffix match *config.json$ - user config", "结尾匹配 *config.json$ - 用户配置"),
          input: "https://static.test.com/user-config.json",
          expected: "https://config.example.com"
        },
        {
          name: t("Suffix match failure - config.json not at end", "结尾匹配失败 - config.json不在结尾"),
          input: "https://static.test.com/config.json.backup",
          expected: null
        }
      ]
    },
    {
      category: t("Literal URLs and compatibility", "字面匹配和兼容性"),
      tests: [
        {
          name: t("A host separator is a literal dot", "域名点号按字面匹配"),
          input: "https://old-domainXcom/docs",
          expected: null
        },
        {
          name: t("A query marker is a literal question mark", "查询参数问号按字面匹配"),
          input: "https://old.example/path?value=foo",
          expected: "https://new.example/found"
        },
        {
          name: t("Missing query marker does not match", "缺少查询问号时不命中"),
          input: "https://old.example/pathvalue=foo",
          expected: null
        },
        {
          name: t(
            "Equivalent relative and absolute targets give one result",
            "相对地址与绝对地址指向同一目标时直接跳转"
          ),
          input: "https://routes.example/start",
          first: "/finish",
          expected: "https://routes.example/finish"
        },
        {
          name: t("Explicit file pattern sends only the requested capture", "明确文件协议时只传递指定的捕获"),
          input: "file:///Users/name/autoredirect-demo/index.html",
          expected: "https://preview.example/index"
        }
      ]
    },
    {
      category: t("Edge Cases and Negative Tests", "边界情况和负面测试"),
      tests: [
        {
          name: t("URL that matches no rules", "不匹配任何规则的URL"),
          input: "https://nomatch.example.com",
          expected: null
        },
        {
          name: t("Exact match failure - extra characters", "精确匹配失败 - 额外字符"),
          input: "http://localhost:3000/extra",
          expected: null
        },
        {
          name: t("Prefix match failure - not at beginning", "开头匹配失败 - 不是开头"),
          input: "https://production.example.com",
          expected: null
        },
        {
          name: t("Suffix match failure - not at end", "结尾匹配失败 - 不是结尾"),
          input: "https://config.json.example.com",
          expected: null
        }
      ]
    },
    {
      category: t("Legacy HTML path", "旧版 HTML 路径"),
      practiceRule: "=docs/*.html####https://new.example/{2}",
      tests: [
        {
          name: t("Preserve repeated directories", "保留同名子目录"),
          input: "https://old.example/docs/a/docs/b.html",
          expected: "https://new.example/a/docs/b"
        },
        {
          name: t("Ignore paths inside a query", "查询参数中的路径不命中"),
          input: "https://other.example/?url=/docs/a/docs/b.html",
          expected: null
        }
      ]
    },
    {
      category: t("First rule · Domain migration", "首条规则 · 域名迁移"),
      practiceRule: "=https://old.example.com/*####https://new.example.com/{1}",
      tests: [
        {
          name: t("Keep the path and query", "保留路径和查询参数"),
          input: "https://old.example.com/docs/start?lang=zh",
          expected: "https://new.example.com/docs/start?lang=zh"
        },
        {
          name: t("Leave the other host unchanged", "其他域名保持原址"),
          input: "https://other.example.com/docs/start",
          expected: null
        }
      ]
    },
    {
      category: t("Redirect a single URL", "只改一个网址"),
      practiceRule: "=https://app.example.com/start####https://app.example.com/welcome",
      tests: [
        {
          name: t("Redirect the exact URL", "完整网址命中"),
          input: "https://app.example.com/start",
          expected: "https://app.example.com/welcome"
        },
        {
          name: t("An extra query prevents a match", "多出查询参数时不命中"),
          input: "https://app.example.com/start?mode=preview",
          expected: null
        }
      ]
    }
  ];
}

function createSuite(locale, otherLocale) {
  const t = (en, zh) => (locale === "zh-CN" ? zh : en);
  const configTestCases = makeTestCases(t);
  const filename = `example_config.${locale}.txt`;

  function runSingleTest({ input, expected, first = expected }, configContent) {
    try {
      const rules = Array.isArray(configContent) ? configContent : analyzeRules(configContent).rules;
      const { steps, status } = simulate(input, rules);
      const [step] = steps;
      if (status === "unmatched") {
        return {
          success: expected === null,
          result: null,
          message: step?.message ?? t("No redirect result", "没有重定向结果")
        };
      }
      if (status === "redirected") {
        return {
          success: step.targetUrl === first && steps.at(-1).url === expected,
          result: steps.at(-1).url,
          message: t(`Matched rule: ${step.pattern}`, `匹配规则: ${step.pattern}`)
        };
      }
      if (status === "multiple" && step.type === "multiple") {
        const result = step.matches.map(match => match.url);
        if (!Array.isArray(expected)) {
          const message = t(
            `Expected single result, but found ${result.length} matching rules`,
            `期望单个结果，但找到 ${result.length} 个匹配规则`
          );
          return { success: false, result, message, isMultiple: true };
        }
        const success = result.length === expected.length && expected.every((url, i) => result[i] === url);
        const message = t(`Found ${result.length} matching rules`, `找到 ${result.length} 个匹配规则`);
        return { success, result, message, isMultiple: true };
      }
      return { success: false, result: null, message: t("Unknown redirect type", "未知的重定向类型") };
    } catch (error) {
      return {
        success: false,
        result: null,
        message: `${t("Test execution error", "测试执行错误")}: ${error.message}`
      };
    }
  }

  function runAllTests({ quiet = false } = {}) {
    let rules;
    try {
      const text = fs.readFileSync(path.join(__dirname, filename), "utf8");
      const analysis = analyzeRules(text);
      rules = analysis.rules;
      if (analysis.diagnostics.length) throw new Error(JSON.stringify(analysis.diagnostics));
      // Legacy clients may fetch these files. Practice rules must stay inactive.
      const lines = text.split(/\r?\n/);
      for (const { practiceRule } of configTestCases) {
        if (!practiceRule) continue;
        if (!lines.includes("# " + practiceRule) || rules.some(rule => rule.originalRule === practiceRule)) {
          throw new Error(t("Expected a commented practice rule", "练习规则应以注释保留") + " · " + practiceRule);
        }
      }
      if (otherLocale) {
        const other = fs.readFileSync(path.join(__dirname, `example_config.${otherLocale}.txt`), "utf8");
        const peer = analyzeRules(other).rules;
        if (peer.length !== rules.length || peer.some((rule, i) => rule.originalRule !== rules[i].originalRule)) {
          throw new Error(t("Example rules differ between languages", "两种语言的示例规则或顺序不一致"));
        }
      }
    } catch (error) {
      console.error(`${t("Unable to load", "无法加载")} ${filename}: ${error.message}`);
      return { passed: 0, failed: 1, total: 0, error: error.message };
    }

    if (!quiet) {
      console.log(`AutoRedirect · ${filename} · ${t("Rule lines", "规则行数")}: ${rules.length}`);
    }

    const results = [];
    for (const { category, tests, practiceRule } of configTestCases) {
      if (!quiet) console.log(`\n📂 ${category}`);
      for (const test of tests) {
        const { success, result: actual, message } = runSingleTest(test, practiceRule ?? rules);
        results.push({ category, ...test, actual, success, message });
        if (quiet) continue;

        console.log(`${success ? t("✅ PASS", "✅ 通过") : t("❌ FAIL", "❌ 失败")} ${test.name}`);
        if (!success) {
          console.log(`  ${t("Input", "输入")}: ${test.input}`);
          console.log(`  ${t("Expected", "期望")}: ${JSON.stringify(test.expected)}`);
          console.log(`  ${t("Actual", "实际")}: ${JSON.stringify(actual)}`);
          console.log(`  ${t("Reason", "原因")}: ${message}`);
        }
      }
    }

    const total = results.length;
    const passed = results.filter(test => test.success).length;
    const failed = total - passed;
    const successRate = Math.round((passed / total) * 100);
    console.log(`\n📊 ${t("Test Summary", "测试总结")} · ${filename}`);
    console.log(`${t("Total tests", "总测试数")}: ${total}`);
    console.log(`${t("Passed tests", "通过测试")}: ${passed}`);
    console.log(`${t("Failed tests", "失败测试")}: ${failed}`);
    console.log(`${t("Success rate", "成功率")}: ${successRate}%`);
    return { total, passed, failed, successRate, results };
  }

  function main() {
    const args = process.argv.slice(2);
    if (args.includes("--help") || args.includes("-h")) {
      console.log(`${t("Usage", "用法")}: node test/test_config_rules.${locale}.js [--quiet] [--help]`);
      console.log(`  --help, -h    ${t("Show help", "显示帮助")}`);
      console.log(`  --quiet, -q   ${t("Show only the summary", "只显示测试总结")}`);
      return;
    }

    const quiet = args.includes("--quiet") || args.includes("-q");
    if (runAllTests({ quiet }).failed) process.exitCode = 1;
  }

  return { main, runAllTests, runSingleTest, configTestCases };
}

module.exports = createSuite;
