const id = new URLSearchParams(location.search).get("id");
const element = name => document.getElementById(name);
const message = (name, arg) => chrome.i18n.getMessage(name, arg);
let expiryTimer;
let opening = false;
let generation = 0;

function node(tag, text, group) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (group) el.className = group;
  return el;
}

function title(key) {
  const value = message(key);
  element("heading").textContent = value;
  document.title = value + " · AutoRedirect";
}

function clear() {
  clearTimeout(expiryTimer);
  element("origin").hidden = true;
  element("once").hidden = true;
  element("retry").hidden = true;
  element("list").hidden = true;
  element("list").replaceChildren();
  element("source").textContent = "";
  element("status").textContent = "";
  element("description").textContent = "";
}

function unavailable(expired) {
  clear();
  title(expired ? "choiceExpired" : "choiceUnavailable");
  if (expired) element("description").textContent = message("choiceExpiredHint");
  else element("retry").hidden = false;
}

function setOpening(value) {
  opening = value;
  document.querySelectorAll("#once, button.target").forEach(button => {
    button.disabled = value;
  });
  element("status").textContent = value ? message("choiceOpening") : "";
}

async function openDestination(type, index) {
  if (opening) return;
  setOpening(true);
  try {
    const result = await chrome.runtime.sendMessage({ type, id, index });
    if (result?.ok) return;
    setOpening(false);
    if (result?.error === "expired") unavailable(true);
    else element("status").textContent = message("choiceFailed");
  } catch {
    setOpening(false);
    unavailable(false);
  }
}

function metadata(entry, revision) {
  const row = node("div", "", "metadata");
  if (entry.lineNumber) {
    const link = node("a", message("choiceLine", String(entry.lineNumber)));
    link.href = "options.html#rule=" + entry.lineNumber + "&revision=" + revision;
    link.target = "_blank";
    link.rel = "noopener";
    row.append(link);
  }
  const details = node("details");
  const types = { exact: "choseMatchTypeExact", prefix: "choseMatchTypePrefix", suffix: "choseMatchTypeSuffix" };
  const type = message(types[entry.matchType] || "choseMatchTypeContains");
  details.append(node("summary", message("choiceDetails") + " · " + type));
  details.append(node("code", entry.url || entry.raw), node("code", entry.rule));
  row.append(details);
  return row;
}

function pathFor(entry) {
  if (!entry.url) return entry.raw;
  const url = new URL(entry.url);
  return url.pathname + url.search + url.hash;
}

function display(record) {
  const choosing = record.reason === "multiple";
  title(choosing ? "choiceTitle" : "choiceStopped");
  const hint = choosing ? "choiceDescription" : record.reason === "cycle" ? "choiceRepeated" : "choiceLimit";
  element("description").textContent = message(hint);
  element("origin").hidden = false;
  element("source").textContent = record.source;
  element("once").hidden = !record.canBypass;
  const list = element("list");
  const entries = choosing ? record.matches : [...record.steps, ...record.matches];
  const paths = entries.map(pathFor);
  const common = paths.reduce((prefix, path) => {
    let i = 0;
    while (i < prefix.length && prefix[i] === path[i]) i++;
    return prefix.slice(0, i);
  });
  entries.forEach((entry, i) => {
    const item = node("li");
    const clickable = choosing && !!entry.url;
    const target = node(clickable ? "button" : "div", "", "target");
    if (clickable) {
      target.addEventListener("click", () => openDestination("chooseTarget", i));
      const arrow = node("span", "→", "arrow");
      arrow.setAttribute("aria-hidden", "true");
      target.append(arrow);
    }
    if (!choosing && i === entries.length - 1) target.append(node("span", message("choiceBlockedStep"), "blocked"));
    if (entry.url) {
      const url = new URL(entry.url);
      const host = node("strong", url.host || url.protocol);
      if (url.host) host.prepend(node("span", url.protocol + "//", "scheme"));
      target.append(host);
    } else target.append(node("strong", message("choiceUnsupported"), "blocked"));
    const path = node("code", common);
    path.dir = "ltr";
    const rest = paths[i].slice(common.length);
    if (rest) path.append(node(choosing && common.length > 1 ? "mark" : "span", rest));
    target.append(path);
    item.append(target, metadata(entry, record.revision));
    list.append(item);
  });
  list.hidden = false;
  expiryTimer = setTimeout(load, Math.max(0, record.expiresAt - Date.now()));
}

async function load() {
  const request = ++generation;
  clear();
  setOpening(false);
  if (!id) return unavailable(true);
  element("status").textContent = message("choseLoading");
  try {
    const result = await chrome.runtime.sendMessage({ type: "getChoseData", id });
    if (request !== generation) return;
    clear();
    if (result?.ok) display(result.record);
    else unavailable(result?.error === "expired");
  } catch {
    if (request === generation) unavailable(false);
  }
}

element("manage").addEventListener("click", () => chrome.runtime.openOptionsPage());
element("once").addEventListener("click", () => openDestination("visitOnce"));
element("retry").addEventListener("click", load);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.jump_list_auto || changes.jump_list || changes.rulesRevision)) {
    ++generation;
    unavailable(true);
  }
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  const expanded = event.target.closest("details[open]");
  if (expanded) {
    expanded.open = false;
    expanded.querySelector("summary").focus();
  }
});
window.addEventListener("pageshow", event => {
  if (event.persisted) load();
});
load();
