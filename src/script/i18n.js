function localizePage() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const [attr, prop] of Object.entries({
    "data-i18n": "textContent",
    "data-i18n-placeholder": "placeholder",
    "data-i18n-title": "title",
    "data-aria": "ariaLabel"
  })) {
    for (const element of document.querySelectorAll("[" + attr + "]")) {
      const value = chrome.i18n.getMessage(element.getAttribute(attr));
      if (prop === "ariaLabel") element.setAttribute("aria-label", value);
      else element[prop] = value;
    }
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", localizePage);
else localizePage();
