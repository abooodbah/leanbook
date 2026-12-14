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
    liveStatus: document.getElementById("liveStatus"),
    openButton: document.getElementById("openButton"),
    settingsButton: document.getElementById("settingsButton"),
    settingsClose: document.getElementById("settingsClose"),
    settingsPanel: document.getElementById("settingsPanel"),
    settingsVersion: document.getElementById("settingsVersion"),
    shortcutList: document.getElementById("shortcutList"),
    stateOpenButton: document.getElementById("stateOpenButton"),
    statePane: document.getElementById("statePane"),
    status: document.getElementById("statusToast"),
    themeButton: document.getElementById("themeButton"),
    themeLabel: document.getElementById("themeLabel"),
    themeSwatch: document.getElementById("themeSwatch")
  };

  var THEMES = ["system", "light", "dark", "dim", "dusk"];
  var language = "en";
  var currentTheme = "system";
  var settingsReturnFocus = null;
  var toastTimer = 0;

  // Messages to the host

  function post(message) {
    var json = JSON.stringify(message);
    if (webView2Bridge) {
      webView2Bridge.postMessage(json);
    } else if (webKitBridge) {
      webKitBridge.postMessage(json);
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

  // Keyboard shortcuts. The settings panel lists exactly this table, and the
  // key handler runs exactly this table, so the list never names a key that
  // does nothing (tests/reader/shortcuts.test.mjs).

  var SHORTCUTS = [
    { keys: "Ctrl+Shift+T", label: "shortcut.theme", group: "shortcut.group.general",
      matches: function (event) { return event.ctrlKey && event.shiftKey && !event.altKey && event.code === "KeyT"; },
      run: cycleTheme },
    { keys: "Ctrl+/", label: "shortcut.settings", group: "shortcut.group.general",
      matches: function (event) { return event.ctrlKey && !event.altKey && (event.key === "/" || event.code === "Slash"); },
      run: function () { toggleSettings(false); } },
    { keys: "Esc", label: "shortcut.closePanel", group: "shortcut.group.general",
      matches: function (event) { return event.key === "Escape" && !elements.settingsPanel.hidden; },
      run: function () { closeSettings(true); } }
  ];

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

  document.addEventListener("keydown", function (event) {
    for (var index = 0; index < SHORTCUTS.length; index += 1) {
      if (SHORTCUTS[index].matches(event)) {
        event.preventDefault();
        SHORTCUTS[index].run();
        return;
      }
    }
  });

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

  // Opening a book

  function requestOpen() {
    post({ type: "open" });
  }

  elements.openButton.addEventListener("click", requestOpen);
  elements.stateOpenButton.addEventListener("click", requestOpen);

  // The empty page, before any book is open.
  function showEmpty() {
    elements.statePane.hidden = false;
    root.dataset.renderState = "empty";
    post({ type: "rendered", state: "empty" });
  }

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
