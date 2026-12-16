import { $, t, mod, button, changeView } from "./ui.js";

export const input = $("jump_list");
const mirror = $("highlight_layer");
const gutter = $("line_numbers");
const content = document.createElement("div");
mirror.append(content);
const styles = getComputedStyle(input);
const lineHeight = parseFloat(styles.lineHeight);
const paddingTop = parseFloat(styles.paddingTop);
const paddingLeft = parseFloat(styles.paddingLeft);
let analysis;
let storedState;
let commentLines = [];
let dismissed = false;
let loaded = false;
let onEdit;
let replacing = false;
let returnTarget;
let currentLine = 0;
let lines = [];
let paintedStart = -1;
let paintedEnd = -1;

function renderLine(line, offset) {
  const escape = RedirectEngine.escapeHtml;
  if (commentLines[paintedStart + offset]) return '<span class="hl-comment">' + escape(line) + "</span>";
  const at = line.indexOf("####");
  if (at < 0) return escape(line);
  const source = line.slice(0, at);
  const cls = source.startsWith("=")
    ? "exact"
    : source.startsWith("^")
      ? "prefix"
      : source.startsWith("*") || source.endsWith("$")
        ? "suffix"
        : source.endsWith("*")
          ? "prefix"
          : "contains";
  return (
    '<span class="hl-' +
    cls +
    '">' +
    escape(source) +
    '</span><span class="hl-separator">####</span>' +
    '<span class="hl-target">' +
    escape(line.slice(at + 4)) +
    "</span>"
  );
}

function resizeMirror([{ contentRect }]) {
  if (!contentRect.width || !contentRect.height) return;
  // Match the textarea's client box, excluding classic scrollbars. ResizeObserver
  // retains the fractional CSS pixels lost by clientWidth/clientHeight at zoom.
  mirror.style.width = contentRect.width + paddingLeft + parseFloat(styles.paddingRight) + "px";
  gutter.style.height = mirror.style.height = contentRect.height + paddingTop + parseFloat(styles.paddingBottom) + "px";
  syncScroll();
}

function syncScroll() {
  const { scrollTop, scrollLeft, clientHeight, clientWidth, scrollWidth } = input;
  if (!clientWidth || !clientHeight) return;
  // Keep the full scroll extent (including long lines outside the viewport),
  // but only create syntax spans for visible lines plus a buffer on either side.
  const first = Math.max(0, Math.floor((scrollTop - paddingTop) / lineHeight));
  const last = Math.min(lines.length, Math.ceil((scrollTop + clientHeight - paddingTop) / lineHeight));
  content.style.width = scrollWidth - paddingLeft + "px";
  if (first < paintedStart || last > paintedEnd) {
    const buffer = Math.ceil(clientHeight / lineHeight);
    paintedStart = Math.max(0, first - buffer);
    paintedEnd = Math.min(lines.length, last + buffer);
    content.style.height = lines.length * lineHeight + "px";
    content.style.paddingTop = paintedStart * lineHeight + "px";
    content.innerHTML = lines.slice(paintedStart, paintedEnd).map(renderLine).join("\n") + "\n";
  }
  gutter.scrollTop = mirror.scrollTop = scrollTop;
  mirror.scrollLeft = scrollLeft;
  mirror.style.setProperty("--active-line", paddingTop + currentLine * lineHeight - scrollTop + "px");
}

function cursor() {
  const text = input.value.slice(0, input.selectionStart);
  currentLine = text.split("\n").length - 1;
  $("position").textContent = t("position", currentLine + 1, text.length - text.lastIndexOf("\n"));
  syncScroll();
}

export function jumpTo(line, target) {
  changeView("rules");
  if (line < 1 || line > lines.length) return;
  const start = line === 1 ? 0 : lines.slice(0, line - 1).join("\n").length + 1;
  input.focus({ preventScroll: true });
  input.setSelectionRange(start, start + lines[line - 1].length);
  input.scrollTop = (line - 1) * lineHeight - input.clientHeight / 3;
  input.scrollLeft = 0;
  returnTarget = target;
  $("return_result").hidden = !target;
  syncScroll();
}

export function getAnalysis() {
  return analysis;
}

function showIssues(show) {
  const fragment = document.createDocumentFragment();
  if (show) {
    for (const d of analysis.diagnostics) {
      fragment.append(button(t("line", d.lineNumber) + " · " + t(d.code), () => jumpTo(d.lineNumber), d.severity));
    }
  }
  $("diagnostics").replaceChildren(fragment);
  $("issues").setAttribute("aria-expanded", String(show));
  $("diagnostics").hidden = !show;
}

export function locateError() {
  const error = analysis.diagnostics.find(d => d.severity === "error");
  if (error) {
    showIssues(true);
    jumpTo(error.lineNumber);
    $("diagnostics").querySelector(".error")?.scrollIntoView({ block: "nearest" });
  }
  return !!error;
}

function render() {
  const text = input.value;
  lines = text.split("\n");
  paintedEnd = -1;
  analysis = RedirectEngine.analyzeRules(text, storedState);
  const { rules, diagnostics } = analysis;
  const issues = new Map();
  let errors = 0;
  for (const d of diagnostics) {
    if (d.severity === "error") errors++;
    if (issues.get(d.lineNumber) !== "error") issues.set(d.lineNumber, d.severity);
  }
  gutter.innerHTML =
    lines
      .map((_, i) => {
        const cls = issues.get(i + 1);
        return cls ? '<span class="' + cls + '">' + (i + 1) + "</span>" : i + 1;
      })
      .join("\n") + "\n";
  // A saved four-hash heading and a new missing source can look identical.
  // Use the parser's decision for the highlight, counts and comment action.
  commentLines = lines.map((line, i) => line.trimStart().startsWith("#") && !issues.has(i + 1));
  $("rule_count").textContent = t("ruleCount", rules.length, commentLines.filter(Boolean).length);
  $("issues").textContent = t("issues", errors, diagnostics.length - errors);
  $("issues").className = errors ? "error" : diagnostics.length ? "warning" : "";
  $("issues").disabled = !diagnostics.length;
  if (!$("diagnostics").hidden) showIssues(diagnostics.length > 0);
  $("welcome").hidden = !loaded || !!text || dismissed;
  $("return_result").hidden = true;
  returnTarget = null;
  cursor();
}

export function syncSavedState(next, keepDraft) {
  const changed = storedState?.text !== next.text || storedState?.backup?.text !== next.backup?.text;
  storedState = next;
  const previous = analysis;
  if (!keepDraft) loadText(next.text, next.revision > 0 || !!next.text || next.enabled);
  // Removing a backup can change validation even when the draft stays put.
  if (changed && previous === analysis && /^[^\S\n]*####/m.test(input.value)) render();
}

export function loadText(text, returningUser = false) {
  // Avoid showing first-run actions briefly while an existing user's rules load.
  if (returningUser) dismissed = true;
  // Compare using the same line breaks that a textarea exposes, preserving
  // the stored original and active results when only the auto switch changes.
  text = text.replace(/\r\n?/g, "\n");
  if (loaded && input.value === text && analysis) {
    if (dismissed) $("welcome").hidden = true;
    return;
  }
  loaded = true;
  input.value = text;
  edited();
}

function edited() {
  if (replacing) return;
  render();
  onEdit();
}

// Native insertion keeps comment edits and template insertion in Chrome's undo stack.
function replaceRange(start, end, value) {
  changeView("rules");
  input.focus();
  input.setSelectionRange(start, end);
  // Chrome can dispatch two input events per line of an insertText command.
  // Analyze and repaint only once, after the whole selection has changed.
  replacing = true;
  try {
    if (!document.execCommand("insertText", false, value)) input.setRangeText(value, start, end, "end");
  } finally {
    replacing = false;
    edited();
  }
}

export function appendRule(rule) {
  const text = input.value;
  replaceRange(text.length, text.length, (text && !text.endsWith("\n") ? "\n" : "") + rule);
  input.scrollTop = input.scrollHeight;
}

function comment() {
  const { value, selectionStart: from, selectionEnd: to } = input;
  const start = value.slice(0, from).lastIndexOf("\n") + 1;
  const next = value.indexOf("\n", to > from && value[to - 1] === "\n" ? to - 1 : to);
  const end = next < 0 ? value.length : next;
  const lines = value.slice(start, end).split("\n");
  const first = value.slice(0, start).split("\n").length - 1;
  const remove = lines.every((line, i) => !line.trim() || commentLines[first + i]);
  const text = lines
    .map(line => {
      if (!line.trim()) return line;
      if (remove) return line.replace(/^(\s*)# ?/, "$1");
      // Add one layer to the entire selection so toggling twice cannot
      // activate rules that were already commented out.
      return "# " + line;
    })
    .join("\n");
  if (text === value.slice(start, end)) return;
  replaceRange(start, end, text);
  input.setSelectionRange(start, start + text.length);
}

export function initEditor(handler) {
  onEdit = handler;
  $("issues").onclick = () => showIssues($("diagnostics").hidden);
  $("btn_comment_toggle").title = mod + "/";
  $("shortcut").textContent = mod + "S " + t("save");
  $("btn_comment_toggle").onclick = comment;
  $("blank").onclick = () => input.focus();
  $("return_result").onclick = () => {
    changeView("tests");
    if (returnTarget?.isConnected && !returnTarget.disabled && returnTarget.getClientRects().length) {
      returnTarget.focus();
    } else {
      $("return_result").hidden = true;
      returnTarget = null;
      ($("single_test_panel").hidden ? $("batch_urls") : $("test_url")).focus();
    }
  };
  input.addEventListener("focus", () => {
    dismissed = true;
    $("welcome").hidden = true;
  });
  input.addEventListener("input", edited);
  input.addEventListener("scroll", syncScroll);
  new ResizeObserver(resizeMirror).observe(input);
  document.addEventListener("selectionchange", cursor);
  input.addEventListener("keydown", e => {
    if (!e.isComposing && (e.ctrlKey || e.metaKey) && e.key === "/") {
      e.preventDefault();
      comment();
    }
  });
  render();
}
