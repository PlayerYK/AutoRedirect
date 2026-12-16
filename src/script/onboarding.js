import { $, t, mod, el, button, dialog, docLink } from "./ui.js";
import { examples } from "./examples.js";
import { jumpTo } from "./editor.js";

function matchesResults(example, items) {
  const [positive, negative] = items;
  return (
    items.length === 2 &&
    positive.url === example.yes &&
    positive.status === "redirected" &&
    positive.steps.at(-1)?.url === example.target &&
    negative.url === example.no &&
    negative.status === "unmatched" &&
    negative.steps.at(-1)?.url === example.no
  );
}

// A lesson belongs to the current sample inputs and draft, never to all batch tests.
let lesson;
export function endLesson() {
  lesson = null;
  $("lesson").hidden = true;
}

export function beginLesson(example, line) {
  lesson = example;
  $("lesson").hidden = false;
  $("lesson_title").textContent = t(example.name);
  $("lesson_hint").textContent = t("explain_" + example.name);
  $("lesson_edit").hidden = true;
  $("lesson_edit").onclick = () => {
    endLesson();
    jumpTo(line);
  };
}
$("lesson_dismiss").onclick = () => {
  endLesson();
  $("batch_test_redirect").focus();
};
$("lesson_edit").after(docLink("ruleSyntax", "configuration.html#syntax"));

export function checkLesson(items, skipped) {
  if (!lesson) return;
  // Another rule can win when the engine merges identical destinations.
  const expected = matchesResults(lesson, items);
  const pass = expected && !skipped.length && items[0].steps[0]?.rule === lesson.rule;
  $("lesson_title").textContent = t(pass ? "lessonPass" : expected ? "lessonReview" : "lessonDifferent");
  $("lesson_hint").textContent = t(pass ? "lessonNext" : "lessonCompare");
  $("lesson_edit").hidden = !pass;
}

// Replay uses the real engine with its own rule list. No editor, test or settings state is changed.
function replay() {
  const example = examples[0];
  const output = el("div", null, "replay-output");
  output.role = "status";
  const run = button(
    t("runBatch"),
    () => {
      const rules = RedirectEngine.parseRedirectRules(example.rule);
      const items = [example.yes, example.no].map(url => ({ url, ...RedirectEngine.simulate(url, rules) }));
      const pass = matchesResults(example, items);
      output.classList.toggle("problem", !pass);
      output.replaceChildren(el("strong", t(pass ? "lessonPass" : "lessonDifferent")));
      for (const item of items) {
        const row = el("div");
        row.append(el("span", t("batch_" + item.status)), el("code", item.steps.at(-1)?.url ?? item.url));
        output.append(row);
      }
      if (pass) output.append(el("p", t("replayNext")));
      output.hidden = false;
      output.scrollIntoView({ block: "nearest" });
    },
    "primary"
  );
  run.id = "replay_run";
  output.hidden = true;
  dialog(
    t("replay"),
    [
      el("p", t("replayHint")),
      el("code", example.rule, "example-rule"),
      el("p", t("explain_migration")),
      el("pre", example.yes + "\n" + example.no, "replay-inputs"),
      run,
      output
    ],
    [button(t("backHelp"), showHelp), docLink("quickStart", "guide.html#first-rule")]
  );
}

export function showHelp() {
  const links = el("div", null, "actions help-links");
  const demo = button(t("replay"), replay, "secondary");
  demo.id = "replay";
  links.append(
    demo,
    docLink("quickStart", "guide.html#first-rule"),
    docLink("ruleSyntax", "configuration.html#syntax")
  );
  const files = el("p", t("loading"));
  const trouble = el("div", null, "actions help-links");
  trouble.append(
    docLink("notWorking", "troubleshooting.html#not-working"),
    docLink("filesHelp", "troubleshooting.html#files"),
    docLink("saveHelp", "guide.html#save")
  );
  dialog(t("help"), [
    links,
    el("p", t("syntax")),
    el("code", examples[0].rule, "example-rule"),
    el("p", t("keys", mod + "S", mod + "/")),
    el("p", t("migrationNote")),
    files,
    trouble
  ]);
  chrome.extension.isAllowedFileSchemeAccess(allowed => {
    files.textContent = t(allowed ? "filesAllowed" : "filesDenied");
  });
}
