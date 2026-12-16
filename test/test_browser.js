#!/usr/bin/env node

// Run against unpacked sources in a temporary Chrome profile. All navigation fixtures stay on loopback.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomUUID, createHash } = require("node:crypto");
const http = require("node:http");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");

const src = path.resolve(__dirname, "../src");
const timeout = 10000;

function getPuppeteer() {
  let entry;
  try {
    entry = require.resolve("puppeteer");
  } catch {
    const globalRoot = execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim();
    try {
      entry = require.resolve("puppeteer", { paths: [globalRoot] });
    } catch {
      throw new Error("Install Puppeteer locally or globally to run the browser tests.");
    }
  }
  return require(entry);
}

const isWorker = target =>
  target.type() === "service_worker" && /^chrome-extension:\/\/[a-p]{32}\/script\/background\.js$/.test(target.url());

async function launch({ lang = "en-US", extensionDir = src, userDataDir, showScrollbars = false } = {}) {
  const locale = lang.replace("-", "_") + ".UTF-8";
  // Newer Chrome builds can install an unpacked test extension over the
  // private debugging pipe. Only opt in for these disposable profiles.
  const installByPipe = process.env.AR_INSTALL_CDP === "1";
  const browser = await getPuppeteer().launch({
    headless: true,
    pipe: installByPipe,
    userDataDir,
    protocolTimeout: 20000,
    executablePath: process.env.CHROME_PATH || undefined,
    env: { ...process.env, LANG: locale, LC_ALL: locale },
    defaultViewport: { width: 1440, height: 900 },
    ignoreDefaultArgs: ["--disable-extensions", ...(showScrollbars ? ["--hide-scrollbars"] : [])],
    args: [
      ...(installByPipe
        ? ["--enable-unsafe-extension-debugging"]
        : ["--disable-extensions-except=" + extensionDir, "--load-extension=" + extensionDir]),
      "--disable-background-networking",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
      "--lang=" + lang,
      ...(process.platform === "darwin" ? ["-AppleLanguages", `("${lang}")`] : [])
    ]
  });
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(extensionDir, "manifest.json"), "utf8"));
    const hash = createHash("sha256").update(Buffer.from(manifest.key, "base64")).digest("hex");
    const extensionId = hash.slice(0, 32).replace(/./g, ch => String.fromCharCode(97 + parseInt(ch, 16)));
    if (installByPipe) {
      const session = await browser.target().createCDPSession();
      const { id } = await session.send("Extensions.loadUnpacked", { path: extensionDir });
      assert.equal(id, extensionId);
      await session.detach();
    }
    if (manifest.background) await browser.waitForTarget(isWorker, { timeout });
    const startupPages = await browser.pages();
    const options = await browser.newPage();
    // On macOS Chrome also interprets the AppleLanguages value as a startup URL.
    await Promise.all(startupPages.map(page => page.close()));
    options.setDefaultTimeout(timeout);
    await options.goto("chrome-extension://" + extensionId + "/options.html");
    return { browser, options };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

module.exports = { getPuppeteer, launch, command, save, visit, choice };

async function command(page, type, payload = {}) {
  const reply = await page.evaluate(message => chrome.runtime.sendMessage(message), { type, ...payload });
  assert.equal(reply?.ok, true, `${type} failed: ${reply?.error}`);
  return reply.state;
}

async function save(page, text, revision, discardBackup = false) {
  const state = await command(page, "saveRules", { text, revision, requestId: randomUUID(), discardBackup });
  assert.equal(state.text, text);
  assert.equal(state.revision, revision + 1);
  return state.revision;
}

async function stopWorker(browser) {
  const target = await browser.waitForTarget(isWorker, { timeout });
  const worker = await target.worker();
  await worker.close();
  const deadline = Date.now() + timeout;
  while (browser.targets().includes(target) && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.ok(!browser.targets().includes(target), "Old worker was not terminated");
}

async function visit(page, url) {
  try {
    await page.goto(url, { timeout, waitUntil: "domcontentloaded" });
  } catch (error) {
    // tabs.update can interrupt the original request before its document commits.
    if (!error.message.includes("net::ERR_ABORTED")) throw error;
  }
}

async function landed(page, expected) {
  const content = "GET " + new URL(expected).pathname + new URL(expected).search;
  try {
    await page.waitForFunction(
      (url, text) => location.href === url && document.body?.textContent === text,
      { timeout, polling: 40 },
      expected,
      content
    );
  } catch (error) {
    throw new Error(`Expected ${expected}, found ${page.url()}`, { cause: error });
  }
}

async function choice(page, reason, expectedSource, wait = timeout) {
  try {
    // Background tabs do not reliably deliver animation frames.
    await page.waitForFunction(() => document.querySelector("#list:not([hidden]) .target") !== null, {
      timeout: wait,
      polling: 40
    });
  } catch (error) {
    throw new Error(`Expected ${reason} for ${expectedSource}, found ${page.url()}`, { cause: error });
  }
  const url = new URL(page.url());
  assert.equal(url.protocol, "chrome-extension:");
  assert.equal(url.pathname, "/chose.html");
  assert.deepEqual([...url.searchParams.keys()], ["id"]);
  const id = url.searchParams.get("id");
  assert.match(id, /^[a-f0-9-]{36}$/);
  const reply = await page.evaluate(id => chrome.runtime.sendMessage({ type: "getChoseData", id }), id);
  assert.equal(reply?.ok, true);
  assert.equal(reply.record.reason, reason);
  assert.equal(reply.record.source, expectedSource);
  return reply.record;
}

// Hold one snapshot in the test worker so a second real navigation wins the race deterministically.
async function lateRead(browser, page, origin) {
  const worker = await (await browser.waitForTarget(isWorker, { timeout })).worker();
  const gate = await worker.evaluateHandle(() => {
    let enter, resume;
    const started = new Promise(resolve => {
      enter = resolve;
    });
    const paused = new Promise(resolve => {
      resume = resolve;
    });
    const read = ConfigManager.getState;
    ConfigManager.getState = async function (...args) {
      delete ConfigManager.getState;
      const snapshot = await read.apply(this, args);
      enter();
      await paused;
      return snapshot;
    };
    return { started, resume };
  });
  try {
    await visit(page, origin + "/start");
    await gate.evaluate(state => state.started);
    await visit(page, origin + "/left");
    await landed(page, origin + "/left");
  } finally {
    await gate.evaluate(state => state.resume());
    await gate.dispose();
  }
  // Observe for longer than the tab reconciliation retries (16 + 48 + 112 ms).
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(page.url(), origin + "/left");
}

async function post(page, url) {
  await page.evaluate(action => {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = action;
    document.body.append(form);
    form.submit();
  }, url);
}

async function testNavigation(browser, options, origin, requests) {
  const [first, second] = await Promise.all([browser.newPage(), browser.newPage()]);
  const rule = (from, to) => "=" + origin + from + "####" + origin + to;
  const initial = await command(options, "getConfigState");
  assert.equal(initial.enabled, false);
  assert.equal(initial.text, "");
  let revision = await save(options, rule("/start", "/v1"), initial.revision);
  await visit(first, origin + "/start");
  await landed(first, origin + "/start");
  await first.waitForNetworkIdle({ idleTime: 200, timeout });
  assert.equal(first.url(), origin + "/start");
  assert.equal((await command(options, "setAuto", { enabled: true })).enabled, true);
  await visit(first, origin + "/start");
  await landed(first, origin + "/v1");

  revision = await save(options, rule("/start", "/v2"), revision);
  await visit(first, origin + "/start");
  await landed(first, origin + "/v2");
  await lateRead(browser, first, origin);
  console.log("PASS T16: a delayed result never redirects the next navigation");
  await stopWorker(browser);
  await visit(first, origin + "/start");
  await landed(first, origin + "/v2");
  console.log("PASS F1: paused save, immediate /v2 and cold worker navigation");

  const mixed = [
    rule("/old/*", "/new/{1}"),
    rule("/a", "/b"),
    rule("/b", "/a"),
    rule("/pick", "/stage"),
    rule("/pick", "/prod"),
    rule("/pick2", "/east"),
    rule("/pick2", "/west")
  ].join("\n");
  revision = await save(options, mixed, revision);
  const inputs = ["/old/docs?lang=zh", "/other", "/a", "/pick"].map(segment => origin + segment);
  const results = await options.evaluate(
    (text, urls) => {
      const rules = RedirectEngine.parseRedirectRules(text);
      return urls.map(url => RedirectEngine.simulate(url, rules).status);
    },
    mixed,
    inputs
  );
  assert.deepEqual(results, ["redirected", "unmatched", "cycle", "multiple"]);
  await visit(first, inputs[0]);
  await landed(first, origin + "/new/docs?lang=zh");
  await visit(first, inputs[1]);
  await landed(first, inputs[1]);
  await visit(first, inputs[2]);
  const cycle = await choice(first, "cycle", inputs[2]);
  assert.deepEqual(
    [...cycle.steps, ...cycle.matches].map(item => item.lineNumber),
    [2, 3]
  );
  console.log("PASS F2: four distinct outcomes, query retained, cycle stopped at lines 2–3");

  const pick = origin + "/pick";
  const pick2 = origin + "/pick2";
  await Promise.all([visit(first, pick), visit(second, pick2)]);
  const readBoth = () => Promise.all([choice(first, "multiple", pick), choice(second, "multiple", pick2)]);
  const records = await readBoth();
  assert.deepEqual(
    records.map(item => item.matches.map(match => match.url)),
    [
      [origin + "/stage", origin + "/prod"],
      [origin + "/east", origin + "/west"]
    ]
  );
  await stopWorker(browser);
  await Promise.all([second.reload(), first.reload()]);
  assert.deepEqual(await readBoth(), records);
  await second.bringToFront();
  await second.click("#list li:nth-child(2) button.target");
  await landed(second, origin + "/west");
  await first.bringToFront();
  await first.click("#list li:first-child button.target");
  await landed(first, origin + "/stage");
  assert.equal(second.url(), origin + "/west");
  console.log("PASS T15: two independent choices persisted across worker stop and page reload");

  await visit(first, pick);
  await choice(first, "multiple", pick);
  await first.click("#once");
  await landed(first, pick);
  await visit(second, pick);
  await choice(second, "multiple", pick);
  assert.equal(first.url(), pick);
  await visit(first, pick);
  await choice(first, "multiple", pick);
  await visit(second, origin + "/form");
  await post(second, pick);
  const afterPost = await choice(second, "multiple", pick);
  assert.equal(afterPost.canBypass, false);
  assert.equal(await second.$eval("#once", button => button.hidden), true);
  console.log("PASS T17: original URL bypass applies once on this tab only, no POST replay");

  const chain = Array.from({ length: 5 }, (_, index) => rule("/h" + index, "/h" + (index + 1))).join("\n");
  revision = await save(options, chain, revision);
  await first.waitForSelector("#list[hidden]", { timeout });
  await first.reload();
  await first.waitForFunction(
    () => document.getElementById("heading").textContent === chrome.i18n.getMessage("choiceExpired"),
    { timeout }
  );
  assert.equal(await first.$("button.target"), null);
  console.log("PASS T16: incompatible choice sessions expire after a rule change");

  const start = origin + "/h0";
  await visit(first, start);
  await landed(first, origin + "/h5");
  revision = await save(options, [chain, rule("/h5", "/h6"), rule("/h5", "/h7")].join("\n"), revision);
  await visit(first, start);
  assert.equal((await choice(first, "multiple", start)).steps.length, 5);
  revision = await save(options, [chain, rule("/h5", "/h6")].join("\n"), revision);
  await visit(first, start);
  assert.equal((await choice(first, "limit", start)).steps.length, 5);
  assert.ok(!requests.includes("/h6"), "The blocked sixth target received a request");
  revision = await save(options, [chain, rule("/h5", "/h0")].join("\n"), revision);
  await visit(first, start);
  assert.equal((await choice(first, "cycle", start)).steps.length, 5);
  console.log("PASS F3: exact limit, terminal choice, sixth hop blocked, cycle priority");

  revision = await save(options, "", revision, true);
  await stopWorker(browser);
  await options.reload();
  const empty = await command(options, "getConfigState");
  assert.equal(empty.text, "");
  assert.equal(empty.revision, revision);
  assert.equal(empty.enabled, true);
  assert.equal(empty.backup, null);
  assert.equal((await options.evaluate(() => chrome.storage.local.get("jump_list"))).jump_list, "");
  await visit(first, start);
  await landed(first, start);
  assert.equal((await command(options, "setAuto", { enabled: false })).enabled, false);
  await Promise.all([first.close(), second.close()]);
  console.log("PASS T03: clear and discard history survive restart, empty text keeps switch unchanged");
}

async function regressions(browser, options, origin, requests) {
  const page = await browser.newPage();
  const rule = (from, to) => "=" + origin + from + "####" + to;
  const count = path => requests.filter(url => url === path).length;
  const rules = [
    rule("/script-start", origin + "/auto-return"),
    rule("/slow-start", origin + "/slow-return"),
    rule("/link-start", origin + "/link"),
    rule("/ignored", "custom://example/a"),
    rule("/ignored", "custom://example/b"),
    rule("/mixed", "custom://example/c"),
    rule("/mixed", "/only"),
    rule("/mixed", origin + "/only"),
    rule("/fragment", origin + "/fragment#part"),
    rule("/encoded", origin + "/中文"),
    rule("/%E4%B8%AD%E6%96%87", origin + "/end"),
    rule("/invalid", "https://example.org:99999/")
  ].join("\n");
  const state = await command(options, "getConfigState");
  const requestId = randomUUID();

  // Hold startup unavailable across both the local write and its onChanged
  // notification, then exercise the normal read-only verification path.
  const worker = await (await browser.waitForTarget(isWorker, { timeout })).worker();
  const restore = await worker.evaluateHandle(() => {
    const session = navigation.store;
    navigation.store = {
      async get() {
        throw new Error("session unavailable");
      }
    };
    navigation.starting = null;
    return () => {
      navigation.store = session;
    };
  });
  try {
    const reply = await options.evaluate(data => chrome.runtime.sendMessage(data), {
      type: "saveRules",
      revision: state.revision,
      text: rules,
      requestId
    });
    assert.equal(reply.error, "unknown");
    assert.equal(reply.state?.requestId, requestId);
    const check = await options.evaluate(() => chrome.runtime.sendMessage({ type: "getConfigState" }));
    assert.equal(check.ok, false);
  } finally {
    await restore.evaluate(release => release());
    await restore.dispose();
  }
  const verified = await command(options, "getConfigState");
  assert.equal(verified.requestId, requestId);
  assert.equal(verified.revision, state.revision + 1);
  await command(options, "setAuto", { enabled: true });
  console.log("PASS Q05: failed runtime never confirms application; read-only verification recovers");

  await visit(page, origin + "/link-start");
  await page.waitForSelector("#link");
  await page.click("#link");
  await page.waitForFunction(() => document.querySelector("#link")?.textContent === "2", { timeout });
  await visit(page, origin + "/link-start");
  await page.waitForFunction(() => document.querySelector("#link")?.textContent === "3", { timeout });
  await visit(page, origin + "/script-start");
  await choice(page, "cycle", origin + "/script-start");
  assert.equal(count("/auto-return"), 2);
  await visit(page, origin + "/slow-start");
  await choice(page, "cycle", origin + "/slow-start", 20000);
  assert.equal(count("/slow-return"), 1);
  console.log("PASS Q01: link and address-bar revisits, bounded script returns and a 10.5s server redirect");

  await visit(page, origin + "/fragment");
  await choice(page, "cycle", origin + "/fragment");
  await visit(page, origin + "/encoded");
  await landed(page, origin + "/end");
  await visit(page, origin + "/invalid");
  await landed(page, origin + "/invalid");
  for (const submit of [false, true]) {
    for (const path of ["/ignored", "/mixed"]) {
      const url = origin + path;
      const before = count(path);
      if (submit) {
        await visit(page, origin + "/form");
        await post(page, url);
      } else await visit(page, url);
      const expected = path === "/mixed" ? origin + "/only" : url;
      const body = (submit && path === "/ignored" ? "POST " : "GET ") + new URL(expected).pathname;
      await page.waitForFunction(
        (href, text) => location.href === href && document.body?.textContent === text,
        { timeout },
        expected,
        body
      );
      // Let a delayed tabs.update win if it would have covered this landing.
      await new Promise(resolve => setTimeout(resolve, 300));
      assert.equal(page.url(), expected);
      if (path === "/ignored") assert.equal(count(path), before + 1);
      else assert.ok(count(path) <= before + 1, "The original request was replayed");
    }
  }
  console.log("PASS Q02/Q03: fragments, encoded hop, invalid port, zero and one usable target for GET/POST");
  await page.close();
}

// Exercise Chrome's update path for the previous two-key storage schema. Only
// the disposable fixture changes version. No historical binary is required.
async function upgrade(origin) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "autoredirect-upgrade-"));
  const extensionDir = path.join(root, "extension");
  const userDataDir = path.join(root, "profile");
  const manifestPath = path.join(extensionDir, "manifest.json");
  const previous = {
    jump_list: "# Existing rules\r\n\r\n=" + origin + "/legacy####" + origin + "/upgraded\r\n",
    jump_list_auto: 1
  };
  try {
    await fs.cp(src, extensionDir, { recursive: true });
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    await fs.writeFile(manifestPath, JSON.stringify({ ...manifest, version: "0.2.19", background: undefined }));
    await fs.writeFile(path.join(extensionDir, "options.html"), "<!doctype html><title>Legacy fixture</title>");
    const old = await launch({ extensionDir, userDataDir });
    const oldURL = old.options.url();
    try {
      await old.options.evaluate(data => chrome.storage.local.set(data), previous);
    } finally {
      await old.browser.close();
    }

    await fs.cp(src, extensionDir, { recursive: true });
    if (manifest.version === "0.2.19") {
      await fs.writeFile(manifestPath, JSON.stringify({ ...manifest, version: "0.2.19.1" }));
    }
    const { browser, options } = await launch({ extensionDir, userDataDir });
    try {
      assert.equal(options.url(), oldURL);
      assert.notEqual(await options.evaluate(() => chrome.runtime.getManifest().version), "0.2.19");
      const state = await command(options, "getConfigState");
      assert.equal(state.text, previous.jump_list);
      assert.equal(state.enabled, true);
      assert.equal(state.revision, 0);
      assert.deepEqual(await options.evaluate(() => chrome.storage.local.get(null)), previous);
      const page = await browser.newPage();
      await visit(page, origin + "/legacy");
      await landed(page, origin + "/upgraded");
      console.log("PASS T02: in-place update of legacy storage fixture preserved raw rules, ID and switch");
    } finally {
      await browser.close();
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

async function run() {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    const count = requests.filter(url => url === req.url).length;
    if (req.url === "/slow-return" && count === 1) {
      setTimeout(() => {
        res.writeHead(302, { Location: "/slow-start" });
        res.end();
      }, 10500);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    // Keep the fixture bounded even if loop detection regresses.
    if (req.url === "/auto-return" && count <= 4) return res.end('<script>location.replace("/script-start")</script>');
    if (req.url === "/link") return res.end('<a id="link" href="/link-start">' + count + "</a>");
    res.end(req.method + " " + req.url);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const origin = "http://127.0.0.1:" + server.address().port;
    if (process.argv.includes("--upgrade-only")) return await upgrade(origin);
    const { browser, options } = await launch();
    try {
      console.log("AutoRedirect browser tests:", await browser.version());
      const rounds = Number(process.env.AR_BROWSER_ROUNDS || 1);
      assert.ok(Number.isSafeInteger(rounds) && rounds > 0, "AR_BROWSER_ROUNDS must be a positive integer");
      for (let i = 1; i <= rounds; i++) {
        if (rounds > 1) console.log("Navigation round", i);
        await testNavigation(browser, options, origin, requests);
      }
      await regressions(browser, options, origin, requests);
    } finally {
      await browser.close();
    }
    await upgrade(origin);
  } finally {
    server.close();
  }
}

if (require.main === module) {
  run().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
