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
      "open.title": "Open a book (Ctrl+O)",
      "empty.title": "Read EPUB books without a library or an account.",
      "empty.message": "Open an .epub file to read it here. LeanBook does not run scripts in a book or fetch anything the book points to.",
      "empty.openButton": "Open a book",
      "contents.label": "Contents",
      "contents.title": "Contents",
      "contents.hide": "Hide contents",
      "contents.show": "Show contents",
      "contents.untitled": "Section {number}",
      "book.label": "Book",
      "chapter.frameTitle": "Chapter",
      "chapter.navLabel": "Chapters",
      "chapter.previous": "Previous chapter",
      "chapter.next": "Next chapter",
      "chapter.position": "Section {current} of {total}",
      "chapter.numbered": "Section {number}",
      "chapter.broken": "LeanBook could not read all of {name} and shows the part it could read. File:",
      "chapter.missing": "LeanBook cannot show {name}. The book does not contain it in a form LeanBook can show. File:",
      "notice.fixedLayout": "This book has fixed pages. LeanBook shows them as flowing text, so they may look different from the printed layout.",
      "notice.contentsTruncated": "This book's contents list is very long. LeanBook shows the first 20,000 entries.",
      "error.title": "This book cannot be opened.",
      "error.drm": "It is protected by DRM. LeanBook does not open protected books.",
      "error.not-a-book": "This file is not an EPUB book.",
      "error.compression-ratio": "Its files are compressed far more than a book's would be, as in a ZIP bomb, so LeanBook does not unpack them.",
      "error.book-too-large": "It would expand past the 4 GiB LeanBook allows for one book.",
      "error.too-large": "The file is larger than the 2 GiB LeanBook allows.",
      "error.too-many-entries": "It contains more files than the 20,000 LeanBook allows.",
      "error.read-failed": "LeanBook could not read the file.",
      "error.empty-spine": "It has no chapters to show.",
      "error.damaged": "The file is damaged or is not a valid EPUB book.",
      "error.openAnother": "Open another book",
      "shortcut.open": "Open a book",
      "shortcut.nextChapter": "Next chapter",
      "shortcut.previousChapter": "Previous chapter",
      "shortcut.back": "Back after following a link",
      "shortcut.group.reading": "Reading",
      "shortcut.theme": "Change the theme",
      "shortcut.settings": "Settings and shortcuts",
      "shortcut.closePanel": "Close the settings panel",
      "shortcut.group.general": "General",
      "shortcut.group.tabs": "Tabs",
      "shortcut.group.text": "Text",
      "shortcut.nextTab": "Next tab",
      "shortcut.previousTab": "Previous tab",
      "shortcut.closeTab": "Close the tab",
      "shortcut.tabByPosition": "Go to a tab by position",
      "shortcut.lastTab": "Go to the last tab",
      "shortcut.largerText": "Larger text",
      "shortcut.smallerText": "Smaller text",
      "shortcut.resetText": "Text size back to 100%",
      "tabs.label": "Open books",
      "tabs.closeTitle": "Close (Ctrl+W)",
      "text.label": "Text",
      "text.size": "Text size",
      "text.smaller": "Smaller text",
      "text.smallerTitle": "Smaller text (Ctrl+-)",
      "text.larger": "Larger text",
      "text.largerTitle": "Larger text (Ctrl++)",
      "text.reset": "Reset",
      "text.resetTitle": "100% (Ctrl+0)",
      "text.sizeNow": "Text size {percent}%",
      "text.lineSpacing": "Line spacing",
      "text.bookSpacing": "The book's own",
      "text.pageWidth": "Page width",
      "text.narrow": "Narrow",
      "text.medium": "Medium",
      "text.wide": "Wide",
      "text.full": "Full",
      "text.font": "Font",
      "text.bookFont": "The book's",
      "text.serif": "Serif",
      "text.sans": "Sans-serif",
      "places.label": "Reading positions",
      "places.note": "LeanBook remembers where you stopped in each book, on this computer only. It keeps no text from the books.",
      "places.clear": "Forget all reading positions",
      "places.cleared": "LeanBook forgot all reading positions.",
      "error.notOpened": "{name} could not be opened.",
      "view.label": "View",
      "view.layout": "Layout",
      "view.scroll": "Scrolling",
      "view.paged": "Pages",
      "view.columns": "Columns",
      "view.oneColumn": "One",
      "view.twoColumns": "Two",
      "view.columnsNote": "Two columns show in the paged view when the window is wide enough. Vertical text has one.",
      "page.previous": "Previous page",
      "page.next": "Next page",
      "page.position": "Page {page} of {pages}",
      "find.label": "Find in book",
      "find.title": "Find in book (Ctrl+F)",
      "find.searching": "Finding…",
      "find.none": "Nothing found.",
      "find.oneResult": "1 result",
      "find.results": "{count} results",
      "find.oneChapter": "in 1 chapter",
      "find.chapters": "in {count} chapters",
      "find.summary": "{results} {chapters}",
      "find.truncated": "Only the first {count} results are listed.",
      "find.notShown": "That result is no longer in the chapter.",
      "shortcut.group.pages": "Pages and scrolling",
      "shortcut.nextPage": "Next page, or down a screen",
      "shortcut.previousPage": "Previous page, or up a screen",
      "shortcut.lineDown": "Next page, or down a line",
      "shortcut.lineUp": "Previous page, or up a line",
      "shortcut.pageRight": "The page to the right",
      "shortcut.pageLeft": "The page to the left",
      "shortcut.chapterStart": "Start of the chapter",
      "shortcut.chapterEnd": "End of the chapter",
      "shortcut.group.find": "Find",
      "shortcut.find": "Find in book",
      "shortcut.nextResult": "Next result",
      "shortcut.previousResult": "Previous result"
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
