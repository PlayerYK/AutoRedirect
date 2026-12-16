#!/usr/bin/env node
// Optional Q13 comparison: node test/test_performance.js [before/src] [after/src]
// Synthetic inputs only. Timings are diagnostic, not hardware-independent pass criteria.
const assert = require("node:assert/strict");
const path = require("node:path");
const { launch } = require("./test_browser");

async function measure(page, lines) {
  await page.evaluate(async lines => {
    const text = Array.from(
      { length: lines },
      (_, i) => "=https://old.example/" + i + "####https://new.example/" + i
    ).join("\n");
    await chrome.storage.local.set({ jump_list: text, rulesRevision: lines });
  }, lines);
  await page.reload();
  await page.waitForSelector("#extension_enabled_switch:enabled");
  const first = await page.evaluate(async lines => {
    window.editor = document.querySelector("#jump_list");
    window.original = editor.value;
    if (original.split("\n").length !== lines) throw new Error("Unexpected initial rule count");
    window.painted = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await painted();
    const first = performance.now();
    editor.focus();
    editor.setSelectionRange(original.length, original.length);
    editor.scrollTop = editor.scrollHeight;
    await painted();
    return Math.round(first);
  }, lines);

  const initialHeap = (await page.metrics()).JSHeapUsedSize;
  await page.evaluate(() => {
    window.startTyping = performance.now();
  });
  await page.keyboard.type("12345");
  const timings = await page.evaluate(async () => {
    await painted();
    const typed = performance.now() - startTyping;
    const edited = original + "12345";
    if (editor.value !== edited) throw new Error("Lost typed characters");

    let start = performance.now();
    // Chromium can group consecutive key events into one or more undo entries.
    for (let i = 0; i < 5 && editor.value !== original; i++) document.execCommand("undo");
    await painted();
    const undo = performance.now() - start;
    if (editor.value !== original) throw new Error("Undo did not restore the original text");

    // Simulate the single input event from a multiline paste. CDP insertText splits
    // on every newline, and reading the OS clipboard would touch real user data.
    const bulk = "# pasted\n" + original;
    start = performance.now();
    editor.value = bulk;
    editor.dispatchEvent(new InputEvent("input", { inputType: "insertFromPaste", bubbles: true }));
    await painted();
    const paste = performance.now() - start;
    if (editor.value !== bulk) throw new Error("Bulk insertion failed");
    start = performance.now();
    for (const part of [0, 0.25, 0.5, 0.75, 1]) {
      editor.scrollTop = (editor.scrollHeight - editor.clientHeight) * part;
      await painted();
    }
    const scroll = performance.now() - start;

    document.querySelector("#mode_batch").click();
    const input = document.querySelector("#batch_urls");
    input.value = Array.from({ length: 100 }, (_, i) => "https://old.example/" + i).join("\n");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    window.startBatch = performance.now();
    document.querySelector("#batch_test_redirect").click();
    return { typed: Math.round(typed), paste: Math.round(paste), undo: Math.round(undo), scroll: Math.round(scroll) };
  });
  await page.waitForFunction(() => document.querySelectorAll("#batch_result [data-status]").length === 100);
  const result = await page.evaluate(async () => {
    await painted();
    return {
      batch: Math.round(performance.now() - startBatch),
      tasks: slow.length,
      longest: Math.max(0, ...slow),
      matches: document.querySelectorAll('#batch_result [data-status="redirected"]').length
    };
  });
  assert.equal(result.matches, 100);
  const finalHeap = (await page.metrics()).JSHeapUsedSize;
  await page.evaluate(() => {
    editor.value = original;
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const heapMiB = [initialHeap, finalHeap].map(n => Math.round(n / 1048576));
  return { lines, first, ...timings, ...result, heapMiB };
}

async function bench(extensionDir) {
  const { browser, options: page } = await launch({ extensionDir });
  try {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(60000);
    await page.waitForSelector("#extension_enabled_switch:enabled");
    await page.evaluateOnNewDocument(() => {
      window.slow = [];
      new PerformanceObserver(list => {
        for (const task of list.getEntries()) slow.push(Math.round(task.duration));
      }).observe({ type: "longtask", buffered: true });
    });
    const results = [];
    for (const lines of [100, 1000, 10000]) results.push(await measure(page, lines));
    assert.deepEqual(errors, []);
    return {
      browser: await browser.version(),
      platform: process.platform,
      node: process.version,
      nodeArch: process.arch,
      directory: path.basename(extensionDir),
      results
    };
  } finally {
    await browser.close();
  }
}

(async () => {
  const dirs = process.argv.slice(2);
  if (!dirs.length) dirs.push(path.resolve(__dirname, "../src"));
  const runs = [];
  for (const dir of dirs) runs.push(await bench(path.resolve(dir)));
  console.log(JSON.stringify(runs, null, 2));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
