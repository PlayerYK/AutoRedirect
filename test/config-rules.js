const fs = require("node:fs");
const path = require("node:path");

globalThis.chrome ??= { i18n: { getMessage: () => "" } };
const { Logger, testRedirectChain } = require("../src/script/redirect-engine.js");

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
          name: t("Exact match failure - localhost:3001 (should not match)", "精确匹配失败 - localhost:3001（不应匹配）"),
          input: "http://localhost:3001",
          expected: null
        },
        {
          name: t("Exact match failure - mylocalhost:3000 (should not match)", "精确匹配失败 - mylocalhost:3000（不应匹配）"),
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
          name: t("ChromeStore project file redirection - placeholder {2} test", "ChromeStore项目文件重定向 - 占位符{2}测试"),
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
          name: t("Multiple rule matching - ^search.localhost (prefix match)", "多规则匹配 - ^search.localhost（开头匹配）"),
          input: "http://search.localhost",
          expected: [...searchTargets]
        },
        {
          name: t("Multiple rule matching - ^search.localhost with path", "多规则匹配 - ^search.localhost 带路径"),
          input: "http://search.localhost/query",
          expected: [...searchTargets]
        },
        {
          name: t("Avoid accidental trigger - research.com (should not match)", "避免意外触发 - research.com（不应匹配）"),
          input: "https://research.com/search-results",
          expected: null
        },
        {
          name: t("Avoid accidental trigger - searchengine (should not match)", "避免意外触发 - searchengine（不应匹配）"),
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
    }
  ];
}

function createSuite(locale) {
  const t = (en, zh) => (locale === "zh-CN" ? zh : en);
  const configTestCases = makeTestCases(t);
  const filename = `example_config.${locale}.txt`;

  function runSingleTest({ input, expected }, configContent) {
    try {
      const [step] = testRedirectChain(input, configContent, 1);
      if (!step || step.type === "final") {
        return {
          success: expected === null,
          result: null,
          message: step?.message ?? t("No redirect result", "没有重定向结果")
        };
      }
      if (step.type === "single") {
        return {
          success: step.targetUrl === expected,
          result: step.targetUrl,
          message: t(`Matched rule: ${step.pattern}`, `匹配规则: ${step.pattern}`)
        };
      }
      if (step.type === "multiple") {
        const result = step.matches.map(match => match.url);
        if (!Array.isArray(expected)) {
          const message = t(
            `Expected single result, but found ${result.length} matching rules`,
            `期望单个结果，但找到 ${result.length} 个匹配规则`
          );
          return { success: false, result, message, isMultiple: true };
        }
        const success = expected.every(url => result.includes(url)) && result.every(url => expected.includes(url));
        const message = t(`Found ${result.length} matching rules`, `找到 ${result.length} 个匹配规则`);
        return { success, result, message, isMultiple: true };
      }
      return { success: false, result: null, message: t("Unknown redirect type", "未知的重定向类型") };
    } catch (error) {
      return { success: false, result: null, message: `${t("Test execution error", "测试执行错误")}: ${error.message}` };
    }
  }

  function runAllTests({ quiet = false } = {}) {
    let config;
    try {
      config = fs.readFileSync(path.join(__dirname, filename), "utf8");
    } catch (error) {
      console.error(`${t("Unable to load", "无法加载")} ${filename}: ${error.message}`);
      return { passed: 0, failed: 1, total: 0, error: error.message };
    }

    if (!quiet) {
      const lines = config.trimEnd().split("\n");
      const rules = lines.filter(line => line.trim() && !line.trim().startsWith("#"));
      console.log(`AutoRedirect · ${filename} · ${t("Rule lines", "规则行数")}: ${rules.length}`);
    }

    const results = [];
    for (const { category, tests } of configTestCases) {
      if (!quiet) console.log(`\n📂 ${category}`);
      for (const test of tests) {
        const { success, result: actual, message } = runSingleTest(test, config);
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

    // Each case checks only the first step, so hitting the one-step limit is expected.
    Logger.setLevel(Logger.LEVELS.ERROR);
    const quiet = args.includes("--quiet") || args.includes("-q");
    if (runAllTests({ quiet }).failed) process.exitCode = 1;
  }

  return { main, runAllTests, runSingleTest, configTestCases };
}

module.exports = createSuite;
