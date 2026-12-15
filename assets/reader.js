(function () {
  "use strict";

  // The host bridge: WebView2 on Windows, WebKitGTK's message handler on
  // Linux. Messages are JSON strings both ways (docs/SPEC.md section 3).
  var webView2Bridge = window.chrome && window.chrome.webview;
  var webKitBridge = window.webkit &&
    window.webkit.messageHandlers &&
    window.webkit.messageHandlers.leanbook;
  var Text = window.LeanBookText;
  var systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  var root = document.documentElement;
  var elements = {
    chapterFrame: document.getElementById("chapterFrame"),
    chapterNav: document.getElementById("chapterNav"),
    chapterNote: document.getElementById("chapterNote"),
    chapterPosition: document.getElementById("chapterPosition"),
    chapterSheet: document.getElementById("chapterSheet"),
    clearPlaces: document.getElementById("clearPlaces"),
    contents: document.getElementById("contents"),
    contentsList: document.getElementById("contentsList"),
    contentsToggle: document.getElementById("contentsToggle"),
    docScroller: document.getElementById("docScroller"),
    fileMeta: document.getElementById("fileMeta"),
    fileName: document.getElementById("fileName"),
    liveStatus: document.getElementById("liveStatus"),
    nextChapter: document.getElementById("nextChapter"),
    openButton: document.getElementById("openButton"),
    previousChapter: document.getElementById("previousChapter"),
    readerPane: document.getElementById("readerPane"),
    settingsButton: document.getElementById("settingsButton"),
    settingsClose: document.getElementById("settingsClose"),
    settingsPanel: document.getElementById("settingsPanel"),
    settingsVersion: document.getElementById("settingsVersion"),
    shortcutList: document.getElementById("shortcutList"),
    stateEyebrow: document.getElementById("stateEyebrow"),
    stateMessage: document.getElementById("stateMessage"),
    stateOpenButton: document.getElementById("stateOpenButton"),
    statePane: document.getElementById("statePane"),
    stateTitle: document.getElementById("stateTitle"),
    status: document.getElementById("statusToast"),
    tabStrip: document.getElementById("tabStrip"),
    textLarger: document.getElementById("textLarger"),
    textReset: document.getElementById("textReset"),
    textSizeValue: document.getElementById("textSizeValue"),
    textSmaller: document.getElementById("textSmaller"),
    lineSpacing: document.getElementById("lineSpacing"),
    themeButton: document.getElementById("themeButton"),
    themeLabel: document.getElementById("themeLabel"),
    themeSwatch: document.getElementById("themeSwatch")
  };

  var THEMES = ["system", "light", "dark", "dim", "dusk"];
  var RTL_LANGUAGES = ["ar", "he", "fa", "ur", "yi", "ps", "sd", "ug", "dv", "ku"];
  var language = "en";
  var currentTheme = "system";
  var settingsReturnFocus = null;
  var toastTimer = 0;
  var firstRenderSent = false;

  // The open books, one per tab, and the one shown. Each keeps the host's
  // report, the URL its parts are served under, and where the reader is in
  // it. Only the shown book's current chapter is loaded.
  var books = [];
  var book = null;

  // How books are set (docs/SPEC.md section 8): the host saves these and
  // sends them at the start. Each value is one of a fixed list.
  var READING_CHOICES = {
    textSize: ["80", "90", "100", "110", "120", "135", "150", "175", "200"],
    lineSpacing: ["book", "1.4", "1.6", "1.8", "2.0"],
    pageWidth: ["narrow", "medium", "wide", "full"],
    font: ["book", "serif", "sans"],
    view: ["scroll", "paged"],
    columns: ["1", "2"]
  };
  var reading = { textSize: "100", lineSpacing: "book", pageWidth: "medium", font: "book", view: "scroll", columns: "1" };
  var placeTimer = 0;

  // Messages to the host

  function post(message) {
    var json = JSON.stringify(message);
    if (webView2Bridge) {
      webView2Bridge.postMessage(json);
    } else if (webKitBridge) {
      webKitBridge.postMessage(json);
    }
  }

  function reportRendered(state) {
    if (!firstRenderSent) {
      firstRenderSent = true;
      post({ type: "rendered", state: state });
      if (testActions !== null) {
        window.setTimeout(runTestActions, 200);
      }
    }
  }

  // Test runs only (docs/SPEC.md section 9): the steps the host passes from
  // LEANBOOK_TEST_ACTIONS, carried out once the first page shows. The host
  // checks the page after the reader says it is done.
  var testActions = null;

  function pause(milliseconds) {
    return new Promise(function (resolve) {
      window.setTimeout(resolve, milliseconds);
    });
  }

  function paragraphSize() {
    var doc = frameDocument();
    var paragraph = doc && doc.querySelector("p");
    return paragraph ? Math.round(parseFloat(doc.defaultView.getComputedStyle(paragraph).fontSize) * 10) / 10 : 0;
  }

  function runTestActions() {
    var steps = String(testActions || "").split(";").map(function (step) {
      return step.trim();
    }).filter(Boolean);
    testActions = null;
    var next = function (index) {
      if (index >= steps.length) {
        savePlace();
        post({ type: "actionsDone" });
        return;
      }
      Promise.resolve(runTestAction(steps[index])).then(function () {
        next(index + 1);
      });
    };
    next(0);
  }

  function runTestAction(step) {
    var colon = step.indexOf(":");
    var name = colon < 0 ? step : step.slice(0, colon);
    var value = colon < 0 ? "" : step.slice(colon + 1);
    var scroller = elements.docScroller;
    switch (name) {
      case "chapter":
        showChapter(Number(value), "", null, "contents");
        return waitForChapter();
      case "next":
        nextChapter();
        return waitForChapter();
      case "scroll":
        // As the reader would: the hold on the start or a place ends.
        releaseStart();
        if (book && book.vertical) {
          // The view of a vertical chapter scrolls from the right (below).
          scroller.scrollLeft = -(scroller.scrollWidth - scroller.clientWidth) * Number(value);
        } else {
          scroller.scrollTop = (scroller.scrollHeight - scroller.clientHeight) * Number(value);
        }
        return pause(600);
      case "tab":
        tabByPosition(Number(value));
        return waitForChapter();
      case "closeTab":
        if (book) {
          var others = books.length > 1;
          closeTab(book);
          return others ? waitForChapter() : pause(100);
        }
        return pause(0);
      case "textSize":
      case "lineSpacing":
      case "pageWidth":
      case "font":
        setReading(name, value);
        return pause(400);
      case "clearPlaces":
        post({ type: "clearPlaces" });
        return pause(300);
      case "wait":
        return pause(Math.min(Number(value) || 0, 5000));
      case "mark":
        // Notes the place and the first paragraph's size now, so the check
        // can compare them after later steps.
        savePlace();
        root.dataset.markedPlace = book ? book.place : "";
        root.dataset.markedParagraphPx = String(paragraphSize());
        return pause(0);
      default:
        return pause(0);
    }
  }

  // Interface text

  function t(key, values) {
    return Text.text(language, key, values);
  }

  function translatePage() {
    root.lang = language;
    document.querySelectorAll("[data-i18n]").forEach(function (element) {
      element.textContent = t(element.dataset.i18n);
    });
    ["aria-label", "title", "placeholder"].forEach(function (attribute) {
      var data = "i18n" + attribute.replace(/(^|-)([a-z])/g, function (whole, dash, letter) {
        return letter.toUpperCase();
      });
      document.querySelectorAll("[data-i18n-" + attribute + "]").forEach(function (element) {
        element.setAttribute(attribute, t(element.dataset[data]));
      });
    });
  }

  function announce(message) {
    elements.liveStatus.textContent = "";
    window.setTimeout(function () {
      elements.liveStatus.textContent = message;
    }, 30);
  }

  function showStatus(message, tone) {
    window.clearTimeout(toastTimer);
    elements.status.textContent = message;
    elements.status.dataset.tone = tone === "warning" || tone === "error" ? tone : "info";
    elements.status.hidden = !message;
    toastTimer = window.setTimeout(function () {
      elements.status.hidden = true;
    }, tone === "warning" || tone === "error" ? 8000 : 5000);
  }

  // Theme

  function themeDisplayName(theme) {
    return theme === "system"
      ? t("theme.systemShown", { theme: t(systemTheme.matches ? "theme.dark" : "theme.light") })
      : t("theme." + theme);
  }

  function isDarkTheme() {
    return currentTheme === "dark" || currentTheme === "dim" || currentTheme === "dusk" ||
      (currentTheme === "system" && systemTheme.matches);
  }

  function applyTheme(theme) {
    currentTheme = THEMES.indexOf(theme) > 0 ? theme : "system";
    if (currentTheme === "system") {
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", currentTheme);
    }
    elements.themeLabel.textContent = t("theme." + currentTheme);
    elements.themeSwatch.dataset.swatch = currentTheme;
    var name = themeDisplayName(currentTheme);
    elements.themeButton.setAttribute("aria-label", t("theme.buttonLabel", { name: name }));
    elements.themeButton.title = t("theme.buttonTitle", { name: name });
    updateSettingsPanel();
    styleChapter();
  }

  function chooseTheme(theme) {
    applyTheme(theme);
    post({ type: "setTheme", theme: currentTheme });
  }

  function cycleTheme() {
    chooseTheme(THEMES[(THEMES.indexOf(currentTheme) + 1) % THEMES.length]);
    announce(themeDisplayName(currentTheme));
  }

  systemTheme.addEventListener("change", function () {
    applyTheme(currentTheme);
  });

  // The chapter frame. Its document is the book's, rewritten by the core
  // from an allow list and served with a policy that runs nothing
  // (docs/SPEC.md section 4); the frame's sandbox allows no scripts either.
  // The reader reaches into it only to style, size and follow links.

  function frameDocument() {
    try {
      var doc = elements.chapterFrame.contentDocument;
      return doc && doc.documentElement && book && book.loadedUrl &&
        doc.URL === book.loadedUrl ? doc : null;
    } catch (error) {
      return null;
    }
  }

  // The reader's look for a chapter. It comes first in the chapter's head,
  // so the book's own styles win in the Light theme. In the dark themes the
  // text, links and backgrounds follow the theme so that text stays
  // readable; pictures are left as they are.
  function chapterCss() {
    var styles = window.getComputedStyle(root);
    var token = function (name) {
      return styles.getPropertyValue(name).trim();
    };
    var dark = isDarkTheme();
    var css =
      ":root{color-scheme:" + (dark ? "dark" : "light") + ";}" +
      "html{height:auto!important;min-height:0!important;overflow:hidden!important;" +
      "background:transparent!important;color:" + token("--text-primary") + ";" +
      "font-family:Georgia,\"Noto Serif\",\"Times New Roman\",serif;font-size:18px;line-height:1.6;" +
      "overflow-wrap:break-word;}" +
      "body{margin:0;min-height:0!important;}" +
      "img,svg,video{max-width:100%;}img{height:auto;}" +
      "a{color:" + token("--link") + ";}" +
      "::selection{background:" + token("--selection") + ";}" +
      readingCss();
    if (dark) {
      css +=
        "html,body{background:transparent!important;color:" + token("--text-primary") + "!important;}" +
        "body *:not(svg):not(svg *){color:inherit!important;background-color:transparent!important;" +
        "border-color:" + token("--border-strong") + "!important;text-shadow:none!important;}" +
        "a,a *{color:" + token("--link") + "!important;}";
    }
    return css;
  }

  // The text options over the book's own styles. The text size scales the
  // book's own base size, so a book's headings and notes keep their
  // proportions; line spacing and the reader's fonts replace the book's.
  var READER_FONTS = {
    serif: "\"Noto Serif\",Georgia,\"DejaVu Serif\",\"Times New Roman\",serif",
    sans: "\"IBM Plex Sans\",\"Noto Sans\",\"DejaVu Sans\",system-ui,sans-serif"
  };

  function readingCss() {
    var css = "";
    var size = Number(reading.textSize) || 100;
    if (size !== 100 && book && book.baseFontPx) {
      css += "body{font-size:" + (book.baseFontPx * size / 100).toFixed(2) + "px!important;}";
    }
    if (reading.lineSpacing !== "book") {
      css += "body,body *:not(svg):not(svg *){line-height:" + reading.lineSpacing + "!important;}";
    }
    if (READER_FONTS[reading.font]) {
      if (reading.font === "sans") {
        css += "@font-face{font-family:\"IBM Plex Sans\";font-weight:400;" +
          "src:url(/fonts/ibm-plex-sans-latin-400-normal.woff2) format(\"woff2\");}";
      }
      css += "body,body *:not(code):not(pre):not(kbd):not(samp):not(svg):not(svg *)" +
        "{font-family:" + READER_FONTS[reading.font] + "!important;}";
    }
    return css;
  }

  function styleChapter() {
    var doc = frameDocument();
    if (!doc) {
      return;
    }
    var style = doc.getElementById("leanbook-reader-style");
    if (!style) {
      style = doc.createElement("style");
      style.id = "leanbook-reader-style";
      var head = doc.head || doc.documentElement.insertBefore(doc.createElement("head"), doc.body);
      head.insertBefore(style, head.firstChild);
    }
    if (!book.baseFontPx && doc.body) {
      // The book's own base size, read once per chapter before any is set.
      style.textContent = chapterCss();
      book.baseFontPx = parseFloat(doc.defaultView.getComputedStyle(doc.body).fontSize) || 18;
    }
    style.textContent = chapterCss();
    sizeFrame();
  }

  function isVertical(doc) {
    var mode = function (element) {
      if (!element) {
        return "";
      }
      var style = doc.defaultView.getComputedStyle(element);
      return style.writingMode || style.webkitWritingMode || "";
    };
    return /^vertical/.test(mode(doc.documentElement)) || /^vertical/.test(mode(doc.body));
  }

  function sizeFrame() {
    var doc = frameDocument();
    if (!doc) {
      return;
    }
    var frame = elements.chapterFrame;
    if (book.vertical) {
      // Vertical text starts at the right, and so does the view: the reading
      // area is right to left for a vertical chapter (reader.css), so a
      // scroll offset of 0 is the chapter's start. When the chapter grows
      // wider as its fonts arrive, it grows to the left and the view keeps
      // its place. A view reset by layout lands on the start, not the end.
      // Measuring from the left edge instead once left a first launch on the
      // Windows runner at the chapter's far left.
      var scroller = elements.docScroller;
      // The width first, so a horizontal scrollbar takes its height before
      // the frame's height is fitted to what is left. The page must not
      // scroll up and down: on Windows a vertical scrollbar would take width
      // from the view after it was placed at the right edge.
      frame.style.width = Math.ceil(doc.documentElement.scrollWidth) + "px";
      var sheet = window.getComputedStyle(frame.parentElement);
      var padding = parseFloat(sheet.paddingTop) + parseFloat(sheet.paddingBottom);
      var height = Math.max(240, scroller.clientHeight - padding -
        elements.chapterNav.offsetHeight - 48);
      frame.style.height = height + "px";
      var overflow = scroller.scrollHeight - scroller.clientHeight;
      if (overflow > 0) {
        frame.style.height = Math.max(240, height - overflow) + "px";
      }
      // The height sets how many columns the text needs.
      frame.style.width = Math.ceil(doc.documentElement.scrollWidth) + "px";
      if (book.hold) {
        applyHold();
      }
    } else {
      frame.style.width = "";
      var rect = doc.documentElement.getBoundingClientRect();
      var body = doc.body ? doc.body.getBoundingClientRect() : rect;
      frame.style.height = Math.ceil(Math.max(rect.height, body.bottom, 32)) + "px";
      if (book.hold) {
        applyHold();
      }
    }
  }

  // Brings an element of the chapter into view, in the scroller.
  function scrollToElement(element) {
    var scroller = elements.docScroller;
    var frameBox = elements.chapterFrame.getBoundingClientRect();
    var scrollerBox = scroller.getBoundingClientRect();
    var box = element.getBoundingClientRect();
    if (book.vertical) {
      scroller.scrollLeft += frameBox.left + box.right - scrollerBox.right + 24;
    } else {
      scroller.scrollTop += frameBox.top + box.top - scrollerBox.top - 24;
    }
  }

  function scrollToStart() {
    var scroller = elements.docScroller;
    scroller.scrollTop = 0;
    // Vertical writing starts at the right, where the view's offset is 0.
    scroller.scrollLeft = 0;
  }

  function findFragment(doc, fragment) {
    if (!doc || !fragment) {
      return null;
    }
    var element = doc.getElementById(fragment);
    if (!element) {
      var named = doc.getElementsByName(fragment);
      element = named.length ? named[0] : null;
    }
    return element;
  }

  // The place in a book (docs/SPEC.md section 7): the chapter, the path of
  // child elements from its body to the element that holds the first text in
  // view, and how many characters into that element it starts. It does not
  // depend on the text size, the page width or the window.

  function parsePlace(place) {
    var match = /^v1;(\d{1,7});((?:\d{1,7}(?:\/\d{1,7}){0,63})?);(\d{1,7})$/.exec(String(place || ""));
    if (!match) {
      return null;
    }
    return {
      spine: Number(match[1]),
      path: match[2] ? match[2].split("/").map(Number) : [],
      offset: Number(match[3])
    };
  }

  // Text nodes of an element in order, leaving out style sheets and empty
  // text when only text that shows is wanted.
  function textWalker(doc, container, shownOnly) {
    return doc.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var parent = node.parentElement;
        if (!parent || /^(style|script|title)$/i.test(parent.localName)) {
          return NodeFilter.FILTER_REJECT;
        }
        return !shownOnly || /\S/.test(node.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
  }

  function charBox(node, index) {
    var range = node.ownerDocument.createRange();
    range.setStart(node, index);
    range.setEnd(node, Math.min(index + 1, node.data.length));
    var rects = range.getClientRects();
    return rects.length ? rects[0] : range.getBoundingClientRect();
  }

  // The part of the chapter in view, in the chapter's own coordinates.
  function visibleRegion() {
    var frameBox = elements.chapterFrame.getBoundingClientRect();
    var scrollerBox = elements.docScroller.getBoundingClientRect();
    return {
      top: scrollerBox.top - frameBox.top,
      right: scrollerBox.left + elements.docScroller.clientWidth - frameBox.left
    };
  }

  // The first character in view: below the top of the view, or for vertical
  // text left of its right edge.
  function firstVisibleText(doc) {
    var region = visibleRegion();
    var vertical = book.vertical;
    var inView = function (box) {
      return vertical ? box.left < region.right - 1 : box.bottom > region.top + 1;
    };
    var walker = textWalker(doc, doc.body, true);
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      var range = doc.createRange();
      range.selectNodeContents(node);
      var box = range.getBoundingClientRect();
      if ((box.width === 0 && box.height === 0) || !inView(box)) {
        continue;
      }
      var low = 0;
      var high = node.data.length - 1;
      while (low < high) {
        var middle = (low + high) >> 1;
        if (inView(charBox(node, middle))) {
          high = middle;
        } else {
          low = middle + 1;
        }
      }
      return { node: node, offset: low };
    }
    return null;
  }

  function elementPath(body, element) {
    var path = [];
    var node = element;
    for (; node && node !== body; node = node.parentElement) {
      var index = 0;
      for (var sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        index += 1;
      }
      path.unshift(index);
    }
    return node === body && path.length <= 64 ? path.join("/") : null;
  }

  function textOffset(doc, element, target, offset) {
    var walker = textWalker(doc, element, false);
    var count = 0;
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node === target) {
        return count + offset;
      }
      count += node.data.length;
    }
    return count;
  }

  function currentPlace() {
    var doc = frameDocument();
    if (!book || !doc || !doc.body) {
      return "";
    }
    var start = "v1;" + book.spineIndex + ";;0";
    if (isAtStart()) {
      return start;
    }
    var found = firstVisibleText(doc);
    var path = found ? elementPath(doc.body, found.node.parentElement) : null;
    if (path === null) {
      return start;
    }
    var offset = textOffset(doc, found.node.parentElement, found.node, found.offset);
    return offset > 1000000 ? start : "v1;" + book.spineIndex + ";" + path + ";" + offset;
  }

  // Scrolls the chapter so the place's character is first in view.
  function scrollToPlace(place) {
    var doc = frameDocument();
    var parsed = parsePlace(place);
    if (!doc || !doc.body || !parsed || parsed.spine !== book.spineIndex) {
      return;
    }
    var element = doc.body;
    for (var index = 0; index < parsed.path.length && element; index += 1) {
      element = element.children[parsed.path[index]];
    }
    if (!element || (!parsed.path.length && parsed.offset === 0)) {
      scrollToStart();
      return;
    }
    var walker = textWalker(doc, element, false);
    var remaining = parsed.offset;
    var box = null;
    for (var node = walker.nextNode(); node; node = walker.nextNode()) {
      if (remaining < node.data.length) {
        box = charBox(node, remaining);
        break;
      }
      remaining -= node.data.length;
    }
    box = box || element.getBoundingClientRect();
    var region = visibleRegion();
    if (book.vertical) {
      elements.docScroller.scrollLeft += box.right - region.right;
    } else {
      elements.docScroller.scrollTop += box.top - region.top;
    }
  }

  // The place is saved a moment after the view stops moving, and on leaving
  // a chapter or a book. The host keeps it with the book's key.
  function savePlaceSoon() {
    window.clearTimeout(placeTimer);
    placeTimer = window.setTimeout(savePlace, 400);
  }

  function savePlace() {
    window.clearTimeout(placeTimer);
    placeTimer = 0;
    if (!book || !frameDocument()) {
      return;
    }
    var place = book.hold && book.hold !== "start" ? book.hold : currentPlace();
    if (!place) {
      return;
    }
    elements.readerPane.dataset.place = place;
    if (place !== book.place) {
      book.place = place;
      if (/^[0-9a-f]{16}$/.test(String(book.report.key || ""))) {
        post({ type: "place", key: book.report.key, place: place });
      }
    }
  }

  // Following links. Web links open in the browser on a click; links into
  // the book go to their chapter; anything else does nothing.

  function archivePathFromUrl(url) {
    if (!book || url.pathname.indexOf(book.base) !== 0) {
      return null;
    }
    try {
      return url.pathname.slice(book.base.length).split("/").map(decodeURIComponent).join("/");
    } catch (error) {
      return null;
    }
  }

  function decodeFragment(hash) {
    if (!hash || hash.length < 2) {
      return "";
    }
    try {
      return decodeURIComponent(hash.slice(1));
    } catch (error) {
      return hash.slice(1);
    }
  }

  function onChapterClick(event) {
    if (event.button !== 0) {
      return;
    }
    var target = event.target;
    var link = target && target.closest ? target.closest("a") : null;
    if (!link) {
      return;
    }
    event.preventDefault();
    var href = link.getAttribute("href");
    if (!href) {
      return;
    }
    var kind = link.getAttribute("data-leanbook-link");
    var doc = link.ownerDocument;
    var url;
    try {
      url = new URL(href, doc.baseURI);
    } catch (error) {
      return;
    }
    if (kind === "external") {
      post({ type: "openExternal", url: url.href });
      return;
    }
    if (kind === "fragment") {
      var element = findFragment(doc, decodeFragment(url.hash));
      if (element) {
        rememberPlace();
        scrollToElement(element);
      }
      return;
    }
    if (kind === "internal") {
      var index = spineIndexOf(archivePathFromUrl(url));
      if (index >= 0) {
        rememberPlace();
        showChapter(index, decodeFragment(url.hash), null, "link");
      }
    }
  }

  // The chapter frame does not scroll; keys pressed in it scroll the reader.
  function onChapterKey(event) {
    if (runShortcut(event)) {
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) {
      return;
    }
    var scroller = elements.docScroller;
    var page = scroller.clientHeight * 0.9;
    var line = 48;
    var moves = { PageDown: page, PageUp: -page, ArrowDown: line, ArrowUp: -line, " ": event.shiftKey ? -page : page };
    if (Object.prototype.hasOwnProperty.call(moves, event.key)) {
      event.preventDefault();
      scroller.scrollBy({ top: moves[event.key] });
    } else if (event.key === "Home") {
      event.preventDefault();
      scrollToStart();
    } else if (event.key === "End") {
      event.preventDefault();
      scroller.scrollTop = scroller.scrollHeight;
    }
  }

  function onChapterLoaded() {
    var doc = frameDocument();
    if (!book || !doc) {
      return;
    }
    var html = doc.documentElement;
    // Chinese, Japanese and right-to-left text need the book's language
    // where a chapter does not state its own.
    if (!html.getAttribute("lang") && !html.getAttribute("xml:lang") && book.report.language) {
      html.setAttribute("lang", book.report.language);
    }
    var primary = String(book.report.language || "").toLowerCase().split("-")[0];
    if (!html.getAttribute("dir") && RTL_LANGUAGES.indexOf(primary) >= 0) {
      html.setAttribute("dir", "rtl");
    }
    book.baseFontPx = 0;
    styleChapter();
    book.vertical = isVertical(doc);
    if (book.vertical) {
      elements.readerPane.setAttribute("data-vertical", "");
    } else {
      elements.readerPane.removeAttribute("data-vertical");
    }
    sizeFrame();
    if (window.ResizeObserver) {
      if (book.resizeObserver) {
        book.resizeObserver.disconnect();
      }
      book.resizeObserver = new window.ResizeObserver(function () {
        sizeFrame();
      });
      book.resizeObserver.observe(html);
      if (doc.body) {
        book.resizeObserver.observe(doc.body);
      }
    }
    doc.addEventListener("click", onChapterClick, true);
    doc.addEventListener("auxclick", function (event) {
      event.preventDefault();
    }, true);
    doc.addEventListener("keydown", onChapterKey);
    ["wheel", "keydown", "pointerdown", "touchstart"].forEach(function (type) {
      doc.addEventListener(type, releaseStart, { capture: true, passive: true });
    });
    doc.addEventListener("mouseup", onBackButton);
    if (html.hasAttribute("data-leanbook-broken")) {
      showChapterNote(t("chapter.broken", { name: chapterName(book.spineIndex) }),
        book.report.spine[book.spineIndex].path);
    }
    var target = findFragment(doc, book.pendingFragment);
    book.pendingFragment = "";
    setHold(null);
    var place = parsePlace(book.pendingPlace);
    if (target) {
      scrollToElement(target);
    } else if (book.pendingScroll) {
      elements.docScroller.scrollTop = book.pendingScroll.top;
      elements.docScroller.scrollLeft = book.pendingScroll.left;
    } else if (place && place.spine === book.spineIndex) {
      // A remembered place, held while fonts and pictures arrive.
      setHold(book.pendingPlace);
      applyHold();
    } else {
      setHold("start");
      scrollToStart();
    }
    book.pendingScroll = null;
    book.pendingPlace = "";
    savePlace();
    resolveChapterWaiters();
    elements.docScroller.setAttribute("aria-busy", "false");
    root.dataset.renderState = "book";
    reportRendered("book");
  }

  elements.chapterFrame.addEventListener("load", onChapterLoaded);

  // A chapter that opens at its start, or at a remembered place, stays there
  // until the reader first scrolls, types, clicks or touches. Layout that
  // moves it before then is undone: fonts and pictures arriving, a new text
  // size or page width, a resized window. On the Windows runner a vertical
  // chapter was seen back at the far left after it had been placed at its
  // start.
  function applyHold() {
    if (!book || !book.hold) {
      return;
    }
    if (book.hold === "start") {
      scrollToStart();
    } else {
      scrollToPlace(book.hold);
    }
  }

  // The hold is shown on the reader for the smoke probe, so a test that
  // finds the view moved can tell whether the hold had ended.
  function setHold(hold) {
    if (book) {
      book.hold = hold;
      elements.readerPane.dataset.hold = hold || "";
    }
  }

  // Holds the view where it is now, before a change of layout.
  function holdPlace() {
    if (book && !book.hold && frameDocument()) {
      setHold(book.place || currentPlace() || null);
    }
  }

  function isAtStart() {
    var scroller = elements.docScroller;
    if (book && book.vertical) {
      return scroller.scrollLeft >= -2;
    }
    return scroller.scrollTop <= 2;
  }

  function releaseStart() {
    if (book && book.hold) {
      setHold(null);
    }
  }

  elements.docScroller.addEventListener("scroll", function () {
    if (!book) {
      return;
    }
    if (book.hold === "start" && !isAtStart()) {
      scrollToStart();
    } else if (!book.hold) {
      savePlaceSoon();
    }
  });
  ["wheel", "keydown", "pointerdown", "touchstart"].forEach(function (type) {
    elements.docScroller.addEventListener(type, releaseStart, { capture: true, passive: true });
  });

  // The reading area can change size while the window does not: a scroll
  // bar comes or goes, or the contents are shown or hidden. That keeps the
  // place as a resized window does. Without it a vertical chapter placed at
  // its start was once found at its far left on the Windows runner, on a
  // first launch.
  if (window.ResizeObserver) {
    new window.ResizeObserver(function () {
      holdPlace();
      sizeFrame();
    }).observe(elements.docScroller);
  }

  // Chapters

  function chapterName(index) {
    var entries = book.report.contents;
    for (var position = 0; position < entries.length; position += 1) {
      if (entries[position].spine === index && entries[position].title) {
        return entries[position].title;
      }
    }
    return t("chapter.numbered", { number: index + 1 });
  }

  function spineIndexOf(path) {
    if (!book || path === null) {
      return -1;
    }
    var spine = book.report.spine;
    for (var index = 0; index < spine.length; index += 1) {
      if (spine[index].path === path) {
        return index;
      }
    }
    var lower = path.toLowerCase();
    for (var other = 0; other < spine.length; other += 1) {
      if (spine[other].path.toLowerCase() === lower) {
        return other;
      }
    }
    return -1;
  }

  function encodePath(path) {
    return path.split("/").map(encodeURIComponent).join("/");
  }

  function problemFor(index) {
    var problems = book.report.problems || [];
    for (var position = 0; position < problems.length; position += 1) {
      if (problems[position].spine === index) {
        return problems[position];
      }
    }
    return null;
  }

  function showChapterNote(message, path) {
    var note = elements.chapterNote;
    note.replaceChildren();
    note.appendChild(document.createTextNode(message + " "));
    if (path) {
      var code = document.createElement("code");
      code.textContent = path;
      note.appendChild(code);
    }
    note.setAttribute("data-chapter-note", "");
    note.hidden = false;
  }

  function hideChapterNote() {
    elements.chapterNote.hidden = true;
    elements.chapterNote.removeAttribute("data-chapter-note");
    elements.chapterNote.replaceChildren();
  }

  // The chapters the Next and Previous buttons visit: the linear ones.
  function neighbour(index, step) {
    var spine = book.report.spine;
    for (var next = index + step; next >= 0 && next < spine.length; next += step) {
      if (spine[next].linear) {
        return next;
      }
    }
    return -1;
  }

  function updateChapterControls() {
    var index = book.spineIndex;
    elements.previousChapter.disabled = neighbour(index, -1) < 0;
    elements.nextChapter.disabled = neighbour(index, 1) < 0;
    elements.chapterPosition.textContent = t("chapter.position", {
      current: index + 1,
      total: book.report.spine.length
    });
    var current = null;
    elements.contentsList.querySelectorAll("a[data-spine]").forEach(function (link) {
      if (Number(link.dataset.spine) === index && !current) {
        current = link;
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
    if (current && current.scrollIntoView) {
      current.scrollIntoView({ block: "nearest" });
    }
  }

  // cause says what chose the chapter: open, next, previous, contents, link
  // or back. A test run prints it (LEANBOOK_CHAPTER), so a chapter that was
  // not asked for can be traced.
  function showChapter(index, fragment, scroll, cause) {
    if (!book || index < 0 || index >= book.report.spine.length) {
      return;
    }
    var sameChapter = index === book.spineIndex && frameDocument();
    book.spineIndex = index;
    elements.readerPane.dataset.spine = String(index);
    post({ type: "chapter", index: index, cause: cause });
    updateChapterControls();
    if (sameChapter) {
      var element = findFragment(frameDocument(), fragment);
      if (element) {
        scrollToElement(element);
      } else if (scroll) {
        elements.docScroller.scrollTop = scroll.top;
        elements.docScroller.scrollLeft = scroll.left;
      } else {
        scrollToStart();
      }
      return;
    }
    hideChapterNote();
    var problem = problemFor(index);
    if (problem) {
      // A chapter that cannot be shown is named; the rest of the book reads.
      showChapterNote(t("chapter.missing", { name: chapterName(index) }), problem.path);
      book.loadedUrl = "";
      elements.chapterFrame.src = "about:blank";
      elements.chapterFrame.style.height = "0px";
      root.dataset.renderState = "book";
      reportRendered("book");
      resolveChapterWaiters();
      return;
    }
    book.pendingFragment = fragment || "";
    book.pendingScroll = scroll || null;
    book.loadedUrl = new URL(book.base + encodePath(book.report.spine[index].path), window.location.href).href;
    elements.docScroller.setAttribute("aria-busy", "true");
    elements.chapterFrame.src = book.loadedUrl;
  }

  function nextChapter() {
    if (book) {
      var next = neighbour(book.spineIndex, 1);
      if (next >= 0) {
        showChapter(next, "", null, "next");
      }
    }
  }

  function previousChapter() {
    if (book) {
      var previous = neighbour(book.spineIndex, -1);
      if (previous >= 0) {
        showChapter(previous, "", null, "previous");
      }
    }
  }

  // Back after a link: the reader's own short history.

  function rememberPlace() {
    if (!book) {
      return;
    }
    book.history.push({
      spine: book.spineIndex,
      top: elements.docScroller.scrollTop,
      left: elements.docScroller.scrollLeft
    });
    if (book.history.length > 100) {
      book.history.shift();
    }
  }

  function goBack() {
    if (!book || !book.history.length) {
      return;
    }
    var place = book.history.pop();
    showChapter(place.spine, "", { top: place.top, left: place.left }, "back");
  }

  function onBackButton(event) {
    if (event.button === 3) {
      event.preventDefault();
      goBack();
    }
  }

  document.addEventListener("mouseup", onBackButton);
  elements.nextChapter.addEventListener("click", nextChapter);
  elements.previousChapter.addEventListener("click", previousChapter);

  // Waiting for the chapter being loaded, for the test actions below.
  var chapterWaiters = [];

  function waitForChapter() {
    return new Promise(function (resolve) {
      chapterWaiters.push(resolve);
      window.setTimeout(resolve, 10000);
    });
  }

  function resolveChapterWaiters() {
    var waiting = chapterWaiters;
    chapterWaiters = [];
    waiting.forEach(function (resolve) {
      resolve();
    });
  }

  // Reading options: text size, line spacing, page width and font. A change
  // keeps the reader's place.

  function applyReading(values) {
    Object.keys(READING_CHOICES).forEach(function (name) {
      var value = values && String(values[name]);
      if (READING_CHOICES[name].indexOf(value) >= 0) {
        reading[name] = value;
      }
    });
    holdPlace();
    elements.readerPane.dataset.pageWidth = reading.pageWidth;
    Object.keys(READING_CHOICES).forEach(function (name) {
      root.dataset["reading" + name.charAt(0).toUpperCase() + name.slice(1)] = reading[name];
    });
    updateReadingControls();
    styleChapter();
  }

  function setReading(name, value) {
    if (READING_CHOICES[name] && READING_CHOICES[name].indexOf(value) >= 0 && reading[name] !== value) {
      var change = {};
      change[name] = value;
      applyReading(change);
      post({ type: "setReading", name: name, value: value });
    }
  }

  function stepTextSize(step) {
    var sizes = READING_CHOICES.textSize;
    var index = Math.max(0, Math.min(sizes.length - 1, sizes.indexOf(reading.textSize) + step));
    setReading("textSize", step === 0 ? "100" : sizes[index]);
    announce(t("text.sizeNow", { percent: reading.textSize }));
  }

  function updateReadingControls() {
    var sizes = READING_CHOICES.textSize;
    elements.textSizeValue.textContent = reading.textSize + "%";
    elements.textSmaller.disabled = reading.textSize === sizes[0];
    elements.textLarger.disabled = reading.textSize === sizes[sizes.length - 1];
    elements.lineSpacing.value = reading.lineSpacing;
    elements.settingsPanel.querySelectorAll("[data-reading]").forEach(function (button) {
      button.setAttribute("aria-pressed", reading[button.dataset.reading] === button.dataset.value ? "true" : "false");
    });
  }

  elements.textSmaller.addEventListener("click", function () {
    stepTextSize(-1);
  });
  elements.textLarger.addEventListener("click", function () {
    stepTextSize(1);
  });
  elements.textReset.addEventListener("click", function () {
    stepTextSize(0);
  });
  elements.lineSpacing.addEventListener("change", function () {
    setReading("lineSpacing", elements.lineSpacing.value);
  });
  elements.settingsPanel.addEventListener("click", function (event) {
    var button = event.target.closest ? event.target.closest("[data-reading]") : null;
    if (button) {
      setReading(button.dataset.reading, button.dataset.value);
    }
  });

  // Forgetting every remembered place: the host clears its file.
  elements.clearPlaces.addEventListener("click", function () {
    post({ type: "clearPlaces" });
  });

  // Contents

  function renderContents() {
    var fragment = document.createDocumentFragment();
    (book.report.contents || []).forEach(function (entry, position) {
      var item = document.createElement("li");
      var title = entry.title || t("contents.untitled", { number: position + 1 });
      var level = Math.min(Math.max(entry.level || 1, 1), 9);
      if (entry.spine >= 0) {
        var link = document.createElement("a");
        link.href = "#";
        link.textContent = title;
        link.dataset.level = String(level);
        link.dataset.spine = String(entry.spine);
        link.dataset.fragment = entry.fragment || "";
        item.appendChild(link);
      } else {
        var text = document.createElement("span");
        text.className = "outline-text";
        text.textContent = title;
        item.appendChild(text);
      }
      fragment.appendChild(item);
    });
    elements.contentsList.replaceChildren(fragment);
  }

  elements.contentsList.addEventListener("click", function (event) {
    var link = event.target.closest("a[data-spine]");
    if (!link) {
      return;
    }
    event.preventDefault();
    rememberPlace();
    showChapter(Number(link.dataset.spine), link.dataset.fragment, null, "contents");
    focusBook();
  });

  function setContentsShown(shown) {
    if (shown) {
      elements.contents.removeAttribute("data-collapsed");
    } else {
      elements.contents.setAttribute("data-collapsed", "");
    }
    var key = shown ? "contents.hide" : "contents.show";
    elements.contentsToggle.setAttribute("aria-expanded", shown ? "true" : "false");
    elements.contentsToggle.setAttribute("aria-label", t(key));
    elements.contentsToggle.title = t(key);
    elements.contentsToggle.dataset.i18nAriaLabel = key;
    elements.contentsToggle.dataset.i18nTitle = key;
  }

  elements.contentsToggle.addEventListener("click", function () {
    setContentsShown(elements.contents.hasAttribute("data-collapsed"));
  });

  // Opening a book

  // Tabs. Each book opened is a tab; only the shown one's chapter is loaded,
  // and the host serves only that book's parts.

  function firstLinear(spine) {
    var first = 0;
    while (first < spine.length - 1 && !spine[first].linear) {
      first += 1;
    }
    return first;
  }

  // Leaving the shown book: its place is saved, and its chapter unloaded.
  function leaveBook() {
    if (!book) {
      return;
    }
    savePlace();
    if (book.resizeObserver) {
      book.resizeObserver.disconnect();
      book.resizeObserver = null;
    }
    book.loadedUrl = "";
    setHold(null);
  }

  function showBookChrome() {
    var report = book.report;
    elements.statePane.hidden = true;
    elements.readerPane.hidden = false;
    root.setAttribute("data-has-document", "");
    elements.fileName.textContent = report.title || book.fileName;
    elements.fileMeta.textContent = report.creator || book.fileName;
    elements.fileName.title = book.fileName;
    // Right-to-left books turn their pages the other way.
    elements.chapterNav.dir = report.direction === "rtl" ? "rtl" : "ltr";
    renderContents();
    post({ type: "documentTitle", title: report.title || book.fileName });
  }

  function activateBook(entry) {
    if (book === entry) {
      return;
    }
    leaveBook();
    book = entry;
    post({ type: "activate", tab: entry.tab });
    showBookChrome();
    renderTabs();
    var spine = entry.report.spine || [];
    var place = parsePlace(entry.place || entry.pendingPlace);
    if (place && place.spine < spine.length) {
      var cause = entry.place ? "tab" : "place";
      entry.pendingPlace = entry.place || entry.pendingPlace;
      showChapter(place.spine, "", null, cause);
    } else {
      showChapter(firstLinear(spine), "", null, "open");
    }
    focusBook();
  }

  function showBook(message) {
    var report = message.report || {};
    var key = String(report.key || "");
    for (var index = 0; index < books.length; index += 1) {
      if (key && books[index].report.key === key) {
        // The same book again, even from a moved or renamed file: its tab
        // comes forward and the new one is not kept.
        post({ type: "close", tab: message.tab });
        activateBook(books[index]);
        return;
      }
    }
    var entry = {
      tab: message.tab,
      base: String(message.base || ""),
      fileName: String(message.fileName || ""),
      report: report,
      spineIndex: -1,
      loadedUrl: "",
      pendingFragment: "",
      pendingScroll: null,
      pendingPlace: parsePlace(message.place) ? String(message.place) : "",
      place: "",
      hold: null,
      baseFontPx: 0,
      vertical: false,
      history: [],
      resizeObserver: null
    };
    books.push(entry);
    activateBook(entry);
    setContentsShown(true);
    var notices = report.notices || [];
    if (notices.indexOf("fixed-layout") >= 0) {
      showStatus(t("notice.fixedLayout"), "warning");
    } else if (notices.indexOf("contents-truncated") >= 0) {
      showStatus(t("notice.contentsTruncated"), "warning");
    }
  }

  function closeTab(entry) {
    var index = books.indexOf(entry);
    if (index < 0) {
      return;
    }
    if (entry === book) {
      leaveBook();
      book = null;
      elements.chapterFrame.src = "about:blank";
    }
    books.splice(index, 1);
    post({ type: "close", tab: entry.tab });
    if (book) {
      renderTabs();
    } else if (books.length) {
      activateBook(books[Math.min(index, books.length - 1)]);
    } else {
      showNoBook();
    }
  }

  // The last tab closed: the empty page again.
  function showNoBook() {
    delete elements.readerPane.dataset.spine;
    delete elements.readerPane.dataset.place;
    elements.readerPane.hidden = true;
    root.removeAttribute("data-has-document");
    elements.statePane.hidden = false;
    elements.statePane.dataset.state = "empty";
    elements.stateEyebrow.textContent = "LeanBook";
    elements.stateTitle.textContent = t("empty.title");
    elements.stateMessage.textContent = t("empty.message");
    elements.stateOpenButton.textContent = t("empty.openButton");
    elements.fileName.textContent = "LeanBook";
    elements.fileMeta.textContent = t("app.tagline");
    post({ type: "documentTitle", title: "" });
    renderTabs();
    resolveChapterWaiters();
  }

  function renderTabs() {
    elements.tabStrip.hidden = books.length < 2;
    var fragment = document.createDocumentFragment();
    books.forEach(function (entry, position) {
      var selected = entry === book;
      var item = document.createElement("div");
      item.className = "tab";
      item.setAttribute("role", "tab");
      item.setAttribute("aria-selected", selected ? "true" : "false");
      item.setAttribute("aria-controls", "readerPane");
      item.setAttribute("aria-keyshortcuts", "Delete Control+W");
      item.tabIndex = selected ? 0 : -1;
      item.dataset.position = String(position);
      item.title = entry.fileName;
      var label = document.createElement("span");
      label.className = "tab-label";
      label.textContent = entry.report.title || entry.fileName;
      var close = document.createElement("span");
      close.className = "tab-close";
      // A tab may not hold a control (ARIA): the close mark is for the
      // pointer, and the keyboard closes a tab with Delete or Ctrl+W.
      close.title = t("tabs.closeTitle");
      close.setAttribute("aria-hidden", "true");
      item.append(label, close);
      fragment.appendChild(item);
    });
    elements.tabStrip.replaceChildren(fragment);
    root.dataset.tabs = String(books.length);
    root.dataset.activeTab = String(books.indexOf(book));
  }

  function tabAt(target) {
    var node = target && target.closest ? target.closest(".tab") : null;
    return node ? books[Number(node.dataset.position)] || null : null;
  }

  function cycleTab(step) {
    if (books.length > 1 && book) {
      activateBook(books[(books.indexOf(book) + step + books.length) % books.length]);
    }
  }

  function tabByPosition(position) {
    if (books.length && position < books.length) {
      activateBook(books[position]);
    }
  }

  elements.tabStrip.addEventListener("click", function (event) {
    var entry = tabAt(event.target);
    if (!entry) {
      return;
    }
    if (event.target.classList.contains("tab-close")) {
      closeTab(entry);
    } else {
      activateBook(entry);
    }
  });
  elements.tabStrip.addEventListener("auxclick", function (event) {
    var entry = tabAt(event.target);
    if (entry && event.button === 1) {
      event.preventDefault();
      closeTab(entry);
    }
  });
  elements.tabStrip.addEventListener("keydown", function (event) {
    var entry = tabAt(event.target);
    if (!entry) {
      return;
    }
    var position = books.indexOf(entry);
    var moves = { ArrowRight: 1, ArrowLeft: -1 };
    if (Object.prototype.hasOwnProperty.call(moves, event.key)) {
      event.preventDefault();
      var step = moves[event.key] * (document.dir === "rtl" ? -1 : 1);
      activateBook(books[(position + step + books.length) % books.length]);
      focusSelectedTab();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      activateBook(books[event.key === "Home" ? 0 : books.length - 1]);
      focusSelectedTab();
    } else if (event.key === "Delete") {
      event.preventDefault();
      closeTab(entry);
      focusSelectedTab();
    }
  });

  function focusSelectedTab() {
    var selected = elements.tabStrip.querySelector('[aria-selected="true"]');
    if (selected && !elements.tabStrip.hidden) {
      selected.focus();
    }
  }

  function errorText(code) {
    var known = ["drm", "not-a-book", "compression-ratio", "book-too-large", "too-large",
      "too-many-entries", "read-failed", "empty-spine"];
    return known.indexOf(code) >= 0 ? t("error." + code) : t("error.damaged");
  }

  // A book that cannot be opened: the error page when no book is open, or a
  // message over the books that are.
  function showBookError(message) {
    var fileName = String(message.fileName || "");
    var reason = errorText(String(message.code || ""));
    if (books.length) {
      showStatus(t("error.notOpened", { name: fileName }) + " " + reason, "error");
      reportRendered("book");
      return;
    }
    elements.readerPane.hidden = true;
    root.removeAttribute("data-has-document");
    elements.statePane.hidden = false;
    elements.statePane.dataset.state = "fallback";
    elements.stateEyebrow.textContent = fileName;
    elements.stateTitle.textContent = t("error.title");
    elements.stateMessage.textContent = reason;
    elements.stateOpenButton.textContent = t("error.openAnother");
    elements.fileName.textContent = "LeanBook";
    elements.fileMeta.textContent = t("app.tagline");
    post({ type: "documentTitle", title: "" });
    root.dataset.renderState = "error";
    reportRendered("error");
    resolveChapterWaiters();
  }

  function requestOpen() {
    post({ type: "open" });
  }

  elements.openButton.addEventListener("click", requestOpen);
  elements.stateOpenButton.addEventListener("click", requestOpen);

  // The empty page, before any book is open.
  function showEmpty() {
    elements.statePane.hidden = false;
    root.dataset.renderState = "empty";
    reportRendered("empty");
  }

  // A resized window keeps the reader's place.
  window.addEventListener("resize", function () {
    holdPlace();
    sizeFrame();
  });

  // Focus the reader gives the book itself shows no ring; Tab to it does.
  function focusBook() {
    elements.docScroller.classList.add("quiet-focus");
    elements.docScroller.focus({ preventScroll: true });
  }

  elements.docScroller.addEventListener("blur", function () {
    elements.docScroller.classList.remove("quiet-focus");
  });

  // Keyboard shortcuts. The settings panel lists exactly this table, and the
  // key handler runs exactly this table, so the list never names a key that
  // does nothing (tests/reader/shortcuts.test.mjs).

  var SHORTCUTS = [
    { keys: "Ctrl+O", label: "shortcut.open", group: "shortcut.group.general",
      matches: function (event) { return event.ctrlKey && !event.shiftKey && !event.altKey && event.code === "KeyO"; },
      run: requestOpen },
    { keys: "Ctrl+Shift+T", label: "shortcut.theme", group: "shortcut.group.general",
      matches: function (event) { return event.ctrlKey && event.shiftKey && !event.altKey && event.code === "KeyT"; },
      run: cycleTheme },
    { keys: "Ctrl+/", label: "shortcut.settings", group: "shortcut.group.general",
      matches: function (event) { return event.ctrlKey && !event.altKey && (event.key === "/" || event.code === "Slash"); },
      run: function () { toggleSettings(false); } },
    { keys: "Esc", label: "shortcut.closePanel", group: "shortcut.group.general",
      matches: function (event) { return event.key === "Escape" && !elements.settingsPanel.hidden; },
      run: function () { closeSettings(true); } },
    { keys: "Alt+Page Down", label: "shortcut.nextChapter", group: "shortcut.group.reading",
      matches: function (event) { return event.altKey && !event.ctrlKey && event.key === "PageDown"; },
      run: nextChapter },
    { keys: "Alt+Page Up", label: "shortcut.previousChapter", group: "shortcut.group.reading",
      matches: function (event) { return event.altKey && !event.ctrlKey && event.key === "PageUp"; },
      run: previousChapter },
    { keys: "Alt+Left", label: "shortcut.back", group: "shortcut.group.reading",
      matches: function (event) { return event.altKey && !event.ctrlKey && !event.shiftKey && event.key === "ArrowLeft"; },
      run: goBack },
    { keys: "Ctrl++", label: "shortcut.largerText", group: "shortcut.group.text",
      matches: function (event) { return event.ctrlKey && !event.altKey && (event.key === "+" || event.key === "=" || event.code === "NumpadAdd"); },
      run: function () { stepTextSize(1); } },
    { keys: "Ctrl+-", label: "shortcut.smallerText", group: "shortcut.group.text",
      matches: function (event) { return event.ctrlKey && !event.altKey && (event.key === "-" || event.code === "NumpadSubtract"); },
      run: function () { stepTextSize(-1); } },
    { keys: "Ctrl+0", label: "shortcut.resetText", group: "shortcut.group.text",
      matches: function (event) { return event.ctrlKey && !event.altKey && !event.shiftKey && (event.code === "Digit0" || event.code === "Numpad0"); },
      run: function () { stepTextSize(0); } },
    { keys: "Ctrl+Tab", label: "shortcut.nextTab", group: "shortcut.group.tabs",
      matches: function (event) { return event.ctrlKey && !event.shiftKey && !event.altKey && event.key === "Tab"; },
      run: function () { cycleTab(1); } },
    { keys: "Ctrl+Shift+Tab", label: "shortcut.previousTab", group: "shortcut.group.tabs",
      matches: function (event) { return event.ctrlKey && event.shiftKey && !event.altKey && event.key === "Tab"; },
      run: function () { cycleTab(-1); } },
    { keys: "Ctrl+W", label: "shortcut.closeTab", group: "shortcut.group.tabs",
      matches: function (event) { return event.ctrlKey && !event.shiftKey && !event.altKey && event.code === "KeyW"; },
      run: function () { if (book) { closeTab(book); } } },
    { keys: "Ctrl+1 to Ctrl+8", label: "shortcut.tabByPosition", group: "shortcut.group.tabs",
      matches: function (event) { return event.ctrlKey && !event.shiftKey && !event.altKey && /^Digit[1-8]$/.test(event.code); },
      run: function (event) { tabByPosition(Number(event.code.slice(5)) - 1); } },
    { keys: "Ctrl+9", label: "shortcut.lastTab", group: "shortcut.group.tabs",
      matches: function (event) { return event.ctrlKey && !event.shiftKey && !event.altKey && event.code === "Digit9"; },
      run: function () { tabByPosition(books.length - 1); } }
  ];

  function runShortcut(event) {
    for (var index = 0; index < SHORTCUTS.length; index += 1) {
      if (SHORTCUTS[index].matches(event)) {
        event.preventDefault();
        SHORTCUTS[index].run(event);
        return true;
      }
    }
    return false;
  }

  function renderShortcutList() {
    var fragment = document.createDocumentFragment();
    var currentGroup = "";
    var list = null;
    SHORTCUTS.forEach(function (entry) {
      if (entry.group !== currentGroup) {
        currentGroup = entry.group;
        var heading = document.createElement("h4");
        heading.textContent = t(entry.group);
        list = document.createElement("dl");
        fragment.appendChild(heading);
        fragment.appendChild(list);
      }
      var row = document.createElement("div");
      row.className = "shortcut-row";
      var keys = document.createElement("dt");
      var kbd = document.createElement("kbd");
      kbd.textContent = entry.keys;
      keys.appendChild(kbd);
      var label = document.createElement("dd");
      label.textContent = t(entry.label);
      row.appendChild(keys);
      row.appendChild(label);
      list.appendChild(row);
    });
    elements.shortcutList.replaceChildren(fragment);
  }

  document.addEventListener("keydown", runShortcut);

  // Settings panel: beside the book, below the toolbar, not modal.

  function updateSettingsPanel() {
    elements.settingsPanel.querySelectorAll('input[name="settings-theme"]').forEach(function (input) {
      input.checked = input.value === currentTheme;
    });
  }

  function placeSettingsPanel() {
    var chrome = document.getElementById("chrome");
    root.style.setProperty("--chrome-bottom", Math.round(chrome.getBoundingClientRect().bottom) + "px");
  }

  function openSettings(fromButton) {
    if (elements.settingsPanel.hidden) {
      settingsReturnFocus = fromButton ? elements.settingsButton : document.activeElement;
      renderShortcutList();
      updateSettingsPanel();
      placeSettingsPanel();
      elements.settingsPanel.hidden = false;
      root.setAttribute("data-settings-open", "");
      elements.settingsButton.setAttribute("aria-expanded", "true");
    }
    var checked = elements.settingsPanel.querySelector('input[name="settings-theme"]:checked');
    (checked || elements.settingsClose).focus({ preventScroll: true });
  }

  function closeSettings(restoreFocus) {
    if (elements.settingsPanel.hidden) {
      return;
    }
    elements.settingsPanel.hidden = true;
    root.removeAttribute("data-settings-open");
    elements.settingsButton.setAttribute("aria-expanded", "false");
    var target = settingsReturnFocus && settingsReturnFocus.isConnected &&
      settingsReturnFocus !== document.body && settingsReturnFocus !== root
      ? settingsReturnFocus
      : elements.settingsButton;
    settingsReturnFocus = null;
    if (restoreFocus) {
      target.focus({ preventScroll: true });
    }
  }

  function toggleSettings(fromButton) {
    if (elements.settingsPanel.hidden) {
      openSettings(fromButton);
    } else {
      closeSettings(true);
    }
  }

  elements.settingsButton.addEventListener("click", function () {
    toggleSettings(true);
  });
  elements.settingsClose.addEventListener("click", function () {
    closeSettings(true);
  });
  elements.settingsPanel.addEventListener("change", function (event) {
    if (event.target.name === "settings-theme") {
      chooseTheme(event.target.value);
    }
  });
  elements.themeButton.addEventListener("click", cycleTheme);

  // Messages from the host

  function handleHostMessage(message) {
    if (!message || typeof message !== "object") {
      return;
    }
    switch (message.type) {
      case "host":
        if (message.version) {
          elements.settingsVersion.textContent = t("settings.version", { version: message.version });
          elements.settingsVersion.hidden = false;
        }
        break;
      case "theme":
        applyTheme(message.theme);
        break;
      case "empty":
        showEmpty();
        break;
      case "book":
        showBook(message);
        break;
      case "bookError":
        showBookError(message);
        break;
      case "status":
        showStatus(String(message.message || ""), message.tone);
        break;
      case "reading":
        applyReading(message);
        break;
      case "placesCleared":
        showStatus(t("places.cleared"), "info");
        break;
      case "testActions":
        testActions = String(message.actions || "");
        break;
      default:
        break;
    }
  }

  if (webView2Bridge) {
    webView2Bridge.addEventListener("message", function (event) {
      handleHostMessage(event.data);
    });
  }
  window.addEventListener("leanbook-message", function (event) {
    handleHostMessage(event.detail);
  });

  // Start: the language the host chose is in the URL, so the first paint is
  // already translated.
  var requested = new URLSearchParams(window.location.search).get("lang");
  language = Text.languages.indexOf(requested) >= 0 ? requested : "en";
  translatePage();
  applyTheme("system");
  post({ type: "ready" });
}());
