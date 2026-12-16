// One short-lived continuation per tab. Only an expected next request can advance a chain.
const SESSION_PREFIX = "redirect.tab.";
const CHOICE_LIFETIME = 10 * 60 * 1000;
const NEXT_REQUEST_LIFETIME = 10 * 1000;
const RETURN_WINDOW = 10 * 1000;

function destination(value, source) {
  try {
    const url = new URL(value, source);
    return ["http:", "https:", "file:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

class NavigationController {
  constructor(api, engine, readConfig, now = Date.now) {
    this.api = api;
    this.engine = engine;
    this.readConfig = readConfig;
    this.now = now;
    this.store = api.storage.session;
    this.records = new Map();
    this.expirations = new Map();
    this.tickets = new Map();
    this.requests = new Map();
    this.fileLoads = new Map();
    this.starting = null;
    this.recovering = false;
  }

  // Share one in-flight read, but never pin a rejected promise to the worker.
  get ready() {
    if (!this.starting) {
      this.starting = this.restore().catch(error => {
        // We could have missed a departure or pause during the outage. Do
        // not let an old choice or one-time bypass become valid on retry.
        this.recovering = true;
        this.starting = null;
        throw error;
      });
    }
    return this.starting;
  }

  async restore() {
    // Older Chrome versions have no storage.session. In that case a worker restart
    // expires outstanding links instead of persisting browsing data to disk.
    if (!this.store) return;
    const entries = await this.store.get(null);
    const expired = [];
    const current = [];
    for (const [key, record] of Object.entries(entries)) {
      if (!key.startsWith(SESSION_PREFIX)) continue;
      if (!this.recovering && record?.expiresAt > this.now())
        current.push([Number(key.slice(SESSION_PREFIX.length)), record]);
      else expired.push(key);
    }
    if (expired.length) await this.store.remove(expired);
    this.recovering = false;
    for (const [tabId, record] of current) this.remember(tabId, record);
  }

  // Purge expired data while the worker stays awake. restore() covers sleep,
  // and each request independently checks the deadline before acting.
  remember(tabId, record) {
    clearTimeout(this.expirations.get(tabId));
    this.records.set(tabId, record);
    const timer = setTimeout(() => this.drop(tabId, record).catch(() => {}), record.expiresAt - this.now());
    timer.unref?.(); // Do not keep a Node test process alive.
    this.expirations.set(tabId, timer);
  }

  forget(tabId) {
    this.records.delete(tabId);
    clearTimeout(this.expirations.get(tabId));
    this.expirations.delete(tabId);
  }

  async keep(tabId, record) {
    this.remember(tabId, record);
    try {
      if (this.store) await this.store.set({ [SESSION_PREFIX + tabId]: record });
    } catch (error) {
      if (this.records.get(tabId) === record) this.forget(tabId);
      throw error;
    }
  }

  async drop(tabId, record = this.records.get(tabId)) {
    if (!record || record !== this.records.get(tabId)) return;
    this.forget(tabId);
    if (this.store && record.kind !== "landing") await this.store.remove(SESSION_PREFIX + tabId);
  }

  async close(tabId) {
    this.tickets.delete(tabId);
    this.requests.delete(tabId);
    this.fileLoads.delete(tabId);
    await this.ready;
    await this.drop(tabId);
  }

  // A distinct object is also a cancellation token for in-flight async work.
  apply(state) {
    const old = this.snapshot;
    if (old && old.revision === state.revision && old.text === state.text && old.enabled === state.enabled) {
      return old;
    }
    if (old) this.requests.clear();
    this.snapshot = {
      revision: state.revision,
      enabled: state.enabled,
      text: state.text,
      rules: this.engine.parseRedirectRules(state.text)
    };
    for (const [tabId, record] of this.records) {
      if (old || !state.enabled || record.revision !== state.revision || record.expiresAt <= this.now()) {
        this.drop(tabId, record).catch(() => {});
      }
    }
    return this.snapshot;
  }

  invalidate(changes) {
    const active = this.snapshot;
    if (!active) return;
    // A late notification for the version we just confirmed must not cancel a new request.
    if (
      (!changes.jump_list || changes.jump_list.newValue === active.text) &&
      (!changes.jump_list_auto || Number(changes.jump_list_auto.newValue) === Number(active.enabled)) &&
      (!changes.rulesRevision || changes.rulesRevision.newValue === active.revision)
    )
      return;
    this.snapshot = null;
    this.requests.clear();
    for (const [tabId, record] of this.records) this.drop(tabId, record).catch(() => {});
  }

  pageURL(id) {
    return this.api.runtime.getURL("chose.html?id=" + id);
  }

  async isCurrent(tabId, ticket, state) {
    const active = () => this.tickets.get(tabId) === ticket && state === this.snapshot && state.enabled;
    // During rapid hops Chrome can briefly expose the preceding committed URL
    // without a pendingUrl. Wait for positive identification, never guess.
    for (const delay of [0, 16, 48, 112]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (!active() || (await this.readConfig()) !== state) return false;
      const tab = await this.api.tabs.get(tabId);
      if (!active()) return false;
      const url = tab.pendingUrl || tab.url;
      if (url && this.engine.addressKey(url) === this.engine.addressKey(ticket.url)) return true;
      if (tab.pendingUrl && tab.pendingUrl !== ticket.request?.start) return false;
    }
    return false;
  }

  // Only URL or loading events can start a file navigation. Ignore favicon,
  // title and completion updates from the same load.
  async updated(tabId, change, tab) {
    const fileLoad = this.fileLoads.get(tabId);
    if (change.status === "complete") this.fileLoads.delete(tabId);
    if (!change.url && change.status !== "loading") return;
    const url = tab.pendingUrl || change.url || tab.url;
    if (!url) return;
    if (url.startsWith("file:")) {
      if (fileLoad === url) return;
      this.fileLoads.set(tabId, url);
      return this.navigate(tabId, url, "FILE");
    }
    this.fileLoads.delete(tabId);
    // HTTP(S) navigations already consume the preceding record in navigate().
    // Their tab commit event can arrive *after* a new choice has been written.
    // Never let an old commit erase a choice or the next step of a fast chain.
    if (change.url && !/^https?:/i.test(url) && !this.tickets.has(tabId)) {
      await this.ready;
      const record = this.records.get(tabId);
      if (!record) return;
      const expected = record.kind === "choice" ? this.pageURL(record.id) : record.expected;
      if (expected === url) return;
      const current = await this.api.tabs.get(tabId);
      if (!this.tickets.has(tabId) && (current.pendingUrl || current.url) === url) {
        await this.drop(tabId, record);
      }
    }
  }

  finishRequest({ tabId, requestId }) {
    if (this.requests.get(tabId)?.id === requestId) this.requests.delete(tabId);
  }

  async navigate(tabId, url, method, requestId, initiator) {
    if (tabId < 0) return;
    const notSent = this.tickets.get(tabId)?.pending;
    const ticket = { url };
    // Server redirects reuse one webRequest ID. A server returning the user
    // from B to A must not reset the extension's A -> B loop protection.
    if (requestId) {
      const current = this.requests.get(tabId);
      ticket.request = current?.id === requestId ? current : { id: requestId, start: url, initiator };
      this.requests.set(tabId, ticket.request);
    }
    this.tickets.set(tabId, ticket);
    try {
      await this.ready;
      if (method === "FILE" && this.api.extension && !(await this.api.extension.isAllowedFileSchemeAccess())) return;
      const state = await this.readConfig();
      if (this.tickets.get(tabId) !== ticket || this.snapshot !== state || !state.enabled) return;
      const pending = this.records.get(tabId);
      const bound = ticket.request?.previous;
      const previous = bound || pending;
      const { addressKey } = this.engine;
      const key = addressKey(url);
      const usable =
        previous &&
        previous !== notSent &&
        previous.revision === state.revision &&
        // The deadline only guards the initial dispatch. A bound HTTP request
        // can spend longer than that waiting for a server redirect.
        (bound || previous.expiresAt > this.now()) &&
        (method === "GET" || method === "FILE");
      const firstUrl = previous?.kind === "next" && ticket.request ? ticket.request.start : url;
      const follows = usable && previous.expected === addressKey(firstUrl);

      // A script redirect starts another request ID. Without a gesture signal
      // an ordinary link from the landing page looks identical. Allow the first
      // return; only inherit history on a second return to the same source.
      const returning =
        usable &&
        previous.kind === "landing" &&
        method === "GET" &&
        ticket.request?.initiator === previous.origin &&
        previous.chain.visited.includes(key);
      const repeat = returning && previous.chain.returned === key;
      const removing = this.drop(tabId, pending);
      if (follows && previous.kind === "next" && ticket.request) {
        ticket.request.previous = previous;
        // Memory only, at most one landing per tab, discarded on departure.
        this.remember(tabId, {
          kind: "landing",
          origin: new URL(url).origin,
          landed: key,
          chain: previous.chain,
          revision: state.revision,
          expiresAt: this.now() + RETURN_WINDOW
        });
      }
      await removing;
      if (this.tickets.get(tabId) !== ticket || this.snapshot !== state) return;
      if (follows && previous.kind === "bypass") return;

      const chain =
        repeat || (follows && previous.kind === "next")
          ? { ...previous.chain, steps: [...previous.chain.steps] }
          : { source: url, canBypass: method === "GET", steps: [], visited: [] };
      if (returning) chain.returned = key;
      chain.canBypass = chain.canBypass && method === "GET" && /^https?:\/\//i.test(url);
      const visited = new Set(chain.visited);
      if (follows) visited.add(addressKey(firstUrl));
      if (repeat) visited.add(previous.landed);
      visited.add(key);
      const step = this.engine.decideStep(url, state.rules, visited, chain.steps.length);
      if (["final", "error", "unsupported"].includes(step.type)) return;

      const matches = step.matches.map(({ resolved, lineNumber, rule, matchType }) => ({
        url: resolved,
        lineNumber,
        rule,
        matchType
      }));
      const reason = step.type;

      let record, next;
      if (reason === "single") {
        const target = matches[0].url;
        next = target;
        chain.steps.push({ from: url, ...matches[0] });
        if (method === "FILE") {
          next = this.engine.fileDestination(target, this.now());
          visited.add(addressKey(target));
        }
        chain.visited = [...visited];
        record = {
          kind: "next",
          expected: addressKey(next),
          chain,
          revision: state.revision,
          expiresAt: this.now() + NEXT_REQUEST_LIFETIME
        };
      } else {
        const id = crypto.randomUUID();
        next = this.pageURL(id);
        record = {
          kind: "choice",
          id,
          reason,
          current: url,
          source: chain.source,
          matches,
          steps: chain.steps,
          canBypass: chain.canBypass,
          revision: state.revision,
          expiresAt: this.now() + CHOICE_LIFETIME
        };
      }
      if (!(await this.isCurrent(tabId, ticket, state))) return;
      ticket.pending = record;
      await this.keep(tabId, record);
      try {
        if (!(await this.isCurrent(tabId, ticket, state)) || this.records.get(tabId) !== record) {
          return await this.drop(tabId, record);
        }
        ticket.pending = null;
        ticket.dispatched = record;
        await this.api.tabs.update(tabId, { url: next });
      } catch (error) {
        await this.drop(tabId, record);
        throw error;
      }
    } finally {
      if (this.tickets.get(tabId) === ticket) this.tickets.delete(tabId);
    }
  }

  async choice(message, sender) {
    const tabId = sender.tab?.id;
    const expired = { ok: false, error: "expired" };
    if (
      !Number.isInteger(tabId) ||
      sender.frameId !== 0 ||
      sender.id !== this.api.runtime.id ||
      typeof message.id !== "string" ||
      sender.url !== this.pageURL(message.id)
    )
      return expired;

    await this.ready;
    const state = await this.readConfig();
    const record = this.records.get(tabId);
    if (!record || record.kind !== "choice" || record.id !== message.id) return expired;
    if (record.expiresAt <= this.now() || !state.enabled || state.revision !== record.revision) {
      await this.drop(tabId, record);
      return expired;
    }

    const ticket = { url: sender.url };
    const active = this.tickets.get(tabId);
    if (active && active.dispatched !== record) return { ok: false, error: "busy" };
    this.tickets.set(tabId, ticket);
    try {
      if (!(await this.isCurrent(tabId, ticket, state)) || this.records.get(tabId) !== record) return expired;
      if (message.type === "getChoseData") return { ok: true, record };
      const bypass = message.type === "visitOnce";
      let target;
      if (bypass && record.canBypass && /^https?:\/\//i.test(record.source)) {
        target = record.source;
      } else if (message.type === "chooseTarget" && record.reason === "multiple" && Number.isInteger(message.index)) {
        target = record.matches[message.index]?.url;
      }
      if (!target || destination(target, record.current) !== target) return expired;
      // Claim the session before dispatch. A second click cannot reuse it.
      try {
        if (bypass) {
          ticket.pending = {
            kind: "bypass",
            expected: this.engine.addressKey(target),
            revision: state.revision,
            expiresAt: this.now() + NEXT_REQUEST_LIFETIME
          };
          await this.keep(tabId, ticket.pending);
        } else await this.drop(tabId, record);
        if (!(await this.isCurrent(tabId, ticket, state)) || record.expiresAt <= this.now()) {
          if (this.tickets.get(tabId) === ticket) await this.drop(tabId);
          return expired;
        }
        ticket.pending = null;
        await this.api.tabs.update(tabId, { url: target });
        return { ok: true };
      } catch {
        if (this.tickets.get(tabId) === ticket && this.snapshot === state) {
          await this.keep(tabId, record);
          return { ok: false, error: "retry" };
        }
        return expired;
      }
    } finally {
      if (this.tickets.get(tabId) === ticket) this.tickets.delete(tabId);
    }
  }
}

if (typeof module !== "undefined") module.exports = NavigationController;
