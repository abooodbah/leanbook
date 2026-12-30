#pragma once

#include <gtk/gtk.h>
#include <webkit/webkit.h>

#include <cstdint>
#include <filesystem>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "core/Library.h"
#include "core/Bookmarks.h"
#include "core/HostJson.h"
#include "core/Places.h"
#include "core/ReaderSettings.h"

namespace leanbook::linux_host {

struct HostOptions {
    bool smokeTest = false;
    // Any test hook: settings are neither read nor saved.
    bool testHook = false;
    std::optional<unsigned> exitAfterRenderMs;
    std::string screenshotPath;
    std::optional<unsigned> guardTestPort;
};

// The one LeanBook window. GApplication forwards a later launch's files here
// through the "open" signal.
class LinuxApp final {
public:
    static LinuxApp* Create(GtkApplication* application, const HostOptions& options,
                            int* exitCode);

    LinuxApp(const LinuxApp&) = delete;
    LinuxApp& operator=(const LinuxApp&) = delete;

    void OpenPaths(const std::vector<std::filesystem::path>& paths);
    void Present();

private:
    LinuxApp(GtkApplication* application, const HostOptions& options, int* exitCode);
    ~LinuxApp();

    void Initialize();
    void StartWebView();
    void ConfigureWebView();
    void NavigateToReader();
    void LoadGuardTest();
    void GuardReady();
    void GuardFailed(std::string_view detail);

    void HandleMessage(JSCValue* message);
    void HandleScheme(WebKitURISchemeRequest* request);
    void ServeAsset(WebKitURISchemeRequest* request, const std::string& path);
    void ServeBookPart(WebKitURISchemeRequest* request, const std::string& path);
    void RefuseRequest(std::string_view url);
    void OpenBook(const std::filesystem::path& path);
    void ChooseBooks();
    void OpenExternal(std::string_view url);

    void PostJson(const std::string& json);
    void SendHost();
    void SendTheme();
    void SendReading();
    void LoadPlaces();
    void SavePlaces() const;
    void LoadBookmarks();
    bool SaveBookmarks(const std::string& text);
    void ChangeBookmark(core::BookmarkChange change, const host_json::Object& message);
    void ClearBookmarks();
    bool OpenDroppedFiles(GSList* files);
    void TestDrop();
    void SendEmpty();
    void SendStatus(std::string_view message, std::string_view tone);

    void LoadSettings();
    void SaveSettings() const;
    const char* InterfaceLanguage() const;
    // A host string in the interface language (core/HostText.h).
    std::string Say(std::string_view key) const;
    void ApplyWindowTheme();
    bool SystemPrefersDark() const;

    void StartSmokeProbe();
    void CompleteSmoke(bool success, std::string_view detail);
    void TakeScreenshot();

    static void OnWindowFinalized(gpointer data, GObject* object);
    static void OnWindowMapped(GtkWidget* widget, gpointer data);
    static gboolean OnContextMessage(WebKitWebContext* context, WebKitUserMessage* message,
                                     gpointer data);
    static gboolean OnViewMessage(WebKitWebView* view, WebKitUserMessage* message, gpointer data);
    static gboolean OnGuardTimeout(gpointer data);
    static gboolean OnGuardTestDone(gpointer data);
    static void OnScheme(WebKitURISchemeRequest* request, gpointer data);
    static void OnScriptMessage(WebKitUserContentManager* manager, JSCValue* value,
                                gpointer data);
    static gboolean OnDecidePolicy(WebKitWebView* view, WebKitPolicyDecision* decision,
                                   WebKitPolicyDecisionType type, gpointer data);
    static GtkWidget* OnCreateWebView(WebKitWebView* view, WebKitNavigationAction* action,
                                      gpointer data);
    static gboolean OnPermissionRequest(WebKitWebView* view, WebKitPermissionRequest* request,
                                        gpointer data);
    static void OnDownloadStarted(WebKitNetworkSession* session, WebKitDownload* download,
                                  gpointer data);
    static gboolean OnContextMenu(WebKitWebView* view, WebKitContextMenu* menu,
                                  WebKitHitTestResult* hitTest, gpointer data);
    static void OnLoadChanged(WebKitWebView* view, WebKitLoadEvent event, gpointer data);
    static void OnSmokeProbeFinished(GObject* source, GAsyncResult* result, gpointer data);
    static void OnOpenDialogFinished(GObject* source, GAsyncResult* result, gpointer data);
    static void OnSnapshotFinished(GObject* source, GAsyncResult* result, gpointer data);
    static gboolean OnScreenshotDelay(gpointer data);
    static gboolean OnSmokeVerdict(gpointer data);
    static gboolean OnSmokeTimeout(gpointer data);
    static gboolean OnExitAfterRender(gpointer data);
    static void OnSystemThemeChanged(GObject* object, GParamSpec* spec, gpointer data);
    static gboolean OnDrop(GtkDropTarget* target, const GValue* value, double x, double y,
                           gpointer data);

    GtkApplication* application_ = nullptr;
    GtkWidget* window_ = nullptr;
    GtkCssProvider* windowCss_ = nullptr;
    WebKitWebView* webView_ = nullptr;
    WebKitWebContext* webContext_ = nullptr;
    WebKitNetworkSession* networkSession_ = nullptr;
    WebKitUserContentManager* contentManager_ = nullptr;
    // The request guard's folder, and the app requests held until the guard
    // has said that it runs.
    std::filesystem::path guardDirectory_;
    std::vector<WebKitURISchemeRequest*> heldRequests_;
    bool guardReady_ = false;
    bool guardFailed_ = false;
    guint guardTimeout_ = 0;
    guint guardTestTimer_ = 0;

    std::filesystem::path assetRoot_;
    std::vector<std::filesystem::path> pendingPaths_;
    core::Library library_;

    settings::Theme theme_ = settings::Theme::System;
    settings::ReadingOptions reading_;
    // Remembered places (docs/SPEC.md section 7). A test run keeps them only
    // in LEANBOOK_TEST_DATA_DIR, and none without it.
    core::PlaceStore places_;
    std::filesystem::path placesPath_;
    // Bookmarks, in a file of their own beside the places. A file that is
    // there but cannot be read is never written over.
    core::BookmarkStore bookmarks_;
    std::filesystem::path bookmarksPath_;
    bool bookmarksReadable_ = true;
    // Test runs only: the reader's steps (LEANBOOK_TEST_ACTIONS), and a file
    // to drop on the window once the first page shows (LEANBOOK_TEST_DROP).
    std::string testActions_;
    std::string testDrop_;
    settings::Language language_ = settings::Language::System;
    std::string systemLanguage_;

    HostOptions options_;
    int* exitCode_ = nullptr;
    bool readerReady_ = false;
    bool firstRenderSeen_ = false;
    bool smokeComplete_ = false;
    bool smokeProbeStarted_ = false;
    guint smokeTimeout_ = 0;
    guint exitTimer_ = 0;
    guint screenshotTimer_ = 0;
    bool screenshotTaken_ = false;
    bool dialogOpen_ = false;
    std::string smokeProbe_;
    std::uint64_t refusedRequests_ = 0;
};

}  // namespace leanbook::linux_host
