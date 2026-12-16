/**
 * 规则只从本地读取。所有访问共用后台队列，避免导航在保存期间看到旧快照。
 * jump_list 和 jump_list_auto 保持旧格式，版本信息仅在用户修改之后写入。
 */
(() => {
  const engine =
    typeof module !== "undefined" && module.exports ? require("./redirect-engine.js") : globalThis.RedirectEngine;
  const keys = ["jump_list", "jump_list_auto", "rulesRevision", "rulesRequestId", "rulesBackup"];
  const isVersion = value => Number.isSafeInteger(value) && value >= 0;

  function decode(data) {
    const {
      jump_list: text = "",
      jump_list_auto: auto = data.jump_list === undefined ? 0 : 1,
      rulesRevision: revision = 0,
      rulesRequestId: requestId = "",
      rulesBackup: backup = null
    } = data;

    // 存在原文却缺开关的旧版本默认开启。两键都缺失时不推断为旧安装。
    if (
      typeof text !== "string" ||
      ![0, 1, "0", "1", false, true].includes(auto) ||
      !isVersion(revision) ||
      typeof requestId !== "string" ||
      (backup !== null &&
        (typeof backup.text !== "string" || !isVersion(backup.revision) || !Number.isFinite(backup.time)))
    ) {
      throw new TypeError("Invalid stored configuration");
    }

    return Object.freeze({
      text,
      enabled: Number(auto) === 1,
      revision,
      requestId,
      backup: backup && Object.freeze({ text: backup.text, revision: backup.revision, time: backup.time })
    });
  }

  function sameData(a, b) {
    return keys.every(key => {
      const left = a[key];
      const right = b[key];
      if (key !== "rulesBackup" || !left || !right) return left === right;
      return left.text === right.text && left.revision === right.revision && left.time === right.time;
    });
  }

  class RuleStore {
    constructor() {
      this.baseConfigUrl = "https://playeryk.github.io/AutoRedirect/example_config";
      this.cache = null;
      this.current = null;
      this.isLoading = false;
      this.generation = 0;
      this.queue = Promise.resolve();
    }

    enqueue(operation) {
      const result = this.queue.then(operation);
      // 一次读取失败不能阻塞之后的重试。
      this.queue = result.then(
        () => {},
        () => {}
      );
      return result;
    }

    invalidate() {
      this.generation++;
      this.current = null;
      this.cache = null;
    }

    async read(force = false) {
      if (this.current && !force) return this.current;
      this.invalidate();
      this.isLoading = true;
      try {
        let generation;
        let data;
        do {
          generation = this.generation;
          data = await chrome.storage.local.get(keys);
          // 等待期间收到 onChanged 时，丢弃迟到的旧读取。
        } while (generation !== this.generation);
        const state = decode(data);
        this.current = { data, state };
        this.cache = state.text;
        return this.current;
      } finally {
        this.isLoading = false;
      }
    }

    async write(before, changes) {
      this.invalidate();
      let rejected = false;
      try {
        await chrome.storage.local.set(changes);
      } catch {
        rejected = true;
      }

      // 即使在收到回执前断开，也先核实写入结果，绝不重放未确认的写入。
      let after;
      try {
        after = await this.read();
      } catch {
        return { ok: false, error: "unknown" };
      }

      const { state } = after;
      if (sameData(after.data, { ...before.data, ...changes })) return { ok: true, state };
      if (sameData(after.data, before.data)) return { ok: false, error: rejected ? "write" : "unknown", state };
      return { ok: false, error: "conflict", state };
    }

    initialize(isFreshInstall = false) {
      return this.enqueue(async () => {
        const before = await this.read(true);
        if (!isFreshInstall || before.data.jump_list !== undefined || before.data.jump_list_auto !== undefined) {
          return before.state;
        }
        const response = await this.write(before, { jump_list: "", jump_list_auto: 0 });
        if (!response.ok) throw new Error(response.error);
        return response.state;
      });
    }

    getState(force = false) {
      return this.enqueue(async () => (await this.read(force)).state);
    }

    handleMessage(message) {
      return this.enqueue(async () => {
        let before;
        try {
          before = await this.read(true);
        } catch {
          return { ok: false, error: "read" };
        }

        const { state } = before;
        const invalid = { ok: false, error: "invalid", state };
        const conflict = { ok: false, error: "conflict", state };
        const unchanged = { ok: true, state };
        switch (message?.type) {
          case "getConfigState":
            return unchanged;
          case "setAuto":
            if (typeof message.enabled !== "boolean") return invalid;
            // A first-save prompt refers to one particular saved list. The
            // regular toolbar switch can still operate on the latest state.
            if (message.revision !== undefined) {
              if (!isVersion(message.revision)) return invalid;
              if (message.revision !== state.revision) return conflict;
            }
            if (state.enabled === message.enabled && before.data.jump_list_auto !== undefined) return unchanged;
            return this.write(before, { jump_list_auto: Number(message.enabled) });
          case "clearBackup":
            if (!isVersion(message.revision)) return invalid;
            if (message.revision !== state.revision) return conflict;
            return state.backup ? this.write(before, { rulesBackup: null }) : unchanged;
          case "saveRules":
            break;
          default:
            return invalid;
        }

        const { text, revision, requestId, expectedEnabled, discardBackup = false } = message;
        if (
          typeof text !== "string" ||
          !isVersion(revision) ||
          typeof requestId !== "string" ||
          !requestId.trim() ||
          (expectedEnabled !== undefined && typeof expectedEnabled !== "boolean") ||
          typeof discardBackup !== "boolean"
        ) {
          return invalid;
        }
        // 重试上一次已成功的请求时，不再轮换备份或递增版本。
        if (requestId === state.requestId) return text === state.text ? unchanged : conflict;
        if (revision !== state.revision) return conflict;
        // 开关变化不递增规则版本。保存时还需核对用户看到的是“保存”还是“保存并应用”。
        if (expectedEnabled !== undefined && expectedEnabled !== state.enabled)
          return { ok: false, error: "enabledChanged", state };
        if (engine.analyzeRules(text, state).diagnostics.some(item => item.severity === "error")) return invalid;
        if (text === state.text && before.data.jump_list !== undefined) return unchanged;
        if (!isVersion(revision + 1)) return invalid;

        const changes = {
          jump_list: text,
          rulesRevision: revision + 1,
          rulesRequestId: requestId,
          rulesBackup:
            discardBackup || before.data.jump_list === undefined
              ? null
              : { text: state.text, revision, time: Date.now() }
        };
        // 没有开关时将推断值与首次保存原子写入，避免首次加入规则意外启用。
        if (before.data.jump_list_auto === undefined) changes.jump_list_auto = Number(state.enabled);
        return this.write(before, changes);
      });
    }

    // 保留旧接口。强制刷新只重读本地，示例地址只用于手动查阅。
    async getConfig(forceRefresh = false) {
      return (await this.getState(forceRefresh)).text;
    }

    async saveConfig(text) {
      const { revision, enabled } = await this.getState();
      const result = await this.handleMessage({
        type: "saveRules",
        text,
        revision,
        expectedEnabled: enabled,
        requestId: `legacy-${revision}-${Date.now()}`
      });
      if (!result.ok) throw new Error(result.error);
    }

    clearCache() {
      this.invalidate();
    }

    hasConfig() {
      return this.enqueue(async () => (await this.read()).data.jump_list !== undefined);
    }

    async getConfigStatus() {
      const hasMemoryCache = this.cache !== null;
      const isLoading = this.isLoading;
      const hasLocalStorage = await this.hasConfig();
      return { hasLocalStorage, hasMemoryCache, isLoading, configUrl: this.getConfigUrl() };
    }

    getBrowserLanguage() {
      return globalThis.chrome?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "en";
    }

    getConfigUrl() {
      const suffix = this.getBrowserLanguage().startsWith("zh") ? "zh-CN" : "en";
      return `${this.baseConfigUrl}.${suffix}.txt`;
    }

    setConfigUrl(baseUrl) {
      this.baseConfigUrl = baseUrl.replace(/(\.(zh-CN|en))?\.txt$/, "");
      this.clearCache();
    }
  }

  globalThis.ConfigManager = globalThis.configManager = new RuleStore();
})();
