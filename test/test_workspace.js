#!/usr/bin/env node
const assert = require("node:assert/strict");
const { launch, command } = require("./test_browser");
const fs = require("node:fs/promises");
const path = require("node:path");

const one = "=https://old.example.com/*####https://new.example.com/{1}";
const input = "https://old.example.com/docs/start?lang=zh";
const second = one.replace("new.", "test.");
const lines = [
  "# Domain migration",
  one,
  "=https://legacy.example.com/*/page/*####https://docs.example.com/{1}/view/{2}",
  "",
  "# Development",
  "=https://app.example.com/*####https://staging.example.com/{1}",
  "^https://api.example.com/####https://sandbox.example.com/",
  "",
  "# Documentation",
  "=https://docs.example.org/*####https://preview.example.org/{1}",
  "=https://guide.example.org/*####https://preview.example.org/guide/{1}",
  "",
  "# External links",
  "go.example.com/?target=####",
  "",
  "# Testing",
  "=https://test.example.org/*####https://qa.example.org/{1}",
  "=https://beta.example.org/*####https://app.example.org/beta/{1}",
  "",
  "# Choose a target",
  "=https://search.example.org/*####https://east.example.com/{1}",
  "=https://search.example.org/*####https://west.example.com/{1}"
];

async function screenshot(page, lang, name) {
  if (!process.env.AR_SCREENSHOTS) return;
  await fs.mkdir(process.env.AR_SCREENSHOTS, { recursive: true });
  await page.screenshot({ path: path.join(process.env.AR_SCREENSHOTS, lang + "-" + name + ".png") });
}

async function fill(page, selector, text) {
  await page.$eval(
    selector,
    (field, value) => {
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    },
    text
  );
}

async function ready(page) {
  await page.waitForSelector("#extension_enabled_switch:enabled");
}

async function saved(page, text) {
  await page.waitForFunction(
    async expected => {
      const { jump_list } = await chrome.storage.local.get("jump_list");
      return jump_list === expected && !document.querySelector("#extension_enabled_switch").disabled;
    },
    {},
    text
  );
}

async function checkLayout(p, lang) {
  const rules = Array.from({ length: 100 }, (_, i) => lines[i] ?? "# " + i + " " + "i".repeat(310));
  await fill(p, "#jump_list", rules.join("\n"));
  await fill(p, "#test_url", input);
  await p.click("#test_redirect");
  await p.click("#jump_list");
  for (const factor of [1.25, 2, 1]) {
    await p.evaluate(async factor => {
      const tab = await chrome.tabs.getCurrent();
      await chrome.tabs.setZoom(tab.id, factor);
    }, factor);
    await p.waitForFunction(scale => Math.abs(innerWidth * scale - 1440) < 2, {}, factor);
    assert(
      await p.evaluate(
        () =>
          document.body.scrollWidth === innerWidth &&
          !document.getElementById("rules").hidden &&
          document.activeElement.id === "jump_list"
      )
    );
  }
  await p.$eval("#jump_list", field => {
    field.scrollTop = 440;
    field.scrollLeft = 170;
    field.setSelectionRange(1500, 1507);
  });
  let selection = [1500, 1507];
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [2560, 1440],
    [3440, 1440],
    [1025, 680],
    [1024, 680],
    [1023, 680],
    [800, 600],
    [360, 480],
    [1280, 720]
  ]) {
    await p.setViewport({ width, height });
    const sizes = await p.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const get = id => document.getElementById(id);
      const field = get("jump_list");
      return {
        full: document.body.scrollWidth,
        doc: document.documentElement.scrollHeight,
        rules: get("rules").offsetWidth,
        tests: get("tests").offsetWidth,
        selection: [field.selectionStart, field.selectionEnd],
        x: field.scrollLeft,
        y: field.scrollTop,
        mirrorX: get("highlight_layer").scrollLeft,
        mirrorY: get("highlight_layer").scrollTop,
        gutter: get("line_numbers").scrollTop,
        count: field.value.split("\n").length
      };
    });
    assert.equal(sizes.full, width);
    if (height >= 600) assert.equal(sizes.doc, height);
    assert.equal(sizes.count, 100);
    assert.deepEqual(sizes.selection, selection);
    assert.equal(sizes.rules + sizes.tests, width);
    assert(Math.abs(sizes.rules - (width < 1024 ? width : width * 0.6)) <= 1);
    assert.equal(sizes.x, sizes.mirrorX);
    assert.equal(sizes.y, sizes.mirrorY);
    assert.equal(sizes.y, sizes.gutter);
    if (width === 360) {
      await p.focus('#views [data-view="rules"]');
      await p.keyboard.press("ArrowRight");
      await p.waitForSelector("#test_result [data-line]", { visible: true });
      assert((await p.$eval("#test_url", field => field.getBoundingClientRect().top)) <= 170);
      assert((await p.$eval("#test_result .destination", el => el.getBoundingClientRect().bottom)) <= height);
      await screenshot(p, lang, "narrow");
      assert(await p.evaluate(() => document.body.scrollWidth === innerWidth));
      await p.focus("#test_result [data-line]");
      await p.keyboard.press("Enter");
      assert.equal(await p.evaluate(() => document.activeElement.id), "jump_list");
      assert.equal(await p.$eval("#jump_list", f => f.value.slice(f.selectionStart, f.selectionEnd)), one);
      await p.focus("#return_result");
      await p.keyboard.press("Enter");
      assert.equal(await p.evaluate(() => document.activeElement.dataset.line), "2");
      const start = rules[0].length + 1;
      selection = [start, start + one.length];
      await p.focus('#views [data-view="tests"]');
      await p.keyboard.press("ArrowLeft");
    }
  }
  const session = await p.createCDPSession();
  await session.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] });
  await p.waitForFunction(() => matchMedia("(forced-colors: active)").matches);
  assert.equal(await p.$eval("#highlight_layer", node => getComputedStyle(node).display), "none");
  assert.notEqual(await p.$eval("#jump_list", node => getComputedStyle(node).color), "rgba(0, 0, 0, 0)");
  await session.send("Emulation.setEmulatedMedia", { features: [] });
  await session.detach();
  await p.addStyleTag({ content: "#jump_list,.highlight-layer { font-family: Arial !important; }" });
  for (const prefix of ["=", "^", "*"]) {
    await fill(p, "#jump_list", prefix + "https://example.org/" + "i".repeat(900) + "####https://test.example.com");
    const ok = await p.evaluate(() => {
      const field = document.getElementById("jump_list");
      const mirror = document.getElementById("highlight_layer");
      return (
        Math.abs(field.scrollWidth - mirror.scrollWidth) <= 1 &&
        getComputedStyle(field).font === getComputedStyle(mirror).font
      );
    });
    assert(ok, "Caret and mirror widths must agree for " + prefix);
  }
  console.log(lang, "PASS responsive columns, narrow tabs, long lines, mirrored selection and scroll");
}

async function test(lang) {
  const { browser, options: p } = await launch({ lang });
  const errors = [];
  p.on("pageerror", err => errors.push(err.message));
  const value = selector => p.$eval(selector, field => field.value);
  const edit = text => fill(p, "#jump_list", text);
  try {
    await ready(p);
    const locale = await p.evaluate(() => chrome.i18n.getUILanguage());
    console.log("Testing", locale, await browser.version());
    assert.equal(locale.split("-")[0], lang.split("-")[0]);
    assert.equal(await value("#jump_list"), "");
    assert.equal(await p.$eval("#extension_enabled_switch", field => field.checked), false);
    assert.deepEqual(
      await p.evaluate(() =>
        [...document.querySelectorAll("[data-i18n]")].filter(n => !n.textContent.trim()).map(n => n.dataset.i18n)
      ),
      []
    );
    await screenshot(p, lang, "empty");
    await p.focus("#help");
    await p.keyboard.press("Enter");
    await p.waitForSelector("#dialog[open]");
    await p.keyboard.press("Escape");
    assert.equal(await p.evaluate(() => document.activeElement.id), "help");
    await p.click("#insert_example");
    assert.equal(await value("#jump_list"), one);
    assert.equal(await value("#test_url"), input);
    await p.click("#batch_test_redirect");
    const statuses = () => p.$$eval("#batch_result [data-status]", els => els.map(el => el.dataset.status));
    assert.deepEqual(await statuses(), ["redirected", "unmatched"]);
    await p.click("#mode_single");
    await p.click("#test_redirect");
    await p.click("#test_result [data-line]");
    assert.equal(await p.evaluate(() => document.activeElement.id), "jump_list");
    await p.click("#btn_comment_toggle");
    assert.equal(await value("#jump_list"), "# " + one);
    assert(await p.$("#test_result .stale:not([hidden])"));
    await p.click("#btn_comment_toggle");
    await p.click("#templates");
    await p.click(".template:nth-of-type(2)");
    assert.equal(await value("#test_url"), input);
    assert((await value("#jump_list")).startsWith(one + "\n"));
    await p.click("#templates");
    await p.click(".template:nth-of-type(3)");
    assert.equal((await value("#jump_list")).split("\n").length, 3);
    await edit(one + "\nbroken");
    await p.click("#save");
    assert.equal(await p.$eval("#jump_list", f => f.value.slice(f.selectionStart, f.selectionEnd)), "broken");
    assert.equal(await p.evaluate(async () => (await chrome.storage.local.get("jump_list")).jump_list), "");
    await p.click("#test_redirect");
    assert(await p.$("#test_result .skipped"));
    await p.click("#test_result details summary");
    await p.waitForFunction(() => document.querySelector("#test_result .logs").textContent.includes("lang=zh"));
    await p.evaluate(() => {
      Object.defineProperty(navigator.clipboard, "writeText", {
        value: async text => {
          window.copied = text;
        }
      });
    });
    await p.click("#test_result .actions button");
    const copied = await p.evaluate(() => window.copied);
    assert(copied && !copied.includes("lang=zh") && !copied.includes("old.example"));
    await p.click("#test_result .actions button:last-child");
    assert(!(await p.$eval("#test_result .logs", n => n.textContent)).includes("lang=zh"));
    console.log(lang, "PASS first run, templates, selection, invalid line, stale results, log redaction");
    const headings = ["域名迁移", "开发环境", "文档预览", "中转链接", "测试站点", "多目标选择"];
    const sample = lines
      .map(line => (lang === "zh-CN" && line.startsWith("#") ? "# " + headings.shift() : line))
      .join("\n");
    await edit(sample);
    await p.click("#test_redirect");
    await p.click("#save");
    await saved(p, sample);
    assert.equal(
      await p.$eval("#switch_status", el => el.textContent),
      await p.evaluate(() => chrome.i18n.getMessage("ui_paused", ["11"]))
    );
    await p.click("#extension_enabled_switch");
    await p.waitForFunction(() => document.querySelector("#extension_enabled_switch:checked:enabled"));
    await p.waitForSelector("#notice[hidden]");
    assert.equal(await p.$eval("#test_url", field => field.getBoundingClientRect().top), 104);
    assert.equal(await p.$eval("#jump_list", field => field.getBoundingClientRect().top), 48);
    assert.equal(await p.$$eval("#test_result .step .step-target", rows => rows.length), 0);
    await screenshot(p, lang, "desktop");
    await p.click("#mode_batch");
    await edit(
      [
        one,
        "=https://a.example/####https://b.example/",
        "=https://b.example/####https://a.example/",
        ...lines.slice(-2)
      ].join("\n")
    );
    await fill(
      p,
      "#batch_urls",
      [input, "https://other.example.com/", "https://a.example/", "https://search.example.org/q", "bad url"].join("\n")
    );
    await p.click("#batch_test_redirect");
    await p.waitForSelector('.batch-item[data-input-line="5"]');
    assert.deepEqual(await statuses(), ["redirected", "unmatched", "cycle", "multiple", "error"]);
    assert.equal(await p.$eval(".batch-item summary .destination", n => n.textContent), input.replace("old.", "new."));
    assert.match(await p.$eval("#switch_status", n => n.textContent), /11/);
    assert.match(await p.$eval("#draft_status", n => n.textContent), /5/);
    await screenshot(p, lang, "batch");
    await checkBatchLayout(p, lang);
    await p.click('.batch-item[data-input-line="3"] summary');
    await p.waitForSelector(".batch-item[open] [data-line]");
    await p.click('.batch-item[data-input-line="5"] summary');
    assert.equal(await p.$("[data-retry]"), null);
    assert.equal(await p.$$eval(".batch-item[open]", rows => rows.length), 2);
    await p.keyboard.press("Escape");
    await p.focus('.batch-item[data-input-line="3"] summary');
    await p.keyboard.press("Escape");
    assert.equal(await p.$(".batch-item[open]"), null);
    await checkInputRecovery(p, lang);
    await p.click("#mode_single");
    await checkDestinations(p);
    console.log(lang, "PASS mixed batch results and keyboard disclosure");

    // Hold the acknowledgement for A until B has been typed.
    await edit(one);
    await p.evaluate(() => {
      const post = chrome.runtime.sendMessage.bind(chrome.runtime);
      window.writes = 0;
      chrome.runtime.sendMessage = async msg => {
        const reply = await post(msg);
        if (msg.type === "saveRules") {
          window.writes++;
          if (window.writes === 1)
            await new Promise(resolve => {
              window.ack = resolve;
            });
        }
        return reply;
      };
      const field = document.getElementById("jump_list");
      field.focus();
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "s", ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await p.waitForFunction(() => window.ack);
    await edit(second);
    await p.evaluate(() => window.ack());
    await saved(p, one);
    assert.equal(await value("#jump_list"), second);
    assert.equal(await p.evaluate(() => window.writes), 1);
    await p.click("#save");
    await saved(p, second);
    assert.equal(await p.evaluate(() => window.writes), 2);
    await edit("changed####different");
    await p.click("#history");
    await p.click("#dialog_actions .primary");
    await p.click("#dialog_actions .primary");
    assert.equal(await value("#jump_list"), one);
    await saved(p, second);
    await p.click("#restore");
    await p.click("#dialog_actions .primary");
    assert.equal(await value("#jump_list"), second);
    await p.click("#history");
    await p.click("#dialog_actions .danger");
    await p.click("#dialog_actions .primary");
    await p.waitForFunction(async () => (await chrome.storage.local.get("rulesBackup")).rulesBackup === null);
    await ready(p);
    console.log(lang, "PASS delayed save acknowledgement, backup preview, restore and delete");
    await checkWindows(browser, p);
    await checkRefresh(p, lang);
    await checkFailures(p, lang);
    await checkLayout(p, lang);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

async function checkBatchLayout(p, lang) {
  for (const width of [1280, 1024, 360, 1440]) {
    await p.setViewport({ width, height: width === 360 ? 480 : 900 });
    await p.waitForSelector(".batch-item", { visible: true });
    const layout = await p.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      const test = document.querySelector("#test_body");
      return {
        width: document.body.scrollWidth,
        header: box("header").height,
        overflow: test.scrollWidth - test.clientWidth,
        gap: box(".edit-input").left - box(".invalid-input .test-source").right,
        toolsVisible: box("#rule_tools").width > 0
      };
    });
    assert.equal(layout.width, width);
    assert.equal(layout.overflow, 0);
    assert(layout.gap >= 0, "The edit button must not obscure a test URL");
    assert.equal(layout.toolsVisible, width >= 1024);
    if (width >= 1024) assert.equal(layout.header, 48);
    if (width !== 1440) await screenshot(p, lang, "batch-" + width);
  }
}

async function checkDestinations(p) {
  async function run(rules, url = input) {
    await fill(p, "#jump_list", rules);
    await fill(p, "#test_url", url);
    await p.click("#test_redirect");
  }
  await run("# test\n" + one.replace("new.example.com", "new.example.com:99999"));
  assert(await p.$('#test_result [data-status="error"]'));
  assert(await p.$('#test_result [data-line="2"]'));
  assert.equal(await p.$("#test_result [data-retry], #test_result .redirected"), null);
  await run(one + "\n=https://new.example.com/*####https://final.example.com/{1}");
  assert.equal(await p.$$eval("#test_result .step-target", els => els.length), 2);
  assert.equal(await p.$eval("#test_result .destination", el => el.textContent), input.replace("old.", "final."));
  await run("=/docs/*/*.html####https://example.org/{2}/{3}", "file:///Users/name/docs/guide/start.html");
  assert.equal(await p.$eval("#test_result .capture-values", el => el.textContent), "{1}/{2} = guide · {3} = start");
  await run(one.replace("https://new.example.com", "custom://app"));
  assert(await p.$("#test_result .simulation"));
  assert.equal(await p.$("#test_result .redirected"), null);
  await p.click("#mode_batch");
  await fill(p, "#batch_urls", input);
  await p.click("#batch_test_redirect");
  assert(await p.$(".batch-item summary .simulation"));
  const summary = await p.$eval("#batch_summary", el => el.textContent);
  assert(summary.includes(await p.evaluate(() => chrome.i18n.getMessage("ui_simulationOnly"))));
  assert(!summary.includes(await p.evaluate(() => chrome.i18n.getMessage("ui_batch_redirected"))));
  await p.click("#mode_single");
  console.log("PASS invalid targets, full chain, legacy capture labels and simulation-only protocols");
}

async function checkInputRecovery(p, lang) {
  await p.click('[data-edit-input="5"]');
  await screenshot(p, lang, "edit-input");
  const repeated = [input, "", "bad url", "  bad url  "].join("\n");
  await fill(p, "#batch_urls", repeated);
  assert(await p.$('[data-edit-input="5"]:disabled'));
  await p.click("#batch_test_redirect");
  assert.equal(await p.$$eval(".batch-item", rows => rows.length), 3);
  await p.focus('[data-edit-input="4"]');
  await p.keyboard.press("Enter");
  const selection = await p.evaluate(() => {
    const field = document.activeElement;
    return [field.id, field.selectionStart, field.value.slice(field.selectionStart, field.selectionEnd)];
  });
  assert.deepEqual(selection, ["batch_urls", repeated.lastIndexOf("  bad url"), "  bad url  "]);
  assert(await p.$("#batch_result .stale[hidden]"));
  await p.keyboard.type("https://other.example/");
  assert(await p.$("#batch_result .stale:not([hidden])"));
  await p.click("#batch_test_redirect");
  assert(await p.$('.batch-item[data-input-line="4"][data-status="unmatched"]'));

  await p.evaluate(() => {
    const simulate = RedirectEngine.simulate;
    RedirectEngine.simulate = (...args) => {
      RedirectEngine.simulate = simulate;
      return { status: "error", errorKind: "execution", steps: [], logs: [] };
    };
  });
  await p.click("#batch_test_redirect");
  await p.click('.batch-item[data-input-line="1"] summary');
  await p.waitForSelector("[data-retry]");
  await p.click("[data-retry]");
  assert(await p.$('.batch-item[open][data-status="redirected"]'));
  assert(await p.$('[data-edit-input="3"]'));
  await p.click("#mode_single");
  await fill(p, "#test_url", "bad url");
  await p.click("#test_redirect");
  await p.click("#test_result [data-edit-input]");
  assert.equal(await p.evaluate(() => document.activeElement.id), "test_url");
  await fill(p, "#test_url", input);
  await p.click("#mode_batch");
}

async function checkRefresh(p, lang) {
  const crlf = one + "\r\n# legacy\r\n";
  await p.evaluate(text => chrome.storage.local.set({ jump_list: text, jump_list_auto: 0 }), crlf);
  await p.waitForFunction(text => document.getElementById("jump_list").value === text, {}, crlf.replaceAll("\r", ""));
  await ready(p);
  await fill(p, "#test_url", input);
  await p.click("#test_redirect");
  await p.waitForSelector('#test_result [data-status="redirected"]');
  await p.click("#extension_enabled_switch");
  await p.waitForSelector("#extension_enabled_switch:enabled:checked");
  assert(await p.$("#test_result .stale[hidden]"), "CRLF toggle must keep simulation");
  await p.evaluate(() => chrome.storage.local.set({ jump_list_auto: 0 }));
  await p.waitForSelector("#extension_enabled_switch:enabled:not(:checked)");
  assert.equal(
    await p.$eval("#switch_status", el => el.textContent),
    await p.evaluate(() => chrome.i18n.getMessage("ui_paused", ["1"]))
  );
  assert(await p.$("#notice[hidden]"), "An external toggle supersedes the previous success notice");
  assert.equal(await p.evaluate(async () => (await chrome.storage.local.get("jump_list")).jump_list), crlf);
  await fill(p, "#jump_list", second);
  await p.evaluate(async () => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async message => {
      if (message.type === "getConfigState") {
        chrome.runtime.sendMessage = send;
        await new Promise(resolve => {
          window.releaseRefresh = resolve;
        });
      }
      return send(message);
    };
    await chrome.storage.local.set({ jump_list_auto: 1 });
  });
  await p.waitForFunction(() => !!window.releaseRefresh);
  assert(await p.$("#save:disabled"));
  assert(await p.$("#extension_enabled_switch:disabled"));
  await p.keyboard.down("Control");
  await p.keyboard.press("s");
  await p.keyboard.up("Control");
  assert(await p.$("#notice:not([hidden])"));
  assert(await p.$("#switch_status:not(:empty)"));
  await p.evaluate(() => window.releaseRefresh());
  await ready(p);
  assert(await p.$("#save:enabled"));
  assert.equal(await p.$eval("#jump_list", el => el.value), second);
  assert.equal(await p.evaluate(async () => (await chrome.storage.local.get("jump_list")).jump_list), crlf);
  await p.click("#save");
  await saved(p, second);
  await p.click("#history");
  await p.click("#dialog_actions .primary");
  assert.equal(await p.$eval("#jump_list", el => el.value), crlf.replaceAll("\r", ""));
  await p.click("#save");
  await saved(p, crlf);
  console.log(lang, "PASS delayed cross-window refresh, toggle and verbatim CRLF restore");
}

async function checkFailures(p, lang) {
  await p.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.failNext = "write";
    window.saveCalls = 0;
    chrome.runtime.sendMessage = async message => {
      if (message.type !== "saveRules") return send(message);
      window.saveCalls++;
      if (window.failNext === "write") return { ok: false, error: "write" };
      if (window.failNext === "read") return { ok: false, error: "read" };
      const response = await send(message);
      if (window.failNext === "ack") throw new Error("Dropped response");
      return response;
    };
  });
  await fill(p, "#jump_list", one);
  await p.click("#save");
  await p.waitForSelector("#dialog[open]");
  assert(await p.$("#notice[hidden]"), "Avoid announcing the same failure twice");
  await screenshot(p, lang, "save-error");
  await p.keyboard.press("Escape");
  await p.waitForSelector("#notice_action", { visible: true });
  assert.equal(await p.$eval("#jump_list", f => f.value), one);
  await p.evaluate(() => {
    window.failNext = "read";
  });
  await p.click("#save");
  await p.waitForSelector("#notice_action:not([hidden])");
  await fill(p, "#jump_list", second);
  assert(await p.$("#save:disabled"));
  await p.click("#notice_action");
  await ready(p);
  assert.equal(await p.$eval("#jump_list", f => f.value), second);
  await p.evaluate(() => {
    window.failNext = "ack";
  });
  await p.click("#save");
  await p.waitForSelector("#notice_action:not([hidden])");
  await p.click("#notice_action");
  await saved(p, second);
  assert.equal(await p.evaluate(() => window.saveCalls), 3);
  assert(await p.$("#save:disabled"));
  console.log(lang, "PASS write/read failures and lost confirmation without replay");
}

async function checkSwitchDuringSave(p, other) {
  const waitForSwitch = enabled =>
    p.waitForSelector("#extension_enabled_switch:enabled" + (enabled ? ":checked" : ":not(:checked)"));
  const change = enabled => command(other, "setAuto", { enabled });
  const review = async (draft, stored, attempts) => {
    await p.waitForSelector("#save:enabled");
    assert.equal(await p.$eval("#jump_list", field => field.value), draft);
    assert.equal(
      await p.$eval("#notice:not([hidden]) #notice_text", field => field.textContent),
      await p.evaluate(() => chrome.i18n.getMessage("ui_enabledChanged"))
    );
    assert(await p.$("#notice_action[hidden]"), "Only an explicit new save may submit this draft");
    assert.equal(await p.evaluate(() => window.attempts.length), attempts);
    await saved(p, stored);
  };
  await change(false);
  await waitForSwitch(false);
  await p.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    window.attempts = [];
    chrome.runtime.sendMessage = async message => {
      if (message.type !== "saveRules") return send(message);
      window.attempts.push(message.expectedEnabled);
      if (window.attempts.length === 1) {
        await new Promise(resolve => {
          window.releaseSave = resolve;
        });
      }
      if (window.failNextSave) {
        window.failNextSave = false;
        return { ok: false, error: "write" };
      }
      return send(message);
    };
  });

  // Deliver the save to the real background only after the competing toggle.
  await fill(p, "#jump_list", second);
  await p.click("#save");
  await p.waitForFunction(() => !!window.releaseSave);
  await change(true);
  await p.evaluate(() => window.releaseSave());
  await waitForSwitch(true);
  await review(second, one, 1);
  await p.click("#save");
  await saved(p, second);
  assert.deepEqual(await p.evaluate(() => window.attempts), [false, true]);

  await fill(p, "#jump_list", "");
  await p.click("#save");
  await p.click('#dialog_body input[type="checkbox"]');
  await change(false);
  await waitForSwitch(false);
  await p.click("#dialog_actions .primary");
  await review("", second, 2);

  await fill(p, "#jump_list", one);
  for (const enabled of [true, false]) {
    await p.evaluate(() => {
      window.failNextSave = true;
    });
    await p.click("#save");
    await p.waitForSelector("#dialog[open]");
    await change(enabled);
    await waitForSwitch(enabled);
    await p.click(enabled ? "#dialog_actions .primary" : "#dialog_actions .danger");
    await review(one, second, enabled ? 3 : 4);
  }
  assert.equal((await command(other, "getConfigState")).backup.text, one);
  await p.click("#save");
  await saved(p, one);
  console.log("PASS switch changes during dispatch, clear confirmation and both write retries");
}

async function checkWindows(browser, p) {
  const editor = "#jump_list";
  const other = await browser.newPage();
  await other.goto(p.url());
  await ready(other);
  await fill(p, editor, "draft####mine");
  await fill(other, editor, one);
  await other.click("#save");
  await saved(other, one);
  await p.bringToFront();
  await p.waitForSelector("#notice_action:not([hidden])");
  await p.click("#save");
  await p.waitForSelector("#dialog[open] .diff");
  await p.click("#dialog_actions .primary");
  assert.equal(await p.$eval(editor, f => f.value), "draft####mine");
  await saved(p, one);
  await checkSwitchDuringSave(p, other);
  await other.close();
  await fill(p, editor, "");
  await p.click("#save");
  await p.keyboard.press("Escape");
  await saved(p, one);
  await p.click("#save");
  await p.click("#dialog_actions .primary");
  await saved(p, "");
  await p.reload();
  await ready(p);
  assert.equal(await p.$eval(editor, f => f.value), "");
  assert(await p.$("#welcome[hidden]"), "A deliberately cleared list must stay blank after reload");
  console.log("PASS multi-window conflict, clearing, cancellation and reload");
}

(async () => {
  for (const lang of ["zh-CN", "en-US"]) await test(lang);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
