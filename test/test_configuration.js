#!/usr/bin/env node

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const A = "=https://old.example.com/*####https://a.example.com/{1}";
const B = A.replace("a.example", "b.example");
const C = A.replace("a.example", "c.example");

function restart() {
  delete require.cache[require.resolve("../src/script/config-manager.js")];
  require("../src/script/config-manager.js");
  return globalThis.ConfigManager;
}

// storage.local returns a snapshot, even if the stored data changes before the promise settles.
function setup(initial = {}) {
  const data = structuredClone(initial);
  const writes = [];
  const local = {
    async get(keys) {
      return structuredClone(Object.fromEntries(keys.filter(k => k in data).map(k => [k, data[k]])));
    },
    async set(patch) {
      writes.push(structuredClone(patch));
      Object.assign(data, structuredClone(patch));
      globalThis.ConfigManager.invalidate();
    }
  };
  globalThis.chrome = { i18n: { getMessage: () => "" }, storage: { local } };
  return { cm: restart(), data, writes, local };
}

function save(cm, text, revision = 0, requestId = "save-1", discardBackup = false) {
  return cm.handleMessage({ type: "saveRules", text, revision, requestId, discardBackup });
}

test("first-save activation must not enable rules replaced in another window", async () => {
  const { cm, data } = setup({ jump_list: "", jump_list_auto: 0 });
  await save(cm, A);
  await save(cm, B, 1, "another-window");
  const enable = revision => cm.handleMessage({ type: "setAuto", enabled: true, revision });
  assert.equal((await enable("2")).error, "invalid");
  const stale = await enable(1);
  assert.equal(stale.error, "conflict");
  assert.equal(stale.state.text, B);
  assert.equal(data.jump_list_auto, 0);
  assert.equal((await enable(2)).state.enabled, true);
  assert.equal((await cm.handleMessage({ type: "setAuto", enabled: false })).state.enabled, false);
});

test("T02: preserved legacy rules, comments, empty values, sample files and old switches", async () => {
  const examples = ["zh-CN", "en"].flatMap(lang => {
    const file = `example_config.${lang}.txt`;
    return [
      readFileSync(path.join(__dirname, "../docs/public", file), "utf8"),
      readFileSync(path.join(__dirname, file), "utf8")
    ];
  });
  for (const text of [A, "\r\n# note\r\n", "", "invalid old line\n" + A, ...examples]) {
    for (const auto of [0, 1, "0", "1", true, false, undefined]) {
      const initial = { jump_list: text };
      if (auto !== undefined) initial.jump_list_auto = auto;
      const { cm, data, writes } = setup(initial);
      const state = await cm.initialize(false);
      assert.deepEqual(state, {
        text,
        enabled: auto === undefined || Number(auto) === 1,
        revision: 0,
        requestId: "",
        backup: null
      });
      assert.deepEqual(await cm.initialize(true), state);
      assert.deepEqual(data, initial);
      assert.equal(writes.length, 0);
    }
  }
});

test("T02: only saved or backed-up four-hash headings survive draft validation", async () => {
  const headers = ["#### docs.example.com", "####开发环境", "#### /docs", "#### https://example.org"];
  const original = [...headers, A].join("\r\n");
  const { cm, data, writes } = setup({ jump_list: original, jump_list_auto: 0 });
  assert.equal((await cm.initialize()).text, original);
  const moved = [B, ...headers, "# old note"].join("\n");
  assert.ok((await save(cm, moved)).ok);
  assert.equal(data.rulesBackup.text, original);
  // Both versions contain the same heading. This does not permit a second copy.
  for (const extra of [...headers, "####another.example", "#### https://bad.example"]) {
    assert.equal((await save(cm, moved + "\n" + extra, 1, "bad")).error, "invalid");
  }
  assert.equal(writes.length, 1);
  assert.ok((await save(cm, C, 1, "remove")).ok);
  assert.ok((await save(restart(), moved, 2, "restore")).ok);
  assert.equal(data.jump_list, moved);
  assert.equal(data.jump_list_auto, 0);
  assert.equal(data.rulesBackup.text, C);
  assert.ok((await save(restart(), A, 3, "forget", true)).ok);
  assert.equal((await save(restart(), moved, 4, "reintroduce")).error, "invalid");
  assert.equal(data.jump_list, A);
});

test("T02: missing rules do not reset the stored switch or activate a new profile", async () => {
  const { cm, writes } = setup({ jump_list_auto: 1 });
  assert.equal((await cm.initialize()).enabled, true);
  assert.equal(await cm.hasConfig(), false);
  assert.equal(writes.length, 0);

  const unknown = setup();
  assert.equal((await unknown.cm.getState()).enabled, false);
  assert.equal((await unknown.cm.initialize()).enabled, false);
  assert.equal(unknown.writes.length, 0);
  const first = await save(unknown.cm, A);
  assert.equal(first.ok, true);
  assert.equal(first.state.backup, null);
  assert.equal(first.state.enabled, false);
  assert.equal((await restart().getState()).enabled, false);
});

test("T03: fresh install and intentional clear remain empty offline, including force refresh", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw new Error("offline");
  });
  const { cm, data, writes } = setup();
  const state = await cm.initialize(true);
  assert.equal(state.enabled, false);
  assert.deepEqual(data, { jump_list: "", jump_list_auto: 0 });
  await cm.initialize(true);
  assert.equal(writes.length, 1);
  assert.equal(await cm.hasConfig(), true);
  assert.equal(await cm.getConfig(true), "");
  await cm.handleMessage({ type: "setAuto", enabled: true });
  await save(cm, A);
  const result = await save(cm, "", 1, "clear", true);
  assert.equal(result.ok, true);
  assert.equal(result.state.enabled, true);
  assert.equal(result.state.backup, null);
  assert.equal(await restart().getConfig(true), "");
  assert.equal(fetch.mock.callCount(), 0);
});

test("T04: storage errors and damaged values never cause writes or silent fallback", async () => {
  for (const broken of [
    { jump_list: null },
    { jump_list: {} },
    { jump_list_auto: "enabled" },
    { rulesRevision: -2 },
    { rulesBackup: { text: A } },
    { rulesRequestId: [] }
  ]) {
    const { cm, writes } = setup(broken);
    await assert.rejects(cm.initialize(true));
    await assert.rejects(cm.getState());
    assert.equal((await save(cm, B)).error, "read");
    assert.equal(writes.length, 0);
  }

  const { cm, local, writes } = setup({ jump_list: A });
  await cm.getState();
  const get = local.get;
  local.get = async () => {
    throw new Error("read failed");
  };
  assert.equal((await cm.handleMessage({ type: "getConfigState" })).error, "read");
  assert.equal((await save(cm, B)).error, "read");
  await assert.rejects(cm.getState());
  assert.equal(writes.length, 0);
  local.get = get;
  assert.equal((await cm.getState()).text, A);
});

test("T05: two windows saving the same version cannot overwrite each other", async () => {
  const { cm, writes } = setup({ jump_list: A, jump_list_auto: 1 });
  const [first, second, navigation] = await Promise.all([save(cm, B), save(cm, C, 0, "other"), cm.getState()]);
  assert.equal(first.ok, true);
  assert.equal(second.error, "conflict");
  assert.deepEqual(second.state, first.state);
  assert.equal(navigation.text, B);
  assert.equal(navigation.revision, 1);
  assert.equal(writes.length, 1);
  assert.equal((await save(cm, C, 1, first.state.requestId)).error, "conflict");
});

test("T05: saving identical text or replaying a confirmed request never rotates history", async () => {
  const { cm, writes } = setup({ jump_list: A });
  const { state } = await save(cm, B);
  assert.deepEqual(await save(cm, B, 1, "same-text"), { ok: true, state });
  assert.deepEqual(await save(restart(), B), { ok: true, state });
  assert.equal(writes.length, 1);
});

test("T05: saving checks the switch the user saw without treating a replay as a new save", async () => {
  for (const expectedEnabled of [true, false]) {
    const backup = { text: C, revision: 6, time: 1 };
    const { cm, writes } = setup({
      jump_list: A,
      jump_list_auto: Number(expectedEnabled),
      rulesRevision: 7,
      rulesBackup: backup
    });
    const request = { type: "saveRules", text: B, revision: 7, requestId: "draft", expectedEnabled };
    const [switched, stale] = await Promise.all([
      cm.handleMessage({ type: "setAuto", enabled: !expectedEnabled }),
      cm.handleMessage(request)
    ]);
    assert.deepEqual(stale, { ok: false, error: "enabledChanged", state: switched.state });
    assert.deepEqual(await cm.handleMessage({ ...request, text: "", discardBackup: true }), stale);
    assert.deepEqual(stale.state.backup, backup);
    assert.deepEqual(writes, [{ jump_list_auto: Number(!expectedEnabled) }]);

    const confirmed = { ...request, expectedEnabled: !expectedEnabled, requestId: "confirmed" };
    assert.equal((await cm.handleMessage(confirmed)).state.text, B);
    assert.equal((await cm.handleMessage(request)).error, "conflict");
    const reverted = await cm.handleMessage({ type: "setAuto", enabled: expectedEnabled });
    assert.deepEqual(await cm.handleMessage(confirmed), reverted);
    assert.equal(writes.length, 3);
  }
});

test("T06: neither retry path can apply a paused draft after another window switches on", async () => {
  const { cm, local, writes } = setup({ jump_list: A, jump_list_auto: 0 });
  const request = { type: "saveRules", text: B, revision: 0, requestId: "failed", expectedEnabled: false };
  const set = local.set;
  local.set = async () => {
    throw new Error("quota");
  };
  assert.equal((await cm.handleMessage(request)).error, "write");
  local.set = set;
  const { state } = await cm.handleMessage({ type: "setAuto", enabled: true });
  for (const discardBackup of [true, false]) {
    const result = await cm.handleMessage({ ...request, discardBackup });
    assert.deepEqual(result, { ok: false, error: "enabledChanged", state });
  }
  assert.deepEqual(writes, [{ jump_list_auto: 1 }]);
});

test("T06: failed write preserves the old version and supports explicit retry without backup", async () => {
  const { cm, data, local } = setup({ jump_list: A, jump_list_auto: 0 });
  const set = local.set;
  local.set = async patch => {
    if (patch.rulesBackup) throw new Error("quota");
    return set(patch);
  };
  const failed = await save(cm, B);
  assert.equal(failed.error, "write");
  assert.equal(failed.state.text, A);
  assert.equal(failed.state.revision, 0);
  assert.equal(data.jump_list, A);
  const retried = await save(cm, B, 0, "save-1", true);
  assert.equal(retried.ok, true);
  assert.equal(retried.state.enabled, false);
  assert.equal(retried.state.backup, null);
});

test("T06: lost acknowledgement after persistence is resolved by reading back the stored request", async () => {
  const { cm, local, writes } = setup({ jump_list: A });
  const set = local.set;
  local.set = async patch => {
    await set(patch);
    throw new Error("response lost");
  };
  const result = await save(cm, B);
  assert.equal(result.ok, true);
  assert.deepEqual(await restart().getState(), result.state);
  assert.equal(writes.length, 1);
});

test("T06: uncertain write cannot report success or expose a stale cached version", async () => {
  const { cm, local, writes } = setup({ jump_list: A });
  const { get, set } = local;
  local.set = async patch => {
    await set(patch);
    local.get = async () => {
      throw new Error("cannot confirm");
    };
  };
  assert.deepEqual(await save(cm, B), { ok: false, error: "unknown" });
  await assert.rejects(cm.getState());
  local.get = get;
  const next = restart();
  const { state } = await next.handleMessage({ type: "getConfigState" });
  assert.equal(state.requestId, "save-1");
  assert.equal(state.text, B);
  assert.equal((await save(next, B)).ok, true);
  assert.equal(writes.length, 1);
});

test("T07: saving rules while paused never enables navigation, and toggles do not rewrite rules", async () => {
  const { cm, writes } = setup({ jump_list: A, jump_list_auto: 1 });
  const [paused, saved, active] = await Promise.all([
    cm.handleMessage({ type: "setAuto", enabled: false }),
    save(cm, B),
    cm.handleMessage({ type: "setAuto", enabled: true })
  ]);
  assert.equal(paused.state.text, A);
  assert.equal(saved.state.enabled, false);
  assert.deepEqual(active.state, { ...saved.state, enabled: true });
  assert.equal(active.state.text, B);
  assert.deepEqual(writes[0], { jump_list_auto: 0 });
  assert.equal("jump_list_auto" in writes[1], false);
  assert.deepEqual(writes[2], { jump_list_auto: 1 });
});

test("T08: navigation waits for storage confirmation and invalidated reads cannot restore stale data", async () => {
  const { cm, local, data } = setup({ jump_list: A });
  const { get, set } = local;
  let first = true;
  local.get = async keys => {
    const old = await get(keys);
    if (first) {
      first = false;
      data.jump_list = B;
      cm.invalidate();
    }
    return old;
  };
  assert.equal((await cm.getState()).text, B);

  let release;
  local.set = async patch => {
    await new Promise(resolve => {
      release = resolve;
    });
    return set(patch);
  };
  const saving = save(cm, C);
  let read = false;
  const navigation = cm.getState().then(state => {
    read = true;
    return state;
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(read, false);
  release();
  const { state } = await saving;
  assert.equal(state.text, C);
  assert.deepEqual(await navigation, state);
  assert.equal((await restart().getState()).text, C);
});

test("T09: malformed drafts and invalid mutations are rejected, while extraction and warnings are valid", async () => {
  const { cm, writes } = setup({ jump_list: A });
  for (const bad of ["broken-rule", "####target.com", null, 7]) {
    assert.equal((await save(cm, bad)).error, "invalid");
  }
  assert.equal((await save(cm, B, -1)).error, "invalid");
  assert.equal((await save(cm, B, 0, "")).error, "invalid");
  for (const expectedEnabled of [null, 0, "true"]) {
    const bad = { type: "saveRules", text: B, revision: 0, requestId: "bad", expectedEnabled };
    assert.equal((await cm.handleMessage(bad)).error, "invalid");
  }
  assert.equal((await cm.handleMessage({ type: "setAuto", enabled: "0" })).error, "invalid");
  assert.equal((await cm.handleMessage({ type: "clearBackup" })).error, "invalid");
  assert.equal(writes.length, 0);
  assert.equal((await save(cm, "source.example.com####\n" + A.replace("{1}", "{9}"))).ok, true);
});

test("T19: restoring changes only the saved text and rotates a single local backup until cleared", async () => {
  const { cm, writes, data } = setup({ jump_list: A, jump_list_auto: 0 });
  const { state } = await save(cm, B);
  assert.equal(state.backup.text, A);
  assert.equal(state.backup.revision, 0);
  assert.ok(Number.isFinite(state.backup.time));
  assert.equal(writes.length, 1);
  assert.equal((await cm.handleMessage({ type: "clearBackup", revision: 0 })).error, "conflict");
  const restored = await save(cm, state.backup.text, 1, "restore");
  assert.equal(restored.state.text, A);
  assert.equal(restored.state.enabled, false);
  assert.equal(restored.state.backup.text, B);
  assert.equal(restored.state.backup.revision, 1);
  const cleared = await cm.handleMessage({ type: "clearBackup", revision: 2 });
  assert.deepEqual(cleared.state, { ...restored.state, backup: null });
  assert.deepEqual(writes[2], { rulesBackup: null });
  assert.equal(data.rulesBackup, null);
  assert.deepEqual(await restart().getState(), cleared.state);
});
