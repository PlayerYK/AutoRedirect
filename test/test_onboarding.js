#!/usr/bin/env node
// Exercise the onboarding controls in isolated profiles, never in a user's real configuration.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { launch } = require("./test_browser");

const personal = "=https://site.example/start####https://site.example/welcome";
const another = "=https://a.example/####https://b.example/";

async function field(page, selector, value) {
  await page.$eval(
    selector,
    (input, text) => {
      input.value = text;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
    value
  );
}
async function screenshot(page, lang, name) {
  if (!process.env.AR_SCREENSHOTS) return;
  await fs.mkdir(process.env.AR_SCREENSHOTS, { recursive: true });
  await page.screenshot({ path: path.join(process.env.AR_SCREENSHOTS, lang + "-" + name + ".png") });
}
async function state(page) {
  return page.evaluate(async () => ({
    draft: document.querySelector("#jump_list").value,
    start: document.querySelector("#jump_list").selectionStart,
    end: document.querySelector("#jump_list").selectionEnd,
    single: document.querySelector("#test_url").value,
    batch: document.querySelector("#batch_urls").value,
    results: document.querySelector("#batch_result").textContent,
    mode: document.querySelector(".modes [aria-pressed=true]").id,
    saved: await chrome.storage.local.get(["jump_list", "jump_list_auto", "rulesRevision"])
  }));
}
async function save(page) {
  await page.click("#save");
  await page.waitForFunction(async () => {
    const { jump_list } = await chrome.storage.local.get("jump_list");
    return (
      jump_list === document.querySelector("#jump_list").value &&
      document.querySelector("#extension_enabled_switch:enabled") &&
      document.querySelector("#save:disabled")
    );
  });
}

async function saveWithoutAck(page, base) {
  await page.evaluate(() => {
    const send = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = async request => {
      const response = await send(request);
      if (request.type !== "saveRules") return response;
      chrome.runtime.sendMessage = send;
      throw new Error("Lost acknowledgement");
    };
  });
  await page.click("#save");
  await page.waitForSelector('#notice a[href$="#confirmation"]', { visible: true });
  assert.equal(await page.$eval("#notice a", link => link.href), base + "troubleshooting.html#confirmation");
  assert(await page.$("#activation[hidden]"));
  await page.click("#notice_action");
}

async function contextHelp(page, base) {
  await page.setViewport({ width: 1280, height: 720 });
  await page.click("#mode_single");
  const source = "https://site.example/start";
  for (const [url, rules, anchor] of [
    [source, personal + "\n=https://site.example/welcome####" + source, "loop"],
    [source, personal + "\n=" + source + "####https://other.example/", "multiple"],
    [source, "=" + source + "####file:///tmp/test.html", "files"],
    ["file:///tmp/test.html", personal, "files"],
    [source + "?private=1", personal, "unmatched"]
  ]) {
    await field(page, "#jump_list", rules);
    await field(page, "#test_url", url);
    await page.click("#test_redirect");
    assert.equal(await page.$eval("#test_result a", link => link.href), base + "troubleshooting.html#" + anchor);
  }
}

async function check(page, lang) {
  const base = "https://playeryk.github.io/AutoRedirect/" + (lang === "zh-CN" ? "zh/" : "");
  const text = selector => page.$eval(selector, node => node.textContent);
  const message = key => page.evaluate(key => chrome.i18n.getMessage("ui_" + key), key);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.waitForSelector("#extension_enabled_switch:enabled");
  // Keyboard users must reach the first-run buttons before focus moves into the editor.
  await page.focus("#extension_enabled_switch");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.id), "insert_example");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#lesson", { visible: true });
  assert.equal(await text("#lesson_hint"), await message("explain_migration"));
  await screenshot(page, lang, "lesson");
  await page.click("#batch_test_redirect");
  assert.equal(await text("#lesson_title"), await message("lessonPass"));
  assert(await page.$("#lesson_edit:not([hidden])"));
  await screenshot(page, lang, "lesson-results");
  await page.click('.batch-item[data-input-line="2"] summary');
  await page.waitForSelector('#batch_result a[href$="#unmatched"]');
  await page.$eval("#jump_list", input => input.setSelectionRange(5, 17));
  const before = await state(page);
  assert.equal(before.saved.jump_list, "");
  assert.equal(before.saved.jump_list_auto, 0);
  await page.click("#help");
  const links = await page.$$eval("#dialog a", nodes => nodes.map(a => a.href));
  for (const dest of [
    "guide.html#first-rule",
    "configuration.html#syntax",
    "guide.html#save",
    "troubleshooting.html#files",
    "troubleshooting.html#not-working"
  ])
    assert(links.includes(base + dest), dest);
  await screenshot(page, lang, "help");
  await page.click("#replay");
  await page.click("#replay_run");
  assert.equal(await text(".replay-output strong"), await message("lessonPass"));
  assert.deepEqual(await page.$$eval(".replay-output code", nodes => nodes.map(node => node.textContent)), [
    "https://new.example.com/docs/start?lang=zh",
    "https://other.example.com/docs/start"
  ]);
  await screenshot(page, lang, "replay");
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.id), "help");
  assert.deepEqual(await state(page), before);
  await page.click("#lesson_edit");
  const edit = await state(page);
  assert.equal(edit.draft.slice(edit.start, edit.end), before.draft);
  await save(page);
  assert(await page.$("#activation[hidden]"), "A built-in example should not solicit activation");
  // Editing a second copy should leave the original rule selected by the user untouched.
  await page.click("#templates");
  await page.click(".template");
  await page.click("#load_inputs");
  await page.click("#dialog_actions .primary");
  await page.click("#batch_test_redirect");
  await page.click("#lesson_edit");
  assert.equal((await state(page)).start, before.draft.length + 1);
  // A more specific rule can already redirect to the expected URL.
  await field(
    page,
    "#jump_list",
    "=https://old.example.com/docs/start?lang=zh####https://new.example.com/docs/start?lang=zh"
  );
  await page.click("#templates");
  await page.click(".template");
  await page.click("#load_inputs");
  await page.click("#dialog_actions .primary");
  await page.click("#batch_test_redirect");
  assert.equal(await text("#lesson_title"), await message("lessonReview"));
  assert(await page.$("#lesson_edit[hidden]"));
  // A second rule can change the final URL even if there is still exactly one redirect.
  await field(page, "#jump_list", "=https://new.example.com/*####https://wrong.example/{1}");
  await page.click("#templates");
  await page.click(".template");
  await page.click("#load_inputs");
  await page.click("#dialog_actions .primary");
  await page.click("#batch_test_redirect");
  assert.deepEqual(await page.$$eval(".batch-item", rows => rows.map(r => r.dataset.status)), [
    "redirected",
    "unmatched"
  ]);
  assert.equal(await text("#lesson_title"), await message("lessonDifferent"));
  await field(page, "#batch_urls", "https://private.example/");
  assert(await page.$("#lesson[hidden]"));
  assert(await page.$("#batch_result .stale:not([hidden])"));
  await field(page, "#jump_list", lang === "zh-CN" ? personal : personal + "\n" + another);
  if (lang === "zh-CN") await save(page);
  else await saveWithoutAck(page, base);
  await page.waitForSelector("#activation", { visible: true });
  assert.equal((await state(page)).saved.jump_list_auto, 0);
  await screenshot(page, lang, "saved-paused");
  await page.setViewport({ width: 360, height: 560 });
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 360);
  await screenshot(page, lang, "saved-paused-narrow");
  if (lang === "zh-CN") {
    await page.click("#enable_saved");
    await page.waitForSelector("#extension_enabled_switch:checked:enabled");
    assert.equal((await state(page)).saved.jump_list_auto, 1);
    assert.equal(await text("#notice_text"), await message("verifyVisit"));
  } else {
    assert.match(await text("#enable_saved"), /2/);
    await page.click("#enable_later");
    assert.equal((await state(page)).saved.jump_list_auto, 0);
  }
  assert(await page.$("#activation[hidden]"));
  await page.reload();
  await page.waitForSelector("#extension_enabled_switch:enabled");
  assert(await page.$("#welcome[hidden]"));
  assert(await page.$("#activation[hidden]"));
  await contextHelp(page, base);
  assert.deepEqual(errors, []);
  console.log(lang, "PASS isolated replay, example outcomes, help links and first-save prompt");
}

(async () => {
  for (const lang of ["zh-CN", "en-US"]) {
    const { browser, options } = await launch({ lang, extensionDir: process.argv[2] });
    try {
      await check(options, lang);
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
