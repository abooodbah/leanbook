// The interface strings, one table per language, and the rules that pick the
// language. Pure functions, usable in the page (window.LeanBookText) and in
// Node for unit tests (tests/reader).
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.LeanBookText = api;
  }
}(this, function () {
  "use strict";

  // English is the fallback for any key another table lacks. reader.html
  // starts in English and marks each string with data-i18n (text) or
  // data-i18n-<attribute>. {name} placeholders are filled by text(). Key
  // names such as Ctrl+Shift+T stay as they are printed on the keys.
  var tables = {
    en: {
      "app.currentBook": "Current book",
      "app.tagline": "EPUB book reader",
      "toolbar.label": "Reader controls",
      "theme.system": "System",
      "theme.light": "Light",
      "theme.dark": "Dark",
      "theme.dim": "Dim",
      "theme.dusk": "Dusk",
      "theme.systemShown": "System ({theme})",
      "theme.buttonLabel": "Theme: {name}. Activate to change theme.",
      "theme.buttonTitle": "Theme: {name} (Ctrl+Shift+T)",
      "settings.buttonLabel": "Settings and keyboard shortcuts",
      "settings.buttonTitle": "Settings and shortcuts (Ctrl+/)",
      "settings.title": "Settings",
      "settings.close": "Close settings",
      "settings.closeTitle": "Close (Esc)",
      "settings.theme": "Theme",
      "settings.shortcuts": "Keyboard shortcuts",
      "settings.version": "LeanBook {version}",
      "open.button": "Open",
      "open.title": "Open a book",
      "empty.title": "Read EPUB books without a library or an account.",
      "empty.message": "Open an .epub file to read it here. LeanBook does not run scripts in a book or fetch anything the book points to.",
      "empty.openButton": "Open a book",
      "shortcut.theme": "Change the theme",
      "shortcut.settings": "Settings and shortcuts",
      "shortcut.closePanel": "Close the settings panel",
      "shortcut.group.general": "General"
    }
  };

  var LANGUAGES = ["en", "zh-CN", "ja"];

  // The interface language for a system tag such as ja-JP, zh-Hans-CN or
  // zh_CN.UTF-8, by the rule in src/core/ReaderSettings.h.
  function systemLanguage(tag) {
    var lower = String(tag || "").split(/[.@]/)[0].replace(/_/g, "-").toLowerCase();
    var primary = function (code) {
      return lower === code || lower.indexOf(code + "-") === 0;
    };
    if (primary("ja")) {
      return "ja";
    }
    if (!primary("zh")) {
      return "en";
    }
    var rest = "-" + lower.slice(2) + "-";
    if (rest.indexOf("-hant-") >= 0) {
      return "en";
    }
    if (rest.indexOf("-hans-") >= 0) {
      return "zh-CN";
    }
    if (/-(tw|hk|mo)-/.test(rest)) {
      return "en";
    }
    return "zh-CN";
  }

  function resolveLanguage(setting, systemTag) {
    return LANGUAGES.indexOf(setting) >= 0 ? setting : systemLanguage(systemTag);
  }

  function text(language, key, values) {
    var table = tables[language] || tables.en;
    var template = Object.prototype.hasOwnProperty.call(table, key) ? table[key] : tables.en[key];
    if (template === undefined) {
      return key;
    }
    return template.replace(/\{([a-zA-Z]+)\}/g, function (whole, name) {
      return values && Object.prototype.hasOwnProperty.call(values, name)
        ? String(values[name])
        : whole;
    });
  }

  return {
    tables: tables,
    languages: LANGUAGES,
    systemLanguage: systemLanguage,
    resolveLanguage: resolveLanguage,
    text: text
  };
}));
