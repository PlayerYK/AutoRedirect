#!/usr/bin/env node
const assert = require("node:assert/strict");
const { launch } = require("./test_browser");

const source = "https://app.example.com/start";
const target = "https://app.example.com/welcome";
const rule = "=" + source + "####" + target;

async function test(lang) {
  const { browser, options: p } = await launch({ lang, extensionDir: process.argv[2] });
  const value = selector => p.$eval(selector, field => field.value);
  const fill = (selector, text) =>
    p.$eval(
      selector,
      (field, text) => {
        field.value = text;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      },
      text
    );
  const check = async (message, line) => {
    const state = await p.evaluate(
      (id, line) => ({
        message: document.querySelector("#generator_status").textContent,
        expected: chrome.i18n.getMessage("ui_generator" + id, [String(line)]),
        edit: document.querySelector("#generator_edit:not([hidden])")?.textContent,
        expectedEdit: line ? chrome.i18n.getMessage("ui_editLine", [String(line)]) : undefined,
        disabled: document.querySelector("#generator_insert").disabled
      }),
      message,
      line
    );
    assert(state.expected, message);
    assert.equal(state.message, state.expected);
    assert.equal(state.edit, state.expectedEdit);
    assert.equal(state.disabled, message !== "Ready");
  };
  try {
    await p.waitForSelector("#extension_enabled_switch:enabled");
    await p.click("#open_generator");
    await p.waitForSelector("#generator_source:focus");
    assert(await p.$("#generator_insert:disabled"));
    assert.equal(
      await p.$eval("#dialog_title", el => el.textContent),
      lang === "zh-CN" ? "只改一个网址" : "Redirect a single URL"
    );

    for (const [from, to, error] of [
      ["app.example.com", target, "Url"],
      ["http:///example.com", target, "Url"],
      [source, "file:///example.html", "Url"],
      [source, "https://example.org:65536", "Url"],
      ["https://user:secret@example.org/", target, "Url"],
      [source + "\n" + source, target, "OneLine"],
      [source, target + "####x", "OneLine"],
      [source + "*", target, "SourcePattern"],
      [source + "#", target, "SourcePattern"],
      [source, target + "/{1}", "Placeholder"],
      [source, source + "#nav", "Same"],
      [source, "https://APP.EXAMPLE.COM:443/start", "Same"],
      [source, "https://app.example.com/START", "Loop"]
    ]) {
      await fill("#generator_source", from);
      await fill("#generator_target", to);
      await check(error);
    }

    await fill("#generator_source", "HTTPS://App.example.com:443/目录/../欢迎?a=1&b=2");
    await fill("#generator_target", target + "#details");
    await check("Ready");
    const preview = await p.$eval("#generator_preview", el => el.textContent);
    assert.equal(preview, "=https://app.example.com/%E6%AC%A2%E8%BF%8E?a=1&b=2####" + target + "#details");
    await p.keyboard.press("Escape");
    assert.equal(await value("#jump_list"), "");

    // Keep other inputs untouched, and recheck a draft that changes after preview.
    await fill("#test_url", "https://example.com/");
    await fill("#jump_list", "# prior work");
    await p.click("#templates");
    await p.click("#template_generator");
    await fill("#generator_source", source);
    await fill("#generator_target", target);
    await check("Ready");
    await fill("#jump_list", "# comment\n" + rule);
    await p.click("#generator_insert");
    await check("Duplicate", 2);
    assert.equal(await value("#jump_list"), "# comment\n" + rule);
    for (const [existing, error] of [
      ["broken", "ErrorLine"],
      ["=" + source + "####/welcome", "Duplicate"],
      ["=" + source + "####https://example.org/", "Conflict"],
      ["=" + target + "####https://example.org/", "Chain"],
      ["=" + target + "####" + source, "Loop"]
    ]) {
      await fill("#jump_list", "# comment\n" + existing);
      await fill("#generator_target", target);
      await check(error, 2);
    }

    // A background update can move the conflict between preview and click.
    const conflict = "=" + source + "####https://other.example.org/";
    await fill("#jump_list", "# first\n# second\n" + conflict);
    await p.click("#generator_edit");
    await check("Conflict", 3);
    await p.click("#generator_edit");
    await p.waitForSelector("#jump_list:focus");
    assert.equal(
      await p.$eval("#jump_list", field => field.value.slice(field.selectionStart, field.selectionEnd)),
      conflict
    );
    assert.equal(await value("#jump_list"), "# first\n# second\n" + conflict);

    await fill("#jump_list", "# prior work");
    await p.click("#templates");
    await p.click("#template_generator");
    await fill("#generator_source", source);
    await p.setViewport({ width: 360, height: 600 });
    await fill("#generator_target", target + "?q=" + "q".repeat(150));
    await check("Ready");
    assert(await p.$eval("#dialog", el => el.scrollWidth === el.clientWidth));
    await fill("#generator_target", target);
    await p.click("#generator_insert");
    await p.waitForSelector("#jump_list:focus");
    assert.equal(await value("#jump_list"), "# prior work\n" + rule);
    assert.equal(await value("#test_url"), "https://example.com/");
    const results = await p.evaluate(url => {
      const rules = RedirectEngine.parseRedirectRules(document.querySelector("#jump_list").value);
      const hit = RedirectEngine.simulate(url, rules);
      const miss = RedirectEngine.simulate(url + "?mode=preview", rules);
      return [hit.steps[0].lineNumber, hit.steps.at(-1).url, miss.status];
    }, source);
    assert.deepEqual(results, [2, target, "unmatched"]);
    const stored = await p.evaluate(() => chrome.storage.local.get(["jump_list", "jump_list_auto"]));
    assert.deepEqual(stored, { jump_list: "", jump_list_auto: 0 });
    assert(await p.evaluate(() => document.execCommand("undo")));
    assert.equal(await value("#jump_list"), "# prior work");
    console.log(lang, "PASS single URL preview, validation, draft conflicts, insertion and undo");
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const lang of ["zh-CN", "en-US"]) await test(lang);
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
