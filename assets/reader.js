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

  // The open book: the host's report, the URL its parts are served under,
  // and where the reader is in it. Only the current chapter is loaded.
  var book = null;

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
      "::selection{background:" + token("--selection") + ";}";
    if (dark) {
      css +=
        "html,body{background:transparent!important;color:" + token("--text-primary") + "!important;}" +
        "body *:not(svg):not(svg *){color:inherit!important;background-color:transparent!important;" +
        "border-color:" + token("--border-strong") + "!important;text-shadow:none!important;}" +
        "a,a *{color:" + token("--link") + "!important;}";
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
      // Vertical text starts at the right. When the chapter grows wider (as
      // its fonts arrive), the view keeps its distance from the right edge,
      // so the reader stays where they were instead of sliding away from the
      // start.
      var scroller = elements.docScroller;
      var fromRight = scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft;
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
      if (book.holdStart) {
        scrollToStart();
      } else {
        scroller.scrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth - fromRight);
      }
    } else {
      frame.style.width = "";
      var rect = doc.documentElement.getBoundingClientRect();
      var body = doc.body ? doc.body.getBoundingClientRect() : rect;
      frame.style.height = Math.ceil(Math.max(rect.height, body.bottom, 32)) + "px";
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
    // Vertical writing starts at the right.
    scroller.scrollLeft = book && book.vertical ? scroller.scrollWidth : 0;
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
    book.holdStart = false;
    if (target) {
      scrollToElement(target);
    } else if (book.pendingScroll) {
      elements.docScroller.scrollTop = book.pendingScroll.top;
      elements.docScroller.scrollLeft = book.pendingScroll.left;
    } else {
      book.holdStart = true;
      scrollToStart();
    }
    book.pendingScroll = null;
    elements.docScroller.setAttribute("aria-busy", "false");
    root.dataset.renderState = "book";
    reportRendered("book");
  }

  elements.chapterFrame.addEventListener("load", onChapterLoaded);

  // A chapter that opens at its start stays there until the reader first
  // scrolls, types, clicks or touches. Layout can still move the view while
  // fonts and pictures arrive; on the Windows runner a vertical chapter was
  // seen back at the far left after it had been placed at its start.
  function isAtStart() {
    var scroller = elements.docScroller;
    if (book && book.vertical) {
      return scroller.scrollLeft >= scroller.scrollWidth - scroller.clientWidth - 2;
    }
    return scroller.scrollTop <= 2;
  }

  function releaseStart() {
    if (book) {
      book.holdStart = false;
    }
  }

  elements.docScroller.addEventListener("scroll", function () {
    if (book && book.holdStart && !isAtStart()) {
      scrollToStart();
    }
  });
  ["wheel", "keydown", "pointerdown", "touchstart"].forEach(function (type) {
    elements.docScroller.addEventListener(type, releaseStart, { capture: true, passive: true });
  });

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

  function closeBook() {
    if (!book) {
      return;
    }
    if (book.resizeObserver) {
      book.resizeObserver.disconnect();
    }
    post({ type: "close", tab: book.tab });
    book = null;
    delete elements.readerPane.dataset.spine;
    elements.chapterFrame.src = "about:blank";
  }

  function showBook(message) {
    closeBook();
    var report = message.report || {};
    book = {
      tab: message.tab,
      base: String(message.base || ""),
      fileName: String(message.fileName || ""),
      report: report,
      spineIndex: -1,
      loadedUrl: "",
      pendingFragment: "",
      pendingScroll: null,
      vertical: false,
      history: [],
      resizeObserver: null,
      holdStart: false
    };
    elements.statePane.hidden = true;
    elements.readerPane.hidden = false;
    root.setAttribute("data-has-document", "");
    elements.fileName.textContent = report.title || book.fileName;
    elements.fileMeta.textContent = report.creator || book.fileName;
    elements.fileName.title = book.fileName;
    // Right-to-left books turn their pages the other way.
    elements.chapterNav.dir = report.direction === "rtl" ? "rtl" : "ltr";
    renderContents();
    setContentsShown(true);
    post({ type: "documentTitle", title: report.title || book.fileName });
    var notices = report.notices || [];
    if (notices.indexOf("fixed-layout") >= 0) {
      showStatus(t("notice.fixedLayout"), "warning");
    } else if (notices.indexOf("contents-truncated") >= 0) {
      showStatus(t("notice.contentsTruncated"), "warning");
    }
    var spine = report.spine || [];
    var first = 0;
    while (first < spine.length - 1 && !spine[first].linear) {
      first += 1;
    }
    showChapter(first, "", null, "open");
    focusBook();
  }

  function errorText(code) {
    var known = ["drm", "not-a-book", "compression-ratio", "book-too-large", "too-large",
      "too-many-entries", "read-failed", "empty-spine"];
    return known.indexOf(code) >= 0 ? t("error." + code) : t("error.damaged");
  }

  function showBookError(message) {
    closeBook();
    elements.readerPane.hidden = true;
    root.removeAttribute("data-has-document");
    elements.statePane.hidden = false;
    elements.statePane.dataset.state = "fallback";
    elements.stateEyebrow.textContent = String(message.fileName || "");
    elements.stateTitle.textContent = t("error.title");
    elements.stateMessage.textContent = errorText(String(message.code || ""));
    elements.stateOpenButton.textContent = t("error.openAnother");
    elements.fileName.textContent = "LeanBook";
    elements.fileMeta.textContent = t("app.tagline");
    post({ type: "documentTitle", title: "" });
    root.dataset.renderState = "error";
    reportRendered("error");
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

  window.addEventListener("resize", function () {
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
      run: goBack }
  ];

  function runShortcut(event) {
    for (var index = 0; index < SHORTCUTS.length; index += 1) {
      if (SHORTCUTS[index].matches(event)) {
        event.preventDefault();
        SHORTCUTS[index].run();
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
