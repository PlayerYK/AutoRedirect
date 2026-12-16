import { $, t, mod, button, el, notice, verificationNotice, dialog, close, confirmAction } from "./ui.js";
import { input, loadText, syncSavedState, jumpTo, getAnalysis, locateError, appendRule, initEditor } from "./editor.js";
import { initTests, invalidateTests, offerExamples } from "./tester.js";
import { examples } from "./examples.js";
import { openGenerator } from "./generator.js";
import { endLesson, showHelp } from "./onboarding.js";

const toggle = $("extension_enabled_switch");
const save = $("save");
const compact = matchMedia("(max-width: 1210px)");
let state;
let conflict;
let pending;
let busy = false;
let refreshAfter = false;
let unavailable = false;
let editNumber = 0;
let savedCount = 0;
let firstSave = false;
let offerRevision = null;
let deepLink = location.hash;
const normalize = text => text.replace(/\r\n?/g, "\n");
let baseline = "";
const dirty = () => input.value !== baseline;
const count = text => RedirectEngine.parseRedirectRules(text).length;

function updateControls() {
  const changed = dirty();
  const locked = busy || unavailable || !!pending || !state;
  toggle.checked = state?.enabled ?? false;
  toggle.disabled = locked;
  $("activation").hidden = locked || changed || !state || state.enabled || offerRevision !== state.revision;
  save.disabled = locked || !changed;
  save.textContent = t(state?.enabled ? "apply" : "save");
  save.title = mod + "S";
  $("history").disabled = locked || !state.backup;
  $("restore").disabled = locked || !changed;
  // A dirty editor must never conceal which rules the background has acknowledged.
  const status = $("switch_status");
  let key;
  if (busy) key = pending && !pending.checking ? "saving" : state ? "checking" : "loading";
  else if (pending) key = "unknown";
  else if (unavailable || !state) key = "unavailable";
  else key = state.enabled ? "active" : "paused";
  const label = t(key, savedCount);
  if (status.textContent !== label) status.textContent = label;
  status.classList.toggle("warning", unavailable || (!!pending && !busy));
  const draft = $("draft_status");
  const savedLocally = pending?.stored && editNumber === pending.number;
  draft.hidden = !changed || (pending && editNumber === pending.number && !savedLocally);
  draft.classList.toggle("dirty", !savedLocally);
  if (!draft.hidden) {
    draft.textContent = savedLocally
      ? t("savedLocal")
      : compact.matches
        ? t("dirty")
        : t("draftCount", getAnalysis().rules.length);
  }
}

function revealLink() {
  if (!deepLink || !state) return;
  const args = new URLSearchParams(deepLink.slice(1));
  deepLink = "";
  const line = Number(args.get("rule"));
  if (!Number.isInteger(line) || line < 1) return;
  if (dirty() || args.get("revision") !== String(state.revision)) notice(t("lineChanged"), null, null, true);
  else jumpTo(line);
}

function adopt(next, keepDraft, ownSave = false) {
  const previous = state;
  state = next;
  if (!previous) firstSave = next.revision === 0 && !next.text && !next.enabled;
  else if (!ownSave && previous.revision !== next.revision) firstSave = false;
  if (next.enabled || next.revision !== offerRevision) offerRevision = null;
  if (previous?.text !== next.text) {
    baseline = normalize(next.text);
    savedCount = count(next.text);
  }
  syncSavedState(next, keepDraft);
  if (
    !ownSave &&
    keepDraft &&
    dirty() &&
    (!previous || previous.text !== next.text || previous.revision !== next.revision)
  ) {
    conflict = next;
  }
  if (!dirty()) conflict = null;
  if (previous && (previous.revision !== next.revision || previous.enabled !== next.enabled) && !ownSave && !conflict)
    notice();
  if (conflict) notice(t("other"), t("compare"), compareRemote, true);
  revealLink();
}

async function message(request) {
  let timeout;
  try {
    const expired = new Promise(resolve => {
      timeout = setTimeout(() => resolve({ ok: false, error: "unknown" }), 6000);
    });
    return (await Promise.race([chrome.runtime.sendMessage(request), expired])) || { ok: false, error: "unknown" };
  } catch {
    return { ok: false, error: "unknown" };
  } finally {
    clearTimeout(timeout);
  }
}

function completed() {
  busy = false;
  if (refreshAfter && !pending) {
    refreshAfter = false;
    void refresh();
  } else updateControls();
}

function applied(snapshot, number) {
  pending = null;
  conflict = null;
  adopt(snapshot, editNumber !== number, true);
  notice();
  if (!firstSave || !savedCount) return;
  // A practice template may be saved between the first run and a personal rule.
  // Only offer activation for the confirmed, unchanged, non-example list.
  const builtIn = rule => examples.some(example => example.rule === rule.originalRule);
  const unchanged = editNumber === number && !dirty();
  if (unchanged && getAnalysis().rules.every(builtIn)) return;
  firstSave = false;
  if (!unchanged || snapshot.enabled || getAnalysis().rules.some(builtIn)) return;
  offerRevision = snapshot.revision;
  $("activation_text").textContent = savedCount === 1 ? t("savedOnePaused") : t("savedPaused", savedCount);
  $("enable_saved").textContent = savedCount === 1 ? t("enableOne") : t("enableAll", savedCount);
}

async function refresh() {
  if (busy) {
    refreshAfter = true;
    return;
  }
  busy = true;
  if (pending) pending.checking = true;
  updateControls();
  const response = await message({ type: "getConfigState" });
  unavailable = !response.ok;
  if (unavailable) {
    if (pending) verificationNotice(t("unknown"), refresh);
    else notice(t("readFailure"), t("retry"), refresh, true);
  } else if (pending) {
    const { request, number } = pending;
    const latest = response.state;
    if (latest.requestId === request.requestId && latest.text === request.text) {
      applied(latest, number);
    } else {
      pending = null;
      adopt(latest, true);
      showSaveFailure(request);
    }
  } else {
    if ($("notice_action").onclick === refresh) notice();
    adopt(response.state, dirty());
  }
  completed();
}

function reviewSwitch() {
  notice(t("enabledChanged"), null, null, true);
}

function showSaveFailure(request) {
  if (conflict) return;
  if (request.expectedEnabled !== state.enabled) return reviewSwitch();
  notice(t("notSaved"), t("retry"), () => requestSave(request), true);
}

async function saveSnapshot(request, number) {
  if (busy && !pending && dirty() && !conflict) return notice(t("waitSave"));
  if (busy || pending || unavailable || !state) return;
  if (conflict || request.revision !== state.revision) return compareRemote();
  if (request.expectedEnabled !== state.enabled) return reviewSwitch();
  busy = true;
  pending = { request, number };
  notice();
  updateControls();
  const response = await message(request);
  if (response.ok) {
    applied(response.state, number);
  } else if (response.error === "unknown") {
    let stored = false;
    try {
      stored = (await chrome.storage.local.get("rulesRequestId")).rulesRequestId === request.requestId;
    } catch {
      /* The background will read the state again on request. */
    }
    pending.stored = stored;
    verificationNotice(t(stored ? "notApplied" : "unknown"), refresh);
  } else {
    pending = null;
    if (response.error === "read") {
      unavailable = true;
      notice(t("readFailure"), t("retry"), refresh, true);
    } else if (response.error === "invalid") {
      locateError();
      notice(t("invalid"), null, null, true);
    } else if (response.error === "write") {
      if (!request.discardBackup && editNumber === number) {
        const showRetry = () => {
          if (!busy && !pending && !unavailable && !conflict && dirty() && editNumber === number) {
            showSaveFailure(request);
          }
        };
        $("dialog").addEventListener("close", showRetry, { once: true });
        const retry = action => {
          $("dialog").removeEventListener("close", showRetry);
          close();
          action();
        };
        dialog(
          t("notSaved"),
          [el("p", t("backupFailed"))],
          [
            button(t("cancel"), close),
            button(
              t("discardBackup"),
              () => retry(() => saveSnapshot({ ...request, discardBackup: true }, number)),
              "danger"
            ),
            button(t("retry"), () => retry(() => requestSave(request)), "primary")
          ]
        );
      } else showSaveFailure(request);
    }
    if (response.state) adopt(response.state, true);
    if (response.error === "enabledChanged" && !conflict) reviewSwitch();
  }
  completed();
}

function requestSave(previousRequest) {
  if ($("dialog").open) return;
  if (busy && !pending && dirty() && !conflict) return notice(t("waitSave"));
  if (save.disabled) return;
  if (conflict) return compareRemote();
  const expectedEnabled = previousRequest?.expectedEnabled ?? state.enabled;
  if (expectedEnabled !== state.enabled) return reviewSwitch();
  if (locateError()) return notice(t("invalid"), null, null, true);
  // Textareas normalize line endings. A verbatim restore should keep the original bytes.
  const original = previousRequest?.text ?? state.backup?.text;
  const text = original && normalize(original) === input.value ? original : input.value;
  const request = {
    type: "saveRules",
    text,
    requestId: crypto.randomUUID(),
    revision: state.revision,
    expectedEnabled
  };
  const number = editNumber;
  if (savedCount && !getAnalysis().rules.length) {
    const discard = el("input");
    discard.type = "checkbox";
    const label = el("label");
    label.append(discard, " " + t("discardBackup"));
    dialog(
      t("removeAll"),
      [el("p", t("removeHint")), label],
      [
        button(t("cancel"), close),
        button(
          t("confirmSave"),
          () => {
            close();
            saveSnapshot({ ...request, discardBackup: discard.checked }, number);
          },
          "primary"
        )
      ]
    );
  } else {
    void saveSnapshot(request, number);
  }
}

async function changeSetting(request) {
  if (busy || !state || pending || unavailable) return;
  busy = true;
  updateControls();
  const response = await message(request);
  if (response.ok) {
    adopt(response.state, dirty());
    if (!conflict && request.type === "clearBackup") notice(t("removed"));
    if (!conflict && !dirty() && request.type === "setAuto" && request.revision !== undefined) notice(t("verifyVisit"));
  } else if (response.error === "conflict" && response.state) {
    adopt(response.state, dirty());
    if (!conflict) notice(t("checkCurrent"), null, null, true);
  } else {
    unavailable = true;
    verificationNotice(t("checkSettings"), refresh);
  }
  completed();
}

function diff(before, after) {
  const box = el("pre", null, "diff");
  const left = normalize(before).split("\n");
  const right = normalize(after).split("\n");
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    if (left[i] === right[i]) continue;
    if (left[i] !== undefined) box.append(el("span", i + 1 + " − " + left[i], "removed"));
    if (right[i] !== undefined) box.append(el("span", i + 1 + " + " + right[i], "added"));
  }
  if (!box.childNodes.length) box.textContent = t("same");
  return box;
}

function restoreCurrent() {
  close();
  conflict = null;
  notice();
  loadText(state.text);
  input.focus();
}

function compareRemote() {
  const latest = state;
  dialog(
    t("other"),
    [el("p", t("compareHint")), diff(state.text, input.value)],
    [
      button(t("cancel"), close),
      button(t("loadSaved"), () => {
        if (state.revision !== latest.revision) return compareRemote();
        confirmAction(t("loadSaved"), t("lose"), t("loadSaved"), restoreCurrent);
      }),
      button(
        t("keepDraft"),
        () => {
          if (state.revision !== latest.revision) return compareRemote();
          close();
          conflict = null;
          notice();
        },
        "primary"
      )
    ]
  );
}

function showHistory() {
  const { backup, revision, text } = state;
  const load = () => {
    close();
    if (revision !== state.revision || backup.time !== state.backup?.time) return notice(t("lineChanged"));
    loadText(backup.text);
    input.focus();
  };
  dialog(
    t("previous"),
    [
      el("p", t("compareBackup", savedCount, count(backup.text), new Date(backup.time).toLocaleString())),
      diff(text, backup.text)
    ],
    [
      button(
        t("deleteBackup"),
        () =>
          confirmAction(t("deleteBackup"), t("permanent"), t("deleteBackup"), () =>
            changeSetting({ type: "clearBackup", revision })
          ),
        "danger"
      ),
      button(t("cancel"), close),
      button(
        t("loadBackup"),
        () => (dirty() ? confirmAction(t("loadBackup"), t("lose"), t("loadBackup"), load) : load()),
        "primary"
      )
    ]
  );
}

function insert(example) {
  close();
  appendRule(example.rule);
  offerExamples(example);
}

function generate() {
  openGenerator({ getDraft: () => input.value, insert: appendRule });
}

initTests();
initEditor(() => {
  offerRevision = null;
  endLesson();
  editNumber++;
  if (!dirty()) conflict = null;
  if (!pending && !conflict && !unavailable) notice();
  invalidateTests();
  updateControls();
});
$("help").onclick = showHelp;
$("history").onclick = showHistory;
$("restore").onclick = () => confirmAction(t("restore"), t("lose"), t("restore"), restoreCurrent);
$("templates").onclick = () => {
  const generator = button(t("generatorTitle"), generate, "secondary");
  generator.id = "template_generator";
  dialog(
    t("templates"),
    [
      el("p", t("templateHint")),
      ...examples.map(example => {
        const item = button(t(example.name), () => insert(example), "template");
        item.append(el("code", example.rule));
        return item;
      })
    ],
    [generator]
  );
};
$("open_generator").onclick = generate;
$("enable_later").onclick = () => {
  offerRevision = null;
  updateControls();
  toggle.focus();
};
$("enable_saved").onclick = () => {
  if (toggle.disabled || dirty() || state.enabled || offerRevision !== state.revision) return;
  const revision = offerRevision;
  offerRevision = null;
  void changeSetting({ type: "setAuto", enabled: true, revision });
};
$("insert_example").onclick = () => insert(examples[0]);
compact.addEventListener("change", updateControls);
toggle.onchange = () => changeSetting({ type: "setAuto", enabled: toggle.checked });
save.onclick = () => requestSave();
document.addEventListener("keydown", event => {
  if (event.isComposing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "s") return;
  event.preventDefault();
  if (!event.repeat) requestSave();
});
window.addEventListener("beforeunload", event => {
  if (!dirty() && !pending) return;
  event.preventDefault();
  event.returnValue = true;
});
window.addEventListener("hashchange", () => {
  deepLink = location.hash;
  revealLink();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (pending) {
    if (changes.rulesRequestId?.newValue !== pending.request.requestId) refreshAfter = true;
    return;
  }
  void refresh();
});
updateControls();
void refresh();
