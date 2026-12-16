import { $, el, t, button, changeView, confirmAction, docLink } from "./ui.js";
import { getAnalysis, jumpTo } from "./editor.js";
import { beginLesson, checkLesson, endLesson } from "./onboarding.js";

const modes = {
  single: { field: $("test_url"), output: $("test_result") },
  batch: { field: $("batch_urls"), output: $("batch_result") }
};
let current = modes.single;
const statuses = ["redirected", "unmatched", "multiple", "cycle", "limit", "error"];

function announce(text) {
  $("announcer").textContent = text;
}

function logsFor(item) {
  const box = el("details");
  const level = el("select");
  const levels = ["DEBUG", "INFO", "WARN", "ERROR"];
  for (const name of levels) level.add(new Option(name, name));
  level.value = "INFO";
  level.setAttribute("aria-label", t("level"));
  const output = el("pre", "", "logs");
  const status = el("span", "", "hint");
  status.role = "status";
  const lines = full =>
    item.logs
      .filter(log => levels.indexOf(log.level) >= level.selectedIndex)
      .map(log => (full ? log : RedirectEngine.redactLog(log)))
      .map(log => {
        const data = log.data && Object.keys(log.data).length ? " " + JSON.stringify(log.data) : "";
        return log.timestamp.slice(11, 19) + " [" + log.level + "] " + log.message + data;
      })
      .join("\n");
  async function copy(full) {
    try {
      await navigator.clipboard.writeText(lines(full));
      status.textContent = t("copied");
    } catch {
      status.textContent = t("cannotCopy");
    }
  }
  const safe = button(t("copy"), () => copy(false));
  const complete = button(t("full"), () => confirmAction(t("full"), t("privacy"), t("full"), () => copy(true)));
  const clear = button(t("clear"), () => {
    item.logs = [];
    render();
  });
  const controls = el("div", null, "actions");
  controls.append(level, safe, complete, clear);
  function render() {
    const text = lines(true);
    output.textContent = text || t("noLogs");
    status.textContent = "";
    safe.disabled = complete.disabled = !text;
    clear.disabled = !item.logs.length;
  }
  level.onchange = render;
  box.ontoggle = () => {
    if (box.open) render();
  };
  box.append(el("summary", t("logs")), controls, status, output);
  return box;
}

function ruleLink(match) {
  const link = button(t("hit", match.lineNumber), () => jumpTo(match.lineNumber, link), "link");
  link.dataset.line = match.lineNumber;
  return link;
}

function destination(url) {
  const node = el("code", "", "destination");
  node.dir = "ltr";
  // Preserve the exact address and make only the authority's host stand out.
  const host = url.match(/^([a-z][\w+.-]*:\/\/(?:[^/?#]*@)?)([^/?#]+)/i);
  if (host) node.append(host[1], el("b", host[2]), url.slice(host[0].length));
  else node.textContent = url;
  return node;
}

function matchDetail(match, target, blocked, single = false) {
  const row = el("div", null, "step");
  const type = chrome.i18n.getMessage("choseMatchType" + match.matchType[0].toUpperCase() + match.matchType.slice(1));
  row.append(
    single ? el("span", t("match"), "hint") : ruleLink(match),
    el("span", type || match.matchType),
    el("code", match.rule)
  );
  if (match.captures?.length) {
    const values = match.captures
      .map((v, i) => (match.captureLabels?.[i] ?? "{" + (i + 1) + "}") + " = " + v)
      .join(" · ");
    row.append(el("span", t("captures"), "hint"), el("code", values, "capture-values"));
  }
  if (!single && target) row.append(el("code", (blocked ? t("blocked") + " " : "→ ") + target, "step-target"));
  return row;
}

function inputAction(mode, item) {
  const batch = mode === modes.batch;
  const edit = button(
    batch ? t("editLine", item.line) : t("editUrl"),
    () => {
      const field = mode.field;
      field.focus({ preventScroll: true });
      field.setSelectionRange(item.start, item.end);
      if (batch) {
        const lineHeight = parseFloat(getComputedStyle(field).lineHeight);
        field.scrollTop = (item.line - 1) * lineHeight - field.clientHeight / 3;
        field.scrollLeft = 0;
      }
      field.scrollIntoView({ block: "nearest" });
    },
    "link edit-input"
  );
  edit.dataset.editInput = item.line;
  return edit;
}

function outcome(item, brief) {
  if (item.errorKind === "input") return t("invalidUrl");
  const label = t(brief ? "batch_" + item.status : item.status);
  if (!item.simulationOnly || item.status === "error") return label;
  if (item.status === "redirected") return t("simulationOnly");
  return label + " · " + t("simulationOnly");
}

function resultHelp({ status, url, steps }) {
  if (status === "cycle" || status === "limit") return docLink("loopHelp", "troubleshooting.html#loop");
  if (status === "multiple") return docLink("multipleHelp", "troubleshooting.html#multiple");
  if (/^file:/i.test(url) || steps.some(step => /^file:/i.test(step.targetUrl)))
    return docLink("filesHelp", "troubleshooting.html#files");
  if (status === "unmatched") return docLink("unmatchedHelp", "troubleshooting.html#unmatched");
}

function renderItem(item, mode, index) {
  const { status, steps, errorKind, simulationOnly } = item;
  const result = el("div", "", "result " + (simulationOnly && status !== "error" ? "simulation" : status));
  if (mode === modes.single) result.dataset.status = status;
  const heading = el("div", null, "result-heading");
  heading.append(el("strong", outcome(item, false)));
  const single = status === "redirected" && steps.length === 2 && steps[0].type === "single";
  if (single) heading.append(ruleLink(steps[0]));
  result.append(heading);
  const last = steps.at(-1);
  if (status !== "error") result.append(destination(last.url));
  if (status === "error") {
    const hint = errorKind === "input" ? "errorHint" : errorKind === "target" ? "targetHint" : "executionHint";
    result.append(el("div", t(hint)));
  } else {
    if (simulationOnly) result.append(el("div", t("unsupported")));
    if (status !== "redirected" && status !== "unmatched") result.append(el("div", t(status + "Hint")));
  }
  const container = el("div");
  if (steps.some(step => step.fileTimestamp)) result.append(el("div", t("fileTimestamp"), "hint"));
  container.append(result);
  for (const step of steps) {
    if (step.type === "multiple") {
      for (const match of step.matches) container.append(matchDetail(match, match.url, false));
    } else if (step.lineNumber) {
      container.append(matchDetail(step, step.targetUrl, step.type !== "single", single));
    }
  }
  if (errorKind === "input" && mode === modes.single) {
    container.append(inputAction(mode, item));
  } else if (errorKind === "execution") {
    const retry = button(t("retry"), () => {
      const next = simulate(item, mode.rules);
      mode.items[index] = next;
      if (mode === modes.batch) {
        const row = batchRow(next, index, mode);
        container.closest(".batch-line").replaceWith(row);
        row.querySelector("details").open = true;
        row.querySelector("summary").focus();
        updateSummary(mode);
      } else {
        const replacement = renderItem(next, mode, index);
        container.replaceWith(replacement);
        (replacement.querySelector("[data-retry]") || mode.field).focus();
        announce(outcome(next, false));
      }
    });
    retry.dataset.retry = "true";
    container.append(retry);
  }
  const help = resultHelp(item);
  if (help) container.append(help);
  container.append(logsFor(item));
  return container;
}

function updateSummary(mode) {
  const counts = [t("total", mode.items.length)];
  for (const status of statuses) {
    const items = mode.items.filter(item => item.status === status);
    const previews = status === "error" ? 0 : items.filter(item => item.simulationOnly).length;
    if (items.length > previews) counts.push(t("batch_" + status) + "\u00a0" + (items.length - previews));
    if (previews) counts.push(outcome({ status, simulationOnly: true }, true) + "\u00a0" + previews);
  }
  const text = counts.join(" · ");
  $("batch_summary").textContent = text;
  announce(text);
  checkLesson(mode.items, mode.skipped);
}

function batchRow(item, index, mode) {
  const wrapper = el("div", null, "batch-line");
  const row = el("details", null, "batch-item");
  row.dataset.status = item.status;
  row.dataset.inputLine = item.line;
  const summary = el("summary");
  const number = el("span", String(item.line), "line-number");
  number.setAttribute("aria-label", t("inputNumber", item.line));
  const source = el("span", null, "test-source");
  const address = el("code", item.steps[0]?.url ?? item.url);
  address.dir = "ltr";
  source.append(address);
  if (item.status === "redirected") {
    const target = el("span", null, "test-target");
    target.append(el("span", t("target")), destination(item.steps.at(-1).url));
    source.append(target);
  }
  summary.append(
    number,
    el("b", outcome(item, true), item.simulationOnly && item.status !== "error" ? "simulation" : item.status),
    source
  );
  row.append(summary);
  row.ontoggle = () => {
    if (!row.open || row.childElementCount > 1) return;
    row.append(renderItem(item, mode, index));
    if (mode.stale) disableLinks(row);
  };
  wrapper.addEventListener("keydown", e => {
    if (e.key === "Escape" && row.open) {
      row.open = false;
      summary.focus();
    }
  });
  wrapper.append(row);
  // The edit action stays keyboard-accessible even while the details are closed.
  if (item.errorKind === "input") {
    wrapper.classList.add("invalid-input");
    wrapper.append(inputAction(mode, item));
  }
  return wrapper;
}

function render(mode) {
  const { output, items, skipped } = mode;
  mode.stale = false;
  output.replaceChildren();
  const stale = el("p", t("stale"), "stale");
  stale.hidden = true;
  output.append(stale);
  if (skipped.length) output.append(el("p", t("skipped", skipped.join(", ")), "skipped"));
  if (mode === modes.single) {
    output.append(renderItem(items[0], mode, 0));
    announce(outcome(items[0], false));
    return;
  }
  updateSummary(mode);
  const head = el("div", null, "batch-head");
  head.append(el("span", t("inputLine")), el("span", t("result")), el("span", t("sourceUrl")));
  output.append(head);
  const rows = document.createDocumentFragment();
  items.forEach((item, index) => rows.append(batchRow(item, index, mode)));
  output.append(rows);
}

function simulate({ url, line, start, end }, rules) {
  return { url, line, start, end, ...RedirectEngine.simulate(url, rules) };
}

async function run(mode) {
  const urls = [];
  let start = 0;
  // A filtered array index or indexOf(url) cannot distinguish duplicate input lines.
  mode.field.value.split("\n").forEach((raw, i) => {
    const end = start + raw.length;
    if (raw.trim()) urls.push({ url: raw.trim(), line: i + 1, start, end });
    start = end + 1;
  });
  if (!urls.length) {
    mode.field.setCustomValidity(t("testUrl"));
    mode.field.reportValidity();
    return;
  }
  const { rules, diagnostics } = getAnalysis();
  const token = {};
  const items = [];
  mode.running = token;
  const progress = el("p", null, "hint");
  mode.output.prepend(progress);
  let sliceStart = performance.now();
  for (const url of urls) {
    items.push(simulate(url, rules));
    if (items.length < urls.length && performance.now() - sliceStart > 35) {
      progress.textContent = t("progress", items.length, urls.length);
      await new Promise(resolve => setTimeout(resolve, 0));
      if (token !== mode.running) {
        progress.remove();
        return;
      }
      sliceStart = performance.now();
    }
  }
  mode.running = null;
  mode.rules = rules;
  mode.skipped = diagnostics.filter(d => d.severity === "error").map(d => d.lineNumber);
  mode.items = items;
  if (mode === current) $("test_placeholder").hidden = true;
  render(mode);
}

function disableLinks(parent) {
  parent.querySelectorAll("[data-line], [data-retry], [data-edit-input]").forEach(b => {
    b.disabled = true;
  });
}

function invalidate(mode) {
  mode.running = null;
  const stale = mode.output.querySelector(".stale");
  if (!stale || !stale.hidden) return;
  mode.stale = true;
  if (mode === modes.batch) $("batch_summary").textContent = "";
  stale.hidden = false;
  disableLinks(mode.output);
}

export function invalidateTests() {
  Object.values(modes).forEach(invalidate);
}

function selectMode(id) {
  current.scroll = $("test_body").scrollTop;
  current = modes[id];
  for (const key of Object.keys(modes)) {
    $("mode_" + key).setAttribute("aria-pressed", String(key === id));
    $(key + "_test_panel").hidden = key !== id;
  }
  $("test_placeholder").hidden = !!current.items || (current === modes.batch && !$("lesson").hidden);
  $("test_body").scrollTop = current.scroll || 0;
}

export function offerExamples(example) {
  function load() {
    for (const [mode, text] of [
      [modes.single, example.yes],
      [modes.batch, example.yes + "\n" + example.no]
    ]) {
      if (mode.field.value === text) continue;
      mode.field.value = text;
      mode.field.dispatchEvent(new Event("input"));
    }
    // Prefer the newly appended line over an identical rule already in the user's draft.
    const match = getAnalysis().rules.findLast(rule => rule.originalRule === example.rule);
    if (match) beginLesson(example, match.lineNumber);
    selectMode("batch");
    changeView("tests");
    modes.batch.field.focus();
  }
  const occupied = modes.single.field.value || modes.batch.field.value;
  if (!occupied) load();
  $("load_inputs").hidden = false;
  $("load_inputs").onclick = () => confirmAction(t("examples"), t("replaceInputs"), t("examples"), load);
}

export function initTests() {
  for (const [id, mode] of Object.entries(modes)) {
    $("mode_" + id).onclick = () => selectMode(id);
    $(id + "_form").onsubmit = event => {
      event.preventDefault();
      run(mode);
    };
    mode.field.addEventListener("input", () => {
      mode.field.setCustomValidity("");
      if (mode === modes.batch) endLesson();
      invalidate(mode);
    });
  }
}
