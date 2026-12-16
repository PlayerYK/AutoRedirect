const assert = require("node:assert/strict");
const test = require("node:test");
const engine = require("../src/script/redirect-engine.js");
const Navigation = require("../src/script/navigation.js");

if (!globalThis.crypto) globalThis.crypto = require("node:crypto").webcrypto;

const base = "http://127.0.0.1:43127/";
const rule = (from, to) => "=" + base + from + "####" + base + to;
const examples = [
  rule("pick", "stage"),
  rule("pick", "prod"),
  rule("pick2", "east"),
  rule("pick2", "west"),
  rule("a", "b"),
  rule("b", "a"),
  rule("self", "self"),
  rule("start", "first")
].join("\n");

// Model tab commits separately from request events to cover asynchronous races.
async function context(text = examples) {
  let time = 1000000;
  const state = { text, revision: 1, enabled: true };
  const storage = {};
  const tabs = new Map();
  const updates = [];
  const api = {
    runtime: { id: "test", getURL: path => "chrome-extension://test/" + path },
    storage: {
      session: {
        async get() {
          return structuredClone(storage);
        },
        async set(changes) {
          Object.assign(storage, structuredClone(changes));
        },
        async remove(keys) {
          for (const key of [keys].flat()) delete storage[key];
        }
      }
    },
    tabs: {
      async get(id) {
        return { id, url: tabs.get(id) };
      },
      async update(id, { url }) {
        updates.push([id, url]);
        tabs.set(id, url);
      }
    }
  };
  const ctx = {
    api,
    state,
    storage,
    tabs,
    updates,
    tick(ms) {
      time += ms;
    },
    async restart() {
      const controller = new Navigation(
        api,
        engine,
        async () => controller.apply(state),
        () => time
      );
      await controller.ready;
      controller.apply(state);
      ctx.controller = controller;
    },
    async visit(tabId, path, method = "GET", requestId, initiator) {
      const url = new URL(path, base).href;
      tabs.set(tabId, url);
      await ctx.controller.navigate(tabId, url, method, requestId, initiator);
      return tabs.get(tabId);
    },
    choice(tabId, type = "getChoseData", index = 0, url = tabs.get(tabId)) {
      const sender = { id: api.runtime.id, frameId: 0, tab: { id: tabId }, url };
      return ctx.controller.choice({ type, index, id: new URL(url).searchParams.get("id") }, sender);
    }
  };
  await ctx.restart();
  return ctx;
}

test("independent tab choices can be reread and survive worker restart", async () => {
  const t = await context();
  const [one, two] = await Promise.all([t.visit(1, "pick"), t.visit(2, "pick2")]);
  assert.notEqual(one, two);
  assert.match(one, /^chrome-extension:\/\/test\/chose.html\?id=[\da-f-]+$/);
  const selected = await t.choice(1);
  assert.equal(selected.record.source, base + "pick");
  assert.deepEqual(
    selected.record.matches.map(x => x.lineNumber),
    [1, 2]
  );
  assert.deepEqual(await t.choice(1), selected);
  await t.restart();
  assert.deepEqual(await t.choice(1), selected);
  assert.equal((await t.choice(2, "chooseTarget", 0, one)).ok, false);
  assert.equal((await t.choice(2, "chooseTarget", 10)).ok, false);
  assert.equal((await t.choice(2, "chooseTarget", 1)).ok, true);
  assert.equal(t.tabs.get(2), base + "west");
  assert.equal(t.tabs.get(1), one);
  assert.equal((await t.choice(1, "chooseTarget", 0)).ok, true);
  assert.equal(t.tabs.get(1), base + "stage");
  assert.equal((await t.choice(1, "chooseTarget", 1, one)).ok, false);
  assert.deepEqual(t.storage, {});
});

test("expired, closed, abandoned, disabled and superseded choices cannot execute", async () => {
  const t = await context();
  for (const change of [
    () => t.tick(600001),
    () => t.controller.close(1),
    () => {
      t.tabs.set(1, "chrome://settings/");
      return t.controller.updated(1, { url: "chrome://settings/" }, { url: "chrome://settings/" });
    },
    () => t.state.revision++,
    () => {
      t.state.enabled = false;
    }
  ]) {
    await t.visit(1, "pick");
    await change();
    assert.equal((await t.choice(1, "chooseTarget")).error, "expired");
    assert.deepEqual(t.storage, {});
  }
  assert.equal(await t.visit(1, "start"), base + "start");
  assert.equal(t.updates.length, 5);
});

test("storage failure never dispatches an unrecorded redirect", async () => {
  const t = await context();
  t.api.storage.session.set = async () => {
    throw new Error("unavailable");
  };
  await assert.rejects(t.visit(1, "pick"), /unavailable/);
  assert.equal(t.updates.length, 0);
  assert.equal(t.controller.records.size, 0);
});

test("one-shot bypass requires GET, exact tab and address, and is consumed on use or departure", async () => {
  const t = await context();
  for (const method of ["POST", "PUT", "UNKNOWN"]) {
    await t.visit(1, "pick", method);
    assert.equal((await t.choice(1)).record.canBypass, false);
    assert.equal((await t.choice(1, "visitOnce")).ok, false);
  }
  await t.visit(1, "pick");
  const duplicate = await Promise.all([t.choice(1, "visitOnce"), t.choice(1, "visitOnce")]);
  assert.equal(duplicate.filter(x => x.ok).length, 1);
  assert.match(await t.visit(2, "pick"), /chose\.html/);
  assert.equal(await t.visit(1, "pick"), base + "pick");
  assert.match(await t.visit(1, "pick"), /chose\.html/);
  await t.choice(1, "visitOnce");
  await t.visit(1, "other");
  assert.match(await t.visit(1, "pick"), /chose\.html/);
  await t.choice(1, "visitOnce");
  t.tick(11000);
  assert.match(await t.visit(1, "pick"), /chose\.html/);
});

test("failed dispatch leaves the original choice retryable and no pending bypass", async () => {
  const t = await context();
  await t.visit(1, "pick");
  const original = t.api.tabs.update;
  t.api.tabs.update = async () => {
    throw new Error("could not open");
  };
  for (const type of ["visitOnce", "chooseTarget"]) {
    assert.equal((await t.choice(1, type)).error, "retry");
    assert.equal((await t.choice(1)).record.kind, "choice");
  }
  t.api.tabs.update = original;
  assert.equal((await t.choice(1, "chooseTarget")).ok, true);
  assert.match(await t.visit(1, "pick"), /chose\.html/);
});

test("cycles stop before repeating, including after a worker restart", async () => {
  const t = await context();
  assert.equal(await t.visit(1, "a"), base + "b");
  await t.restart();
  await t.visit(1, "b");
  const { record } = await t.choice(1);
  assert.equal(record.reason, "cycle");
  assert.equal(record.source, base + "a");
  assert.deepEqual(
    [...record.steps, ...record.matches].map(x => x.lineNumber),
    [5, 6]
  );
  assert.equal((await t.choice(1, "chooseTarget")).ok, false);
  await t.visit(2, "self");
  assert.equal((await t.choice(2)).record.reason, "cycle");
  assert.equal(
    t.updates.some(([, url]) => url === base + "self"),
    false
  );
});

test("a server redirect on the same request keeps its extension history until completion", async () => {
  const t = await context(rule("start", "back"));
  assert.equal(await t.visit(1, "start", "GET", "request1"), base + "back");
  await t.visit(1, "back", "GET", "request2");
  t.controller.finishRequest({ tabId: 1, requestId: "request1" });
  t.tick(11000); // Time to bind an extension dispatch is not a timeout for the server.
  // The server returns a 302 to /start in request2.
  await t.visit(1, "start", "GET", "request2");
  assert.equal((await t.choice(1)).record.reason, "cycle");
  t.controller.finishRequest({ tabId: 1, requestId: "request2" });
  assert.equal(t.controller.requests.size, 0);
  assert.equal(await t.visit(1, "start", "GET", "request3"), base + "back");
});

test("repeated page returns stop, but not the first link, typed URLs, new tabs or a later visit", async () => {
  const origin = new URL(base).origin;
  const t = await context(rule("start", "landing"));
  const start = async (tabId, initiator) => {
    assert.equal(await t.visit(tabId, "start", "GET", "first", initiator), base + "landing");
    await t.visit(tabId, "landing", "GET", "next");
    t.controller.finishRequest({ tabId, requestId: "next" });
  };
  await start(1);
  await start(1, origin); // An ordinary link from landing back to start is allowed.
  await start(2, origin);
  await start(1); // Typed revisits are independent.
  await start(1, origin);
  t.state.revision++;
  t.controller.apply(t.state);
  await start(1, origin);
  await start(1, origin);
  t.state.enabled = false;
  t.controller.apply(t.state);
  t.state.enabled = true;
  t.controller.apply(t.state);
  await start(1, origin);
  await start(1, origin);
  await t.visit(1, "elsewhere", "GET", "leave", origin);
  await start(1, origin);
  await start(1, origin);
  t.tick(11000);
  await start(1, origin);
  await start(1, origin);
  await t.visit(1, "start", "GET", "second-return", origin);
  assert.equal((await t.choice(1)).record.reason, "cycle");
  assert.equal(t.tabs.get(2), base + "landing");
});

test("a transient session read or cleanup failure is retryable and cannot resurrect stale sessions", async () => {
  for (const operation of ["get", "remove"]) {
    const t = await context();
    const old = await t.visit(1, "pick");
    t.tick(600001);
    const abandoned = await t.visit(3, "pick2");
    const store = t.api.storage.session;
    const original = store[operation];
    store[operation] = async () => {
      store[operation] = original;
      throw new Error("session unavailable");
    };
    const worker = new Navigation(
      t.api,
      engine,
      async () => worker.apply(t.state),
      () => 1600001
    );
    await assert.rejects(worker.ready, /session unavailable/);
    t.controller = worker;
    assert.equal(await t.visit(2, "start"), base + "first");
    assert.equal((await t.choice(1, "chooseTarget", 0, old)).error, "expired");
    assert.equal((await t.choice(3, "chooseTarget", 0, abandoned)).error, "expired");
    assert.equal(t.storage["redirect.tab.1"], undefined);
  }
});

test("at the fifth hop, normal completion and multiple matches take priority over the limit", async () => {
  const rules = Array.from({ length: 5 }, (_, i) => rule("p" + i, "p" + (i + 1)));
  for (const [extra, reason] of [
    [[], "final"],
    [[rule("p5", "p6")], "limit"],
    [[rule("p5", "p6"), rule("p5", "another")], "multiple"],
    [[rule("p5", "p0")], "cycle"]
  ]) {
    const t = await context([...rules, ...extra].join("\n"));
    for (let i = 0; i < 5; i++) assert.equal(await t.visit(1, "p" + i), base + "p" + (i + 1));
    const end = await t.visit(1, "p5");
    if (reason === "final") assert.equal(end, base + "p5");
    else assert.equal((await t.choice(1)).record.reason, reason);
    assert.equal(
      t.updates.some(([, url]) => url === base + "p6"),
      false
    );
    assert.equal(await t.visit(1, "p0"), base + "p1");
  }
});

test("an obsolete result is dropped on a newer navigation, a changed rule or a pause", async () => {
  for (const action of ["leave", "save", "pause", "close"]) {
    const t = await context();
    const get = t.api.tabs.get;
    t.api.tabs.get = async id => {
      t.api.tabs.get = get;
      const stale = await get(id);
      if (action === "leave") await t.visit(1, "other");
      if (action === "save") Object.assign(t.state, { revision: 2, text: rule("start", "second") });
      if (action === "pause") t.state.enabled = false;
      if (action === "close") await t.controller.close(1);
      t.controller.apply(t.state);
      return stale;
    };
    await t.visit(1, "start");
    assert.deepEqual(t.updates, []);
    if (action === "save") assert.equal(await t.visit(1, "start"), base + "second");
  }
});

test("temporary visibility of the previous committed URL is retried with ownership checks", async () => {
  const t = await context();
  const get = t.api.tabs.get;
  t.api.tabs.get = async id => {
    t.api.tabs.get = get;
    return { id, url: "about:blank" };
  };
  assert.equal(await t.visit(1, "start"), base + "first");
  t.api.tabs.get = async id => ({ ...(await get(id)), pendingUrl: base + "other" });
  assert.equal(await t.visit(1, "start"), base + "start");
});

test("file loading events coalesce and only single targets receive a timestamp", async () => {
  const file = new URL("file:///tmp/测试 文件.txt").href;
  const target = base + "view?x=2&t=old#section";
  const t = await context("=" + file + "####" + target);
  t.tabs.set(1, file);
  const notify = change => t.controller.updated(1, change, { url: file });
  await notify({ status: "loading" });
  await notify({ url: file });
  await notify({ title: "Document" });
  await notify({ status: "complete", url: file });
  await t.controller.updated(2, { url: base + "?path=" + file }, { url: base + "?path=" + file });
  assert.deepEqual(t.updates, [[1, base + "view?x=2&t=1000000#section"]]);
  t.state.revision++;
  t.state.text += "\n=" + file + "####" + base + "alternate";
  t.tabs.set(1, file);
  await notify({ status: "loading", url: file });
  const result = await t.choice(1);
  assert.equal(result.record.canBypass, false);
  assert.equal((await t.choice(1, "chooseTarget")).ok, true);
  assert.equal(t.tabs.get(1), target);
});

test("Q02: the next draft rule sees the same file timestamp parameter as the actual request", () => {
  const file = "file:///Users/name/docs/index.html";
  const text = "=/docs/*.html####" + base + "index#part\n=" + base + "index####" + base + "unexpected";
  const simulate = rules => engine.simulate(file, engine.parseRedirectRules(rules));
  const single = simulate(text);
  assert.equal(single.steps.at(-1).url, base + "index#part");
  assert.equal(single.steps[0].fileTimestamp, true);
  const more = simulate(text + "\n^" + base + "index?t=####" + base + "next");
  assert.equal(more.steps[1].lineNumber, 3);
  assert.equal(more.steps.at(-1).url, base + "next");
  const pair = simulate(text + "\n=" + file + "####" + base + "elsewhere");
  assert.equal(pair.status, "multiple");
  assert.equal(pair.steps[0].fileTimestamp, undefined);
});

test("without file permission a file event cannot trigger navigation", async () => {
  const file = "file:///tmp/document.txt";
  const t = await context("=" + file + "####" + base);
  t.api.extension = {
    async isAllowedFileSchemeAccess() {
      return false;
    }
  };
  t.tabs.set(1, file);
  await t.controller.updated(1, { status: "loading", url: file }, { url: file });
  assert.deepEqual(t.updates, []);
});

test("a delayed tab commit for the original request cannot erase a fresh choice", async () => {
  const t = await context();
  await t.visit(1, "pick");
  await t.controller.updated(1, { url: base + "pick" }, { url: base + "pick" });
  assert.equal((await t.choice(1)).record.reason, "multiple");
});

test("a manual visit before dispatch cannot consume a provisional bypass", async () => {
  const t = await context();
  await t.visit(1, "pick");
  const set = t.api.storage.session.set;
  t.api.storage.session.set = async changes => {
    t.api.storage.session.set = set;
    await set(changes);
    await t.visit(1, "pick");
  };
  assert.equal((await t.choice(1, "visitOnce")).ok, false);
  assert.equal((await t.choice(1)).record.reason, "multiple");
});

test("dispatch counts only distinct executable targets for both GET and POST", async () => {
  const ignored = ["custom://example/one", "custom://example/two", "https://example.org:99999/"].map(
    target => "=" + base + "pick####" + target
  );
  const valid = [rule("pick", "stage"), "=" + base + "pick####/stage"];
  for (const method of ["GET", "POST"]) {
    const none = await context(ignored.join("\n"));
    assert.equal(await none.visit(1, "pick", method), base + "pick");
    assert.equal(none.updates.length, 0);
    const one = await context([...valid, ...ignored].join("\n"));
    assert.equal(await one.visit(1, "pick", method), base + "stage");
    const many = await context([...ignored, ...valid, rule("pick", "prod")].join("\n"));
    await many.visit(1, "pick", method);
    const { record } = await many.choice(1);
    assert.equal(record.canBypass, method === "GET");
    assert.deepEqual(
      record.matches.map(m => m.url),
      [base + "stage", base + "prod"]
    );
  }
});
