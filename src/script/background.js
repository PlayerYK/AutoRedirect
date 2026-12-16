importScripts("redirect-engine.js", "config-manager.js", "navigation.js");

// Do not retain or print the user's real URLs. The options page has its own test logger.
RedirectEngine.Logger.setLevel(Infinity);

const navigation = new NavigationController(chrome, RedirectEngine, readRuntime);
const configTypes = new Set(["getConfigState", "saveRules", "setAuto", "clearBackup"]);
const choiceTypes = new Set(["getChoseData", "chooseTarget", "visitOnce"]);
let actionState;

function reportUnavailable() {
  console.warn("AutoRedirect: unable to complete this operation.");
}

function syncAction(enabled) {
  if (actionState?.enabled === enabled) return actionState.ready;
  const name = enabled ? "on" : "off";
  const title = chrome.i18n.getMessage(enabled ? "redirectEnabledTitle" : "redirectPausedTitle");
  const ready = Promise.all([
    chrome.action.setIcon({
      path: {
        19: chrome.runtime.getURL("images/icon_19_" + name + ".png"),
        38: chrome.runtime.getURL("images/icon_38_" + name + ".png")
      }
    }),
    chrome.action.setTitle({ title })
  ]).catch(error => {
    if (actionState?.ready === ready) actionState = undefined;
    throw error;
  });
  actionState = { enabled, ready };
  return ready;
}

async function readRuntime() {
  await navigation.ready;
  const state = await ConfigManager.getState();
  const snapshot = navigation.apply(state);
  // Failure to draw the toolbar icon must not disable rule processing.
  await syncAction(state.enabled).catch(reportUnavailable);
  return snapshot;
}

async function initialize(installation) {
  if (installation) await ConfigManager.initialize(installation.reason === "install");
  await readRuntime();
}

async function configure(message) {
  const response = await ConfigManager.handleMessage(message);
  if (response.state) {
    let snapshot;
    try {
      snapshot = await readRuntime();
    } catch {
      // A completed local write is not confirmation that navigation is ready.
      // The settings page can verify its request ID without writing again.
      if (!response.ok) return { ok: false, error: "read" };
      return message.type === "saveRules"
        ? { ok: false, error: "unknown", state: response.state }
        : { ok: false, error: "unknown" };
    }
    // Do not confirm a stale write after another page saved or paused.
    if (
      response.ok &&
      (response.state.revision !== snapshot.revision ||
        response.state.text !== snapshot.text ||
        response.state.enabled !== snapshot.enabled)
    ) {
      return { ok: false, error: "conflict", state: await ConfigManager.getState() };
    }
  }
  return response;
}

// Register synchronously so a sleeping worker receives the event which woke it.
chrome.runtime.onInstalled.addListener(details => initialize(details).catch(reportUnavailable));
chrome.runtime.onStartup.addListener(() => initialize().catch(reportUnavailable));
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
const webPages = { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] };
chrome.webRequest.onBeforeRequest.addListener(details => {
  navigation
    .navigate(details.tabId, details.url, details.method, details.requestId, details.initiator)
    .catch(reportUnavailable);
}, webPages);
chrome.webRequest.onCompleted.addListener(details => navigation.finishRequest(details), webPages);
chrome.webRequest.onErrorOccurred.addListener(details => navigation.finishRequest(details), webPages);
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  navigation.updated(tabId, change, tab).catch(reportUnavailable);
});
chrome.tabs.onRemoved.addListener(tabId => navigation.close(tabId).catch(reportUnavailable));

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !sender.url) return;
  let operation;
  if (configTypes.has(message?.type) && sender.url.split("#")[0] === chrome.runtime.getURL("options.html")) {
    operation = configure(message);
  } else if (choiceTypes.has(message?.type)) {
    operation = navigation.choice(message, sender);
  } else return;
  operation.then(respond, () => respond({ ok: false, error: "unknown" }));
  return true;
});

chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace !== "local") return;
  ConfigManager.invalidate();
  navigation.invalidate(changes);
  readRuntime().catch(reportUnavailable);
});

initialize().catch(reportUnavailable);
