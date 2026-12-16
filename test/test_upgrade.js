#!/usr/bin/env node

// node test/test_upgrade.js
// AR_TARGET_SRC may point to an unpacked release. For a shallow checkout,
// set AR_PREVIOUS_SRC to the original 0.2.19 directory containing manifest.json.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { launch, command, visit } = require("./test_browser");

const target = path.resolve(process.env.AR_TARGET_SRC || path.join(__dirname, "../src"));
const manifest = async dir => JSON.parse(await fs.readFile(path.join(dir, "manifest.json"), "utf8"));
const stored = page => page.evaluate(() => chrome.storage.local.get(null));
const editorText = page => page.$eval("#jump_list", field => field.value);
const normalize = text => text.replace(/\r\n?/g, "\n");
const toggle = "#extension_enabled_switch";

async function previousSource(root) {
  if (process.env.AR_PREVIOUS_SRC) return path.resolve(process.env.AR_PREVIOUS_SRC);
  let archive;
  try {
    archive = execFileSync("git", ["archive", "--format=tar", "e5a46ca", "src"], { cwd: path.dirname(__dirname) });
  } catch (cause) {
    throw new Error("Missing e5a46ca. Set AR_PREVIOUS_SRC to the unpacked 0.2.19 extension.", { cause });
  }
  execFileSync("tar", ["-xf", "-", "-C", root], { input: archive });
  return path.join(root, "src");
}

async function fill(page, text) {
  await page.$eval(
    "#jump_list",
    (field, value) => {
      field.value = value;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    },
    text
  );
}

async function saveLegacy(page, text, enabled) {
  // Let the original offline startup finish before editing its textarea.
  await page.waitForFunction(
    () =>
      document.querySelector("#jump_list").value.length && document.querySelector("#extension_enabled_switch").checked
  );
  if (!enabled) await page.$eval(toggle, field => field.click());
  await page.waitForFunction(
    async n => (await chrome.storage.local.get("jump_list_auto")).jump_list_auto === n,
    {},
    Number(enabled)
  );
  if (text.includes("\r")) {
    // HTML textareas normalize line endings. Use the old extension's save path for raw CRLF.
    await page.evaluate(value => window.ConfigManager.saveConfig(value), text);
  } else {
    await fill(page, text);
    await page.click("#save");
  }
  await page.waitForFunction(
    async value => (await chrome.storage.local.get("jump_list")).jump_list === value,
    {},
    text
  );
  assert.deepEqual(await stored(page), { jump_list: text, jump_list_auto: Number(enabled) });
}

async function checkVisit(browser, origin, source, destination = source) {
  const page = await browser.newPage();
  try {
    await visit(page, origin + source);
    await page
      .waitForFunction(
        (url, body) => location.href === url && document.body?.textContent === body,
        { polling: 40, timeout: 5000 },
        origin + destination,
        "GET " + destination
      )
      .catch(error => {
        throw new Error(`${source}: expected ${destination}, found ${page.url()}`, { cause: error });
      });
    if (destination === source) await page.waitForNetworkIdle({ idleTime: 350, timeout: 5000 });
    assert.equal(page.url(), origin + destination);
  } finally {
    await page.close();
  }
}

// Overwriting unpacked files alone can leave Chrome running the previous worker.
// Reload the same ID and directory from the extensions manager, without uninstalling.
async function reload({ browser, options }, extensionDir, version) {
  const url = options.url();
  const id = new URL(url).hostname;
  const admin = await browser.newPage();
  admin.setDefaultTimeout(10000);
  await admin.goto("chrome://extensions/");
  const dev = await admin.waitForSelector("extensions-manager >>> extensions-toolbar >>> #devMode", { visible: true });
  if (!(await dev.evaluate(el => el.checked))) await dev.click();
  const card = "extensions-manager >>> extensions-item#" + id;
  const button = await admin.waitForSelector(card + " >>> #dev-reload-button", { visible: true });
  await options.close();
  await fs.rename(extensionDir, extensionDir + "-previous");
  await fs.cp(target, extensionDir, { recursive: true });
  // Enabling developer mode animates the card. Target the button directly so
  // a layout change cannot shift the mouse click off the reload control.
  await button.evaluate(el => el.click());
  await admin.waitForFunction(
    (id, version) => {
      const manager = document.querySelector("extensions-manager")?.shadowRoot;
      const list = manager?.querySelector("extensions-item-list")?.shadowRoot;
      const item = list?.querySelector("extensions-item#" + id)?.shadowRoot;
      return item?.querySelector("#version")?.textContent.includes(version);
    },
    {},
    id,
    version
  );
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(url);
  await admin.close();
  return page;
}

async function checkInitial(page, version, previous) {
  await page.waitForSelector(toggle + ":enabled");
  assert.equal(await page.evaluate(() => chrome.runtime.getManifest().version), version);
  const state = await command(page, "getConfigState");
  assert.equal(state.revision, 0);
  assert.equal(state.text, previous.jump_list);
  assert.equal(state.enabled, !!previous.jump_list_auto);
  assert.equal(await editorText(page), normalize(previous.jump_list));
  assert.equal(await page.$eval(toggle, field => field.checked), state.enabled);
  assert.equal(await page.$eval("#save", button => button.disabled), true);
  assert.deepEqual(await stored(page), previous);
}

async function saveDraft(page, revision) {
  await page.click("#save");
  await page.waitForFunction(
    async n =>
      (await chrome.storage.local.get("rulesRevision")).rulesRevision === n ||
      !!document.querySelector("#diagnostics:not([hidden]) .error"),
    {},
    revision
  );
  await page.waitForSelector(toggle + ":enabled");
  const data = await stored(page);
  assert.equal(data.rulesRevision, revision, "The editor must accept legacy comments on save and restore");
  return data;
}

async function checkHeading(page) {
  await page.waitForSelector("#highlight_layer .hl-comment");
  assert.equal(await page.$eval("#highlight_layer .hl-comment", el => el.textContent), "#### docs.example.com");
  assert(await page.$("#issues:disabled"));
  await page.click("#templates");
  await page.click("#template_generator");
  await page.type("#generator_source", "https://old.example/start");
  await page.type("#generator_target", "https://new.example/start");
  await page.waitForSelector("#generator_insert:enabled");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#dialog", { hidden: true });
}

async function editAndRestore(page, original, edit, revision) {
  await fill(page, edit);
  const changed = await saveDraft(page, revision + 1);
  assert.equal(normalize(changed.jump_list), edit);
  assert.equal(changed.rulesBackup.text, original.jump_list);
  assert.equal(changed.rulesBackup.revision, revision);
  assert.equal(changed.jump_list_auto, original.jump_list_auto);
  await page.click("#history");
  await page.click("#dialog_actions .primary");
  assert.equal(await editorText(page), normalize(original.jump_list));
  assert.deepEqual(await stored(page), changed, "Loading a backup only changes the draft");
  const restored = await saveDraft(page, revision + 2);
  assert.equal(restored.jump_list, original.jump_list, "Restoring a backup must preserve the original line endings");
  assert.equal(restored.rulesBackup.text, changed.jump_list);
  assert.equal(restored.jump_list_auto, original.jump_list_auto);
}

async function exercise(root, previous, version, origin, enabled) {
  const extensionDir = path.join(root, "extension");
  const profile = { extensionDir, userDataDir: path.join(root, "profile"), lang: "zh-CN" };
  const heading = "#### docs.example.com\n";
  const direct = "=" + origin + "/legacy####" + origin + "/upgraded";
  const large = () => Array.from({ length: 1000 }, (_, n) => `=https://from.example/${n}####https://to.example/${n}`);
  const text = enabled
    ? heading + direct + "\n=docs/*.html####" + origin + "/dest/{2}\n"
    : ["# 暂停  ", "", direct, ...large(), ""].join("\r\n");
  const checkRoute = browser =>
    enabled
      ? checkVisit(browser, origin, "/docs/a/docs/b.html", "/dest/a/docs/b")
      : checkVisit(browser, origin, "/legacy");
  await fs.cp(previous, extensionDir, { recursive: true });
  let app = await launch(profile);
  try {
    const url = app.options.url();
    assert.equal(await app.options.evaluate(() => chrome.runtime.getManifest().version), "0.2.19");
    await saveLegacy(app.options, text, enabled);
    await checkRoute(app.browser);
    const before = await stored(app.options);
    const updated = await reload(app, extensionDir, version);
    await checkInitial(updated, version, before);
    await checkRoute(app.browser);
    await app.browser.close();

    app = await launch(profile);
    const page = app.options;
    assert.equal(page.url(), url);
    await checkInitial(page, version, before);
    await checkRoute(app.browser);
    if (enabled) await checkHeading(page);
    const edit = normalize(text) + "=" + origin + "/added####" + origin + "/extra";
    await editAndRestore(page, before, edit, 0);
    // The second restore must recognize a heading that now exists only in the backup.
    if (enabled) await editAndRestore(page, before, edit.slice(heading.length), 2);
    await checkRoute(app.browser);
    await page.click(toggle);
    await page.waitForSelector(toggle + (enabled ? ":enabled:not(:checked)" : ":enabled:checked"));
    await checkVisit(app.browser, origin, "/legacy", enabled ? "/legacy" : "/upgraded");
    const final = await stored(page);
    assert.equal(final.jump_list, text);
    assert.equal(final.jump_list_auto, Number(!enabled));
    console.log(
      "PASS 0.2.19 →",
      version,
      enabled ? "active, legacy heading and nested path" : "paused, CRLF and large list"
    );
  } finally {
    await app.browser.close();
  }
}

async function run() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "autoredirect-real-upgrade-"));
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
    res.end(req.method + " " + req.url);
  });
  try {
    const previous = await previousSource(root);
    const old = await manifest(previous);
    const next = await manifest(target);
    assert.equal(old.version, "0.2.19");
    assert.notEqual(next.version, old.version);
    assert.equal(next.key, old.key, "An upgrade must keep the extension ID");
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = "http://127.0.0.1:" + server.address().port;
    for (const enabled of [true, false]) {
      await exercise(path.join(root, enabled ? "active" : "paused"), previous, next.version, origin, enabled);
    }
  } finally {
    server.close();
    await fs.rm(root, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
