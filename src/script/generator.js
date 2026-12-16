import { $, button, close, dialog, el, t } from "./ui.js";
import { getAnalysis, jumpTo } from "./editor.js";

function parseAddress(raw, source) {
  if (/[\r\n\u2028\u2029]|####/.test(raw)) return { error: t("generatorOneLine") };
  const text = raw.trim();
  if (!text) return {};
  if (source && /[*#]/.test(text)) return { error: t("generatorSourcePattern") };
  if (!source && /\{\d+\}/.test(text)) return { error: t("generatorPlaceholder") };
  // URL() repairs missing slashes and accepts credentials. Neither belongs in this form.
  if (!/^https?:\/\/[^/\\?#\s]/i.test(text) || /[\\\t]/.test(text)) return { error: t("generatorUrl") };
  try {
    const url = new URL(text);
    if (url.username || url.password) return { error: t("generatorUrl") };
    if (source && url.href.includes("*")) return { error: t("generatorSourcePattern") };
    return { href: url.href };
  } catch {
    return { error: t("generatorUrl") };
  }
}

function checkDraft(draft, rule, source, target) {
  const issue = (key, line) => ({ error: line ? t(key, line) : t(key), line });
  if (RedirectEngine.addressKey(target) === source) return issue("generatorSame");
  const error = draft.diagnostics.find(diagnostic => diagnostic.severity === "error");
  if (error) return issue("generatorErrorLine", error.lineNumber);

  // Distinct spellings can resolve to the same destination. The engine keeps
  // the earliest line in that case, so also verify which rule won.
  const [added] = RedirectEngine.parseRedirectRules(rule);
  if (!added) return issue("generatorCheck");
  added.lineNumber = draft.nextLine;
  const { status, steps, simulationOnly } = RedirectEngine.simulate(source, draft.rules.concat(added));
  const [first, next] = steps;
  if (first?.type === "multiple") return issue("generatorConflict", first.matches[0].lineNumber);
  if (first?.type !== "single") return issue("generatorCheck");
  if (first.lineNumber !== added.lineNumber) return issue("generatorDuplicate", first.lineNumber);
  if (status === "cycle") return { error: t("generatorLoop"), line: next?.lineNumber };
  if (next?.type === "multiple") return issue("generatorChain", next.matches[0].lineNumber);
  if (next?.lineNumber) return issue("generatorChain", next.lineNumber);
  if (simulationOnly || status !== "redirected" || next?.url !== target) return issue("generatorCheck");
  return {};
}

function addressField(id, label, placeholder) {
  const group = el("label", label);
  // A one-row textarea preserves pasted line breaks for validation.
  const field = el("textarea");
  field.id = id;
  field.rows = 1;
  field.wrap = "off";
  field.inputMode = "url";
  field.autocomplete = "off";
  field.autocapitalize = "off";
  field.spellcheck = false;
  field.required = true;
  field.placeholder = placeholder;
  field.setAttribute("aria-describedby", "generator_status");
  group.append(field);
  return { group, field };
}

export function openGenerator({ getDraft, insert }) {
  const form = el("form");
  form.id = "generator_form";
  const from = addressField("generator_source", t("generatorSource"), "https://app.example.com/start");
  const to = addressField("generator_target", t("generatorTarget"), "https://app.example.com/welcome");
  const output = el("div", t("generatorPreview"));
  const preview = el("code");
  preview.id = "generator_preview";
  output.append(preview);
  const status = el("p");
  status.id = "generator_status";
  status.setAttribute("role", "status");
  const add = button(
    t("generatorInsert"),
    () => {
      // A different window may have updated the draft while this dialog was open.
      const rule = refresh();
      if (!rule) return;
      close();
      insert(rule);
    },
    "primary"
  );
  add.id = "generator_insert";

  // Reuse the editor's validation, including headings from the stored versions.
  let draft;
  let problemLine;
  const edit = button(
    "",
    () => {
      if (!problemLine) return;
      if (draft.analysis !== getAnalysis() || draft.text !== getDraft()) return refresh();
      close();
      jumpTo(problemLine);
    },
    "secondary"
  );
  edit.id = "generator_edit";

  function refresh() {
    const source = parseAddress(from.field.value, true);
    const target = parseAddress(to.field.value, false);
    from.field.setAttribute("aria-invalid", String(!!source.error));
    to.field.setAttribute("aria-invalid", String(!!target.error));
    let error = source.error || target.error;
    let rule = "";
    problemLine = null;
    if (source.href && target.href) {
      preview.replaceChildren(
        el("span", "=" + source.href, "hl-exact"),
        el("span", "####", "hl-separator"),
        el("span", target.href, "hl-target")
      );
      rule = preview.textContent;
      const analysis = getAnalysis();
      const text = getDraft();
      if (text !== draft?.text || analysis !== draft?.analysis) {
        const nextLine = text.split("\n").length + (text && !text.endsWith("\n") ? 1 : 0);
        draft = { text, nextLine, analysis, ...(analysis ?? RedirectEngine.analyzeRules(text)) };
      }
      const result = checkDraft(draft, rule, source.href, target.href);
      error = result.error;
      // A case-only change can loop back to the preview rule itself.
      if (result.line && result.line < draft.nextLine) problemLine = result.line;
    } else preview.textContent = t("generatorEmpty");
    edit.hidden = !problemLine;
    if (problemLine) edit.textContent = t("editLine", problemLine);
    add.disabled = !rule || !!error;
    const message = error || (rule ? t("generatorReady") : "");
    if (status.textContent !== message) status.textContent = message;
    status.className = error ? "error" : "hint";
    return add.disabled ? null : rule;
  }

  form.append(from.group, to.group, output, status);
  form.oninput = refresh;
  form.onkeydown = event => {
    if (event.key !== "Enter" || event.isComposing || event.shiftKey) return;
    event.preventDefault();
    if (event.target === from.field) to.field.focus();
    else if (!edit.hidden) edit.focus();
    else add.focus();
  };
  dialog(t("generatorTitle"), [el("p", t("generatorHint"), "hint"), form, edit], [button(t("cancel"), close), add]);
  $("dialog").addEventListener(
    "close",
    () => {
      form.remove();
      edit.remove();
      add.remove();
    },
    { once: true }
  );
  refresh();
  from.field.focus();
}
