#!/usr/bin/env node
// Check the built handbook on loopback. No real clipboard or user profile is touched.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { getPuppeteer } = require("./test_browser");
const { parseRedirectRules, simulate } = require("../src/script/redirect-engine");

const dist = path.resolve(__dirname, "../docs/.vitepress/dist");
const prefix = "/AutoRedirect/";

async function checkSearch(page, locale) {
  const queries = [
    ["域名迁移", "move a domain", "test-cases/#migration"],
    ["不生效", "not redirecting", "troubleshooting.html#not-working"],
    ["开启自动跳转", "enable auto redirect", "guide.html#save"],
    ["文件权限", "file access", "troubleshooting.html#files"],
    ["####", "####", "configuration.html#syntax"],
    ["恢复", "restore", "troubleshooting.html#restore"]
  ];
  await page.click(".DocSearch-Button");
  await page.waitForSelector("input[type=search]", { visible: true });
  for (const [cn, en, target] of queries) {
    const query = locale ? cn : en;
    await page.$eval("input[type=search]", el => el.select());
    await page.keyboard.press("Backspace");
    await page.keyboard.sendCharacter(query);
    const top = () => document.querySelector("#localsearch-item-0 a")?.getAttribute("href");
    const expected = prefix + locale + target;
    try {
      await page.waitForFunction(
        url => document.querySelector("#localsearch-item-0 a")?.getAttribute("href") === url,
        { timeout: 4000 },
        expected
      );
    } catch {
      assert.equal(await page.evaluate(top), expected, query);
    }
  }
  await page.keyboard.press("Enter");
  await page.waitForSelector("#restore", { visible: true });
  assert.equal(new URL(page.url()).hash, "#restore");
}

async function copy(page, selector) {
  await page.evaluate(() => {
    window.copiedText = null;
  });
  await page.click(selector);
  await page.waitForFunction(() => window.copiedText !== null);
  return page.evaluate(() => window.copiedText);
}

async function checkGuide(page) {
  const rule = await copy(page, ".doc-snippet .doc-copy");
  const inputs = await copy(page, ".migration-test .doc-copy");
  const [yes, no] = inputs.split("\n");
  assert.equal(rule, "=https://old.example.com/*####https://new.example.com/{1}");
  assert.equal(inputs, "https://old.example.com/docs/start?lang=zh\nhttps://other.example.com/docs/start");
  const rules = parseRedirectRules(rule);
  const target = simulate(yes, rules).steps.at(-1).url;
  assert.equal(target, await page.$eval(".migration-test tr td:nth-child(2) code", el => el.textContent));
  assert.equal(simulate(no, rules).status, "unmatched");
  assert.equal(await page.$$eval(".outline-link", links => links.length), 3);
  await page.evaluate(() => {
    window.denyCopy = true;
  });
  await page.click(".migration-test .doc-copy");
  await page.waitForSelector(".copy-manual textarea:focus");
  assert.equal(
    await page.evaluate(() => {
      const el = document.activeElement;
      return el.value.slice(el.selectionStart, el.selectionEnd);
    }),
    inputs
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector(".migration-test .doc-copy:focus");
}

async function checkExamples(page) {
  const examples = await page.$$eval(".vp-doc h2", headings =>
    headings.map(h => {
      const rule = h.parentNode.querySelector("#" + h.id + " ~ .snippet-rule");
      const inputs = rule.nextElementSibling;
      const results = inputs.nextElementSibling.querySelectorAll("tbody td:last-child");
      return {
        id: h.id,
        rule: rule.querySelector("pre").textContent,
        inputs: inputs.querySelector("pre").textContent.split("\n"),
        expected: Array.from(results, cell => cell.querySelector("code")?.textContent || cell.textContent)
      };
    })
  );
  assert.equal(examples.length, 11);
  assert.equal(await copy(page, ".snippet-inputs .doc-copy"), examples[0].inputs.join("\n"));
  assert.equal(examples.flatMap(item => item.inputs).length, 40);
  for (const { id, rule, inputs, expected } of examples) {
    assert.equal(inputs.length, expected.length, id);
    const parsed = parseRedirectRules(rule);
    inputs.forEach((url, i) => {
      const result = simulate(url, parsed);
      if (/^(未命中|No match)/.test(expected[i])) assert.equal(result.status, "unmatched", url);
      else if (/^(待选择|Choose between)/.test(expected[i])) {
        assert.equal(result.status, "multiple", url);
        assert.deepEqual(
          result.steps[0].matches.map(m => new URL(m.url).hostname),
          ["www.google.com", "www.bing.com", "www.yahoo.com"]
        );
      } else {
        assert.equal(result.status, "redirected", url);
        assert.equal(result.steps.at(-1).url, expected[i], url);
      }
    });
  }
}

function checkLegacy(locale, sections) {
  const txt = "example_config." + (locale ? "zh-CN" : "en") + ".txt";
  const download = fs.readFileSync(path.join(dist, txt));
  assert.deepEqual(download, fs.readFileSync(path.join(__dirname, "../docs/public", txt)));
  assert.equal(parseRedirectRules(download.toString("utf8")).length, 27, txt);
  const slugs = [
    "exact-match",
    "prefix-match",
    "simple-string-match",
    "template-replace",
    "smart-url-extraction",
    "local-file",
    "multiple-results",
    "suffix-match"
  ];
  slugs.forEach((slug, i) => {
    const file = path.join(dist, locale, "test-cases", "0" + (i + 1) + "-" + slug + ".html");
    const html = fs.readFileSync(file, "utf8");
    assert.ok(html.includes('content="0;url=' + prefix + locale + "test-cases/#" + slug + '"'), file);
    assert.ok(sections.get(prefix + locale + "test-cases/").includes(slug), slug);
  });
  const legacy = locale
    ? ["使用指南", "试着迁移一个域名", "测试结果怎么看", "保存、暂停和恢复", "从旧版升级"]
    : [
        "getting-started",
        "try-a-domain-migration",
        "read-the-results",
        "save-pause-and-restore",
        "upgrading-from-an-earlier-version"
      ];
  for (const id of [...legacy, "troubleshooting"])
    assert.ok(sections.get(prefix + locale + "guide.html").includes(id), id);
}

async function checkLocale(page, origin, locale) {
  const sections = new Map();
  const links = new Set();
  for (const route of ["guide.html", "", "test-cases/", "configuration.html", "install.html", "troubleshooting.html"]) {
    const url = prefix + locale + route;
    await page.setViewport({ width: 1536, height: 1024 });
    await page.goto(origin + url, { waitUntil: "load" });
    await page.waitForSelector(".VPNavBar");
    await page.evaluate(() => document.fonts.ready);
    sections.set(url, await page.$$eval("[id]", list => list.map(el => el.id)));
    const local = await page.$$eval("main a, .related a, .VPSidebar a, .VPNavBarMenu a, .handbook-home a", list =>
      list.filter(a => a.origin === location.origin).map(a => a.pathname + a.hash)
    );
    local.forEach(href => links.add(href));
    if (route === "guide.html") await checkGuide(page);
    if (route === "test-cases/") await checkExamples(page);
    if (!route) {
      await page.click(".choices button:nth-child(2)");
      await page.waitForSelector('.preview a[href$="#environment"]');
      assert.equal(
        await page.$eval(".preview dd:last-child", el => el.textContent),
        "https://staging.example.com/reports"
      );
    }
    for (const width of [1920, 1280, 960, 768, 390, 320]) {
      await page.setViewport({ width, height: 850 });
      const actual = await page.evaluate(() => document.documentElement.scrollWidth);
      assert.equal(actual, width, url + " at " + width + "px");
    }
    if (route === "guide.html") {
      await page.focus(".VPLocalNav button.menu");
      await page.keyboard.press("Enter");
      await page.waitForSelector(".VPSidebar.open");
      await page.keyboard.press("Escape");
      await page.waitForSelector(".VPSidebar.open", { hidden: true });
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
      await page.waitForSelector("html.dark");
      await page.setViewport({ width: 1440, height: 900 });
      await checkSearch(page, locale);
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
    }
  }
  checkLegacy(locale, sections);
  for (const link of links) {
    const [route, anchor] = link.split("#");
    assert.ok(sections.has(route), link);
    if (anchor) assert.ok(sections.get(route).includes(decodeURIComponent(anchor)), link);
  }
  console.log(
    "PASS",
    locale || "en/",
    "6 pages, 6 searches, clipboard fallback, 40 simulations, 8 redirects,",
    links.size,
    "links"
  );
}

async function checkPages(origin) {
  const browser = await getPuppeteer().launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
    args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", msg => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          async writeText(text) {
            if (window.denyCopy) throw new Error("Clipboard disabled");
            window.copiedText = text;
          }
        }
      });
    });
    await checkLocale(page, origin, "zh/");
    await checkLocale(page, origin, "");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

async function run() {
  const { preview } = await import("vite");
  const { default: config } = await import("../docs/.vitepress/preview.mjs");
  assert.equal(config.preview.host, "127.0.0.1");
  const server = await preview({
    ...config,
    configFile: false,
    root: path.resolve(__dirname, "../docs"),
    preview: { ...config.preview, port: 0 }
  });
  try {
    const { address, port } = server.httpServer.address();
    assert.equal(address, "127.0.0.1");
    const origin = "http://" + address + ":" + port;
    assert.equal((await fetch(origin + prefix + "missing.html")).status, 404);
    for (const name of ["example_config.en.txt", "example_config.zh-CN.txt"]) {
      const response = await fetch(origin + prefix + name);
      assert.equal(response.status, 200, name);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(dist, name)));
    }
    await checkPages(origin);
  } finally {
    await server.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
