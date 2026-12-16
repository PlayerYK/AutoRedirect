#!/usr/bin/env node

// Real file events in the same temporary Chrome profile as the other tests.
// Use an isolated fixture and a loopback server, never the user's files.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const { once } = require("node:events");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { launch, command, save, visit, choice } = require("./test_browser");

async function verify(browser, options, file, origin, hits) {
  const allowed = await options.evaluate(() => chrome.extension.isAllowedFileSchemeAccess());
  if (process.env.AR_DENY_FILE_ACCESS === "1") assert.equal(allowed, false);
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const initial = await command(options, "getConfigState");
  const target = origin + "/view?keep=yes&t=old#part";
  const web = origin + "/source?next=file:///example";
  const rule = "=" + file + "####" + target;
  const revision = await save(options, [rule, "=" + web + "####" + target].join("\n"), initial.revision);
  await command(options, "setAuto", { enabled: true });

  await visit(page, web);
  await page.waitForFunction(url => location.href === url, { polling: 40 }, target);
  assert.equal(hits.length, 1, "A file URL in a web query must not invoke the file handler");
  console.log("PASS T14: a web query containing file:/// preserves the original target");

  await visit(page, file);
  if (!allowed) {
    await page.waitForFunction(
      url => location.href === url && document.readyState === "complete" && document.title === "File fixture",
      { polling: 40 },
      file
    );
    // Give an erroneous late tabs.update time to replace the document. A
    // previous interrupted HTTP redirect may leave a pending network event.
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal(page.url(), file);
    assert.equal(hits.length, 1);
    console.log("PASS T14: file access denied; file navigation left untouched");
    if (process.env.AR_DENY_FILE_ACCESS !== "1")
      console.log("SKIP T14: file redirect and choice checks need file URL access");
    return;
  }

  await page.waitForFunction(
    url => document.readyState === "complete" && location.href.startsWith(url),
    { polling: 40 },
    origin + "/view?"
  );
  const result = new URL(page.url());
  assert.equal(result.hash, "#part");
  assert.equal(result.searchParams.get("keep"), "yes");
  assert.equal(result.searchParams.getAll("t").length, 1);
  assert.match(result.searchParams.get("t"), /^\d+$/);
  assert.equal(hits.length, 2, "A single file load must only update the tab once");
  console.log("PASS T14: spaces and Chinese file path, single t replacement, query and fragment retained");

  const alternative = origin + "/view?keep=yes&variant=2";
  await save(options, rule + "\n=" + file + "####" + alternative, revision);
  await visit(page, file);
  const record = await choice(page, "multiple", file);
  assert.equal(record.canBypass, false);
  assert.equal(await page.$eval("#once", button => button.hidden), true);
  assert.deepEqual(
    record.matches.map(entry => entry.url),
    [target, alternative]
  );
  await page.$eval("button.target", button => button.click());
  await page.waitForFunction(url => location.href === url, { polling: 40 }, target);
  assert.equal(hits.length, 3);
  console.log("PASS T14: multiple file targets retain their original parameters and cannot be replayed");
}

// The normal test covers granted access. On supported Chrome versions an
// additional run revokes access via the disposable profile's extension UI.
async function revokeFileAccess(browser, options) {
  const url = options.url();
  await options.waitForSelector("#extension_enabled_switch:enabled");
  if (!(await options.evaluate(() => chrome.extension.isAllowedFileSchemeAccess()))) return options;
  const settings = await browser.newPage();
  await settings.goto("chrome://extensions/?id=" + new URL(url).hostname);
  // After a permission change Chrome will only reload unpacked extensions
  // if Developer mode is on. This browser has a fresh temporary profile.
  const dev = await settings.waitForSelector("extensions-manager >>> extensions-toolbar >>> #devMode", {
    visible: true
  });
  if (!(await dev.evaluate(el => el.checked))) await dev.click();
  await settings.waitForFunction(el => el.checked, {}, dev);
  const selector = "extensions-manager >>> extensions-detail-view >>> #allow-on-file-urls";
  const row = await settings.waitForSelector(selector, { visible: true });
  assert(await row.evaluate(el => el.checked), "File access should be enabled before revocation");
  const workerURL = new URL("script/background.js", url).href;
  const isWorker = target => target.type() === "service_worker" && target.url() === workerURL;
  const previous = browser.targets().find(isWorker);
  // Revoking access reloads the extension. Finish the original load and
  // close its page before asking the new worker for the saved state.
  await options.close();
  await row.click();
  await settings.waitForFunction(el => !el.checked, {}, row);
  await browser.waitForTarget(target => target !== previous && isWorker(target), { timeout: 10000 });
  const fresh = await browser.newPage();
  await fresh.goto(url);
  await fresh.waitForSelector("#extension_enabled_switch:enabled", { timeout: 10000 });
  await settings.close();
  return fresh;
}

async function run() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "autoredirect-files-"));
  const hits = [];
  const server = http.createServer((req, res) => {
    if (req.url.startsWith("/view?")) hits.push(req.url);
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end("Fixture");
  });
  try {
    const file = path.join(dir, "示例 文件.html");
    await fs.writeFile(file, "<!doctype html><title>File fixture</title>");
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const { browser, options } = await launch();
    try {
      const page = process.env.AR_DENY_FILE_ACCESS === "1" ? await revokeFileAccess(browser, options) : options;
      await verify(browser, page, pathToFileURL(file).href, "http://127.0.0.1:" + server.address().port, hits);
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
