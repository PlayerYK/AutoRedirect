#!/usr/bin/env node
const assert = require("node:assert/strict");
const { launch } = require("./test_browser");

async function checkRendering(page) {
  const result = await page.evaluate(async () => {
    const field = document.querySelector("#jump_list");
    const mirror = document.querySelector("#highlight_layer");
    const rows = Array.from({ length: 1000 }, (_, i) => "# " + i + " 中文");
    rows[0] += "i".repeat(310);
    field.value = rows.join("\n");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    const height = parseFloat(getComputedStyle(field).lineHeight);
    const offsets = [];
    for (const i of [0, 500, 999, 0]) {
      field.scrollTop = i * height;
      field.scrollLeft = field.scrollWidth;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // The longest line can be outside the highlighted range.
      if (Math.abs(field.scrollLeft - mirror.scrollLeft) > 1) throw new Error("Lost horizontal scroll range");
      const matches = mirror.querySelectorAll(".hl-comment");
      if (matches.length >= rows.length) throw new Error("Rebuilt the entire syntax layer");
      const row = [...matches].find(el => el.textContent === rows[i]);
      offsets.push(row.getBoundingClientRect().top + field.scrollTop - i * height);
    }
    return offsets;
  });
  assert(Math.max(...result) - Math.min(...result) <= 1, "Syntax layer drift across a long document");
}

async function checkEditing(page) {
  const ok = await page.evaluate(() => {
    const field = document.querySelector("#jump_list");
    const lines = Array.from({ length: 100 }, (_, i) => "=https://old.example/" + i + "####https://new.example/" + i);
    field.value = lines.join("\n");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.select();
    field.dispatchEvent(new KeyboardEvent("keydown", { isComposing: true, key: "/", ctrlKey: true }));
    if (field.value !== lines.join("\n")) throw new Error("Commented during IME composition");
    document.querySelector("#btn_comment_toggle").click();
    if (field.value !== lines.map(line => "# " + line).join("\n")) throw new Error("Partial comment");
    document.execCommand("undo");
    return field.value === lines.join("\n");
  });
  assert(ok, "Commenting a selection must be one undoable edit");
  const mixed = await page.evaluate(() => {
    const field = document.querySelector("#jump_list");
    const toggle = document.querySelector("#btn_comment_toggle");
    const original = "# note\n# =https://off.example/####/off\n\n=https://on.example/####/on";
    field.value = original;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.select();
    toggle.click();
    const paused = field.value.split("\n").every(line => !line || line.startsWith("#"));
    toggle.click();
    return paused && field.value === original;
  });
  assert(mixed, "A second toggle must leave previously disabled rules disabled");
}

async function test() {
  const { browser, options: page } = await launch({ extensionDir: process.argv[2], showScrollbars: true });
  try {
    await page.waitForSelector("#extension_enabled_switch:enabled");
    // Force classic scrollbars even on hosts configured for overlay scrollbars.
    await page.addStyleTag({ content: "#jump_list::-webkit-scrollbar { width: 15px; height: 15px; }" });
    for (const zoom of [1, 1.25, 2, 1]) {
      await page.evaluate(async scale => {
        const tab = await chrome.tabs.getCurrent();
        await chrome.tabs.setZoom(tab.id, scale);
      }, zoom);
      await page.waitForFunction(scale => Math.abs(innerWidth * scale - 1440) < 2, {}, zoom);
      for (const [count, width, tail] of [
        [100, 310, ""],
        [100, 310, "\n"],
        [100, 5, ""],
        [1, 310, ""],
        [1, 5, ""]
      ]) {
        const result = await page.evaluate(
          async (count, width, tail) => {
            const field = document.querySelector("#jump_list");
            const mirror = document.querySelector("#highlight_layer");
            const gutter = document.querySelector("#line_numbers");
            field.focus();
            field.value = Array.from({ length: count }, (_, i) => "# " + i + " " + "i".repeat(width)).join("\n") + tail;
            field.dispatchEvent(new Event("input", { bubbles: true }));
            const end = field.value.length - tail.length;
            field.setSelectionRange(end - 3, end);
            field.scrollTop = field.scrollHeight;
            field.scrollLeft = field.scrollWidth;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return {
              gap: [
                field.scrollLeft - mirror.scrollLeft,
                field.scrollTop - mirror.scrollTop,
                field.scrollTop - gutter.scrollTop
              ],
              classic: field.clientWidth < field.offsetWidth && field.clientHeight < field.offsetHeight,
              selected: field.value.slice(field.selectionStart, field.selectionEnd)
            };
          },
          count,
          width,
          tail
        );
        assert.equal(result.classic, count === 100 && width === 310, "Unexpected scrollbar geometry");
        assert.equal(result.selected, "iii");
        assert(
          result.gap.every(x => Math.abs(x) <= 1),
          "Scroll mismatch at " + zoom + ": " + result.gap
        );
      }
      await checkRendering(page);
    }
    await checkEditing(page);
    console.log("PASS Q07: classic scrollbar endpoints at 100%, 125%, 200% and reset");
  } finally {
    await browser.close();
  }
}

test().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
