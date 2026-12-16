export const $ = id => document.getElementById(id);
export const t = (key, ...args) => chrome.i18n.getMessage("ui_" + key, args.map(String));
export const mod = navigator.platform.includes("Mac") ? "⌘" : "Ctrl+";

export function el(tag, content, cls) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (content != null) node.textContent = content;
  return node;
}

export function button(label, handler, cls) {
  const node = el("button", label, cls);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}

// Only fixed help paths belong in these links. Keep the user's draft and test URLs local.
export function docLink(label, path) {
  const locale = chrome.i18n.getUILanguage().startsWith("zh") ? "zh/" : "";
  const link = el("a", t(label), "docs-link");
  link.href = "https://playeryk.github.io/AutoRedirect/" + locale + path;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

export function dialog(title, nodes, actions = []) {
  const box = $("dialog");
  $("dialog_title").textContent = title;
  $("dialog_body").replaceChildren(...nodes);
  $("dialog_actions").replaceChildren(...actions);
  $("dialog_actions").hidden = !actions.length;
  if (!box.open) box.showModal();
  else $("close").focus();
}
export const close = () => $("dialog").close();
$("close").onclick = close;

export function confirmAction(title, message, label, action) {
  dialog(
    title,
    [el("p", message)],
    [
      button(t("cancel"), close),
      button(
        label,
        () => {
          close();
          action();
        },
        "primary"
      )
    ]
  );
}

let timer;
const verificationHelp = docLink("checkHelp", "troubleshooting.html#confirmation");
$("notice").append(verificationHelp);
export function notice(message = "", action, handler, problem = false) {
  clearTimeout(timer);
  $("notice").hidden = !message;
  $("notice").classList.toggle("problem", problem);
  $("notice_text").textContent = message;
  $("notice_action").hidden = !action;
  $("notice_action").textContent = action || "";
  $("notice_action").onclick = handler || null;
  verificationHelp.hidden = true;
  if (message && !action && !problem) timer = setTimeout(() => notice(), 4200);
}

export function verificationNotice(message, handler) {
  notice(message, t("verify"), handler, true);
  verificationHelp.hidden = false;
}

export function changeView(view) {
  document.body.dataset.view = view;
  for (const tab of document.querySelectorAll("#views button")) {
    tab.setAttribute("aria-pressed", String(tab.dataset.view === view));
  }
}
const narrow = matchMedia("(max-width: 1023px)");
// Keep one set of controls in the visible pane and in the keyboard reading order.
function placeRuleTools() {
  const tools = $("rule_tools");
  const active = tools.contains(document.activeElement) ? document.activeElement : null;
  if (narrow.matches) {
    if (active) changeView("rules");
    $("rules_title").after(tools);
  } else {
    $("help").before(tools);
  }
  active?.focus({ preventScroll: true });
}
changeView("rules");
placeRuleTools();
narrow.addEventListener("change", placeRuleTools);
for (const tab of document.querySelectorAll("#views button")) {
  tab.onclick = () => changeView(tab.dataset.view);
}
for (const group of document.querySelectorAll("#views, .modes")) {
  group.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key) || !event.target.hasAttribute("aria-pressed")) return;
    const controls = [...group.querySelectorAll("button[aria-pressed]")];
    const index = controls.indexOf(event.target) + (event.key === "ArrowLeft" ? -1 : 1);
    const next = controls[(index + controls.length) % controls.length];
    event.preventDefault();
    next.focus();
    next.click();
  });
}
document.addEventListener("focusin", e => {
  const section = e.target.closest("main > section");
  if (!narrow.matches && section) changeView(section.id);
  else if (e.target.closest("#rule_tools")) changeView("rules");
});

const paths = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  comment: "M4 4h16v13H9l-5 4zM8 8h8M8 12h5",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2",
  undo: "M9 5 3 11l6 6M3 11h11c4 0 6 3 7 8",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 17h.01",
  plus: "M12 4v16M4 12h16",
  close: "M5 5l14 14M19 5 5 19"
};
for (const node of document.querySelectorAll("[data-icon]")) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  for (const [key, value] of Object.entries({
    d: paths[node.dataset.icon],
    stroke: "currentColor",
    fill: "none",
    "stroke-width": "1.8",
    "stroke-linecap": "round",
    "stroke-linejoin": "round"
  }))
    path.setAttribute(key, value);
  svg.append(path);
  node.prepend(svg);
}
