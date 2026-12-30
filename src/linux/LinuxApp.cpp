#include "LinuxApp.h"

#include <glib/gstdio.h>

#include <cstdio>
#include <fstream>
#include <iostream>
#include <iterator>
#include <utility>

#include "GuardMessages.h"
#include "Timing.h"
#include "core/HostJson.h"
#include "core/HostRules.h"
#include "core/HostText.h"
#include "core/Json.h"
#include "core/Links.h"
#include "core/SmokeProbe.h"

#ifndef LEANBOOK_VERSION
#define LEANBOOK_VERSION "0.0.0"
#endif
#ifndef LEANBOOK_INSTALL_ASSETS_DIR
#define LEANBOOK_INSTALL_ASSETS_DIR "/usr/share/leanbook/assets"
#endif

namespace leanbook::linux_host {
namespace {

constexpr char kScheme[] = "leanbook";
constexpr std::string_view kOrigin = host_rules::kLinuxOrigin;
constexpr char kMessageHandler[] = "leanbook";
constexpr gint64 kMaximumAssetBytes = 16 * 1024 * 1024;
constexpr guint kSmokeTimeoutSeconds = 30;

// Every request a page makes passes the request guard (RequestGuard.cpp),
// which WebKit loads from LeanBook's own folder: LEANBOOK_GUARD_DIRECTORY,
// set by the build, relative to the program. Nothing is served until the
// guard has said that it runs; if it has not within this many seconds, the
// window shows nothing and says why.
constexpr guint kGuardTimeoutSeconds = 15;
// The second barrier: any request that still tried the network would go to a
// proxy on a local port where nothing listens.
constexpr char kClosedProxy[] = "http://127.0.0.1:1";

std::filesystem::path SettingsPath() {
    return std::filesystem::path(g_get_user_config_dir()) / "leanbook" / "settings.ini";
}

// The remembered places: $XDG_STATE_HOME/leanbook/places.txt, with the
// bookmarks beside it in bookmarks.txt. A test run
// keeps them in LEANBOOK_TEST_DATA_DIR, or nowhere.
std::filesystem::path PlacesPath(bool testRun) {
    if (testRun) {
        const char* folder = g_getenv("LEANBOOK_TEST_DATA_DIR");
        return folder != nullptr && *folder != '\0' ? std::filesystem::path(folder) / "places.txt"
                                                     : std::filesystem::path();
    }
    return std::filesystem::path(g_get_user_state_dir()) / "leanbook" / "places.txt";
}

// Written whole each time: a small file, replaced in one step.
bool WriteWhole(const std::filesystem::path& path, const std::string& text) {
    std::error_code ignored;
    std::filesystem::create_directories(path.parent_path(), ignored);
    return g_file_set_contents(path.c_str(), text.data(), static_cast<gssize>(text.size()), nullptr) != FALSE;
}

void FinishResponse(WebKitURISchemeRequest* request, GBytes* body, guint status,
                    const char* contentType, const char* policy = nullptr) {
    GInputStream* stream = body == nullptr ? g_memory_input_stream_new()
                                           : g_memory_input_stream_new_from_bytes(body);
    const gint64 length = body == nullptr ? 0 : static_cast<gint64>(g_bytes_get_size(body));
    WebKitURISchemeResponse* response = webkit_uri_scheme_response_new(stream, length);
    g_object_unref(stream);
    webkit_uri_scheme_response_set_status(response, status, nullptr);
    SoupMessageHeaders* headers = soup_message_headers_new(SOUP_MESSAGE_HEADERS_RESPONSE);
    soup_message_headers_append(headers, "Cache-Control", "no-store");
    soup_message_headers_append(headers, "X-Content-Type-Options", "nosniff");
    if (policy != nullptr) {
        soup_message_headers_append(headers, "Content-Security-Policy", policy);
    }
    if (contentType != nullptr) {
        webkit_uri_scheme_response_set_content_type(response, contentType);
        // Headers replace the response's own type, so it is repeated here.
        soup_message_headers_append(headers, "Content-Type", contentType);
    }
    webkit_uri_scheme_response_set_http_headers(response, headers);
    webkit_uri_scheme_request_finish_with_response(request, response);
    g_object_unref(response);
}

void FinishNotFound(WebKitURISchemeRequest* request) {
    FinishResponse(request, nullptr, 404, "text/plain");
}

std::filesystem::path FindAssetRoot() {
    if (const char* overridden = g_getenv("LEANBOOK_ASSETS_DIR")) {
        return overridden;
    }
    // A build tree or an AppImage keeps the assets beside the program.
    std::error_code error;
    const auto self = std::filesystem::read_symlink("/proc/self/exe", error);
    if (!error) {
        const auto beside = self.parent_path() / "assets";
        if (std::filesystem::exists(beside / "reader.html", error)) {
            return beside;
        }
        const auto shared = self.parent_path().parent_path() / "share" / "leanbook" / "assets";
        if (std::filesystem::exists(shared / "reader.html", error)) {
            return shared;
        }
    }
    return LEANBOOK_INSTALL_ASSETS_DIR;
}

// The request guard's folder: fixed by the build relative to the program
// itself (/usr/bin/leanbook gives /usr/lib/leanbook/web-process-extension),
// never taken from the environment or searched for. Empty when the program
// cannot find itself.
std::filesystem::path FindGuardDirectory() {
    std::error_code error;
    const auto self = std::filesystem::read_symlink("/proc/self/exe", error);
    if (error || !self.is_absolute()) {
        return {};
    }
    return (self.parent_path() / LEANBOOK_GUARD_DIRECTORY).lexically_normal();
}

}  // namespace

LinuxApp* LinuxApp::Create(GtkApplication* application, const HostOptions& options,
                           int* exitCode) {
    auto* app = new LinuxApp(application, options, exitCode);
    app->Initialize();
    return app;
}

LinuxApp::LinuxApp(GtkApplication* application, const HostOptions& options, int* exitCode)
    : application_(application), options_(options), exitCode_(exitCode) {}

LinuxApp::~LinuxApp() {
    if (smokeTimeout_ != 0) {
        g_source_remove(smokeTimeout_);
    }
    if (exitTimer_ != 0) {
        g_source_remove(exitTimer_);
    }
    if (screenshotTimer_ != 0) {
        g_source_remove(screenshotTimer_);
    }
    if (guardTimeout_ != 0) {
        g_source_remove(guardTimeout_);
    }
    if (guardTestTimer_ != 0) {
        g_source_remove(guardTestTimer_);
    }
    for (WebKitURISchemeRequest* request : heldRequests_) {
        g_object_unref(request);
    }
    g_clear_object(&windowCss_);
    g_clear_object(&contentManager_);
    g_clear_object(&networkSession_);
    g_clear_object(&webContext_);
}

void LinuxApp::OnWindowFinalized(gpointer data, GObject*) {
    delete static_cast<LinuxApp*>(data);
}

void LinuxApp::Initialize() {
    LoadSettings();
    LoadPlaces();
    LoadBookmarks();
    assetRoot_ = FindAssetRoot();
    if (options_.testHook) {
        const char* actions = g_getenv("LEANBOOK_TEST_ACTIONS");
        // Steps for the reader in a smoke test, or before a screenshot.
        testActions_ = (options_.smokeTest || !options_.screenshotPath.empty()) && actions != nullptr ? actions : "";
        const char* drop = g_getenv("LEANBOOK_TEST_DROP");
        testDrop_ = drop != nullptr ? drop : "";
    }

    window_ = gtk_application_window_new(application_);
    g_object_weak_ref(G_OBJECT(window_), OnWindowFinalized, this);
    gtk_window_set_title(GTK_WINDOW(window_), "LeanBook");
    gtk_window_set_default_size(GTK_WINDOW(window_), 1120, 820);
    gtk_window_set_icon_name(GTK_WINDOW(window_), "io.github.abooodbah.leanbook");
    g_signal_connect(window_, "map", G_CALLBACK(OnWindowMapped), this);
    g_signal_connect(gtk_settings_get_default(), "notify::gtk-application-prefer-dark-theme",
                     G_CALLBACK(OnSystemThemeChanged), this);

    // Dropped books open as tabs. The capture phase sees the drop before the
    // web view, which would otherwise try to load the file.
    GtkDropTarget* drop = gtk_drop_target_new(GDK_TYPE_FILE_LIST, GDK_ACTION_COPY);
    gtk_event_controller_set_propagation_phase(GTK_EVENT_CONTROLLER(drop), GTK_PHASE_CAPTURE);
    g_signal_connect(drop, "drop", G_CALLBACK(OnDrop), this);
    gtk_widget_add_controller(window_, GTK_EVENT_CONTROLLER(drop));

    // The window shows before the web view exists, with the theme's
    // background, so starting WebKit does not delay the first frame.
    ApplyWindowTheme();
    gtk_window_present(GTK_WINDOW(window_));

    if (options_.smokeTest) {
        smokeTimeout_ = g_timeout_add_seconds(kSmokeTimeoutSeconds, OnSmokeTimeout, this);
    }

    // Without the request guard nothing loads: the barrier it gives is part
    // of the promise that nothing is fetched.
    guardDirectory_ = FindGuardDirectory();
    std::error_code error;
    if (guardDirectory_.empty() ||
        !std::filesystem::is_regular_file(guardDirectory_ / kGuardModuleName, error)) {
        GuardFailed("the request guard is missing");
        return;  // the window may be gone
    }
    StartWebView();
    guardTimeout_ = g_timeout_add_seconds(kGuardTimeoutSeconds, OnGuardTimeout, this);
    if (options_.guardTestPort) {
        LoadGuardTest();
        return;
    }
    NavigateToReader();
}

void LinuxApp::OnWindowMapped(GtkWidget*, gpointer) {
    TraceTiming("window-visible");
}

void LinuxApp::StartWebView() {
    webContext_ = webkit_web_context_new();
    // Set before any web process starts, so every one loads the guard.
    webkit_web_context_set_web_process_extensions_directory(webContext_, guardDirectory_.c_str());
    g_signal_connect(webContext_, "user-message-received", G_CALLBACK(OnContextMessage), this);
    webkit_web_context_set_cache_model(webContext_, WEBKIT_CACHE_MODEL_DOCUMENT_VIEWER);
    webkit_web_context_register_uri_scheme(webContext_, kScheme, OnScheme, this, nullptr);
    WebKitSecurityManager* security = webkit_web_context_get_security_manager(webContext_);
    webkit_security_manager_register_uri_scheme_as_secure(security, kScheme);

    networkSession_ = webkit_network_session_new_ephemeral();
    WebKitNetworkProxySettings* proxy = webkit_network_proxy_settings_new(kClosedProxy, nullptr);
    webkit_network_session_set_proxy_settings(networkSession_, WEBKIT_NETWORK_PROXY_MODE_CUSTOM,
                                              proxy);
    webkit_network_proxy_settings_free(proxy);
    g_signal_connect(networkSession_, "download-started", G_CALLBACK(OnDownloadStarted), this);

    contentManager_ = webkit_user_content_manager_new();
    g_signal_connect(contentManager_, "script-message-received::leanbook",
                     G_CALLBACK(OnScriptMessage), this);
    webkit_user_content_manager_register_script_message_handler(contentManager_,
                                                                kMessageHandler, nullptr);
    if (options_.smokeTest) {
        // The smoke check counts Content Security Policy violations from the
        // first script onwards.
        WebKitUserScript* probe = webkit_user_script_new(
            "window.__leanbookCspViolations = 0;"
            "document.addEventListener('securitypolicyviolation', function () {"
            "  window.__leanbookCspViolations += 1; });",
            WEBKIT_USER_CONTENT_INJECT_TOP_FRAME, WEBKIT_USER_SCRIPT_INJECT_AT_DOCUMENT_START,
            nullptr, nullptr);
        webkit_user_content_manager_add_script(contentManager_, probe);
        webkit_user_script_unref(probe);
    }

    WebKitSettings* settings = webkit_settings_new();
    webkit_settings_set_enable_javascript(settings, TRUE);
    webkit_settings_set_enable_developer_extras(settings, FALSE);
    webkit_settings_set_javascript_can_open_windows_automatically(settings, FALSE);
    webkit_settings_set_allow_file_access_from_file_urls(settings, FALSE);
    webkit_settings_set_allow_universal_access_from_file_urls(settings, FALSE);
    webkit_settings_set_enable_html5_local_storage(settings, FALSE);
    webkit_settings_set_enable_html5_database(settings, FALSE);
    webkit_settings_set_enable_page_cache(settings, FALSE);
    webkit_settings_set_enable_webgl(settings, FALSE);
    webkit_settings_set_enable_webaudio(settings, FALSE);
    webkit_settings_set_enable_media(settings, FALSE);
    webkit_settings_set_enable_write_console_messages_to_stdout(settings, options_.smokeTest);

    webView_ = WEBKIT_WEB_VIEW(g_object_new(WEBKIT_TYPE_WEB_VIEW, "web-context", webContext_,
                                            "network-session", networkSession_,
                                            "user-content-manager", contentManager_,
                                            "settings", settings, nullptr));
    g_object_unref(settings);
    ConfigureWebView();
    ApplyWindowTheme();
    gtk_window_set_child(GTK_WINDOW(window_), GTK_WIDGET(webView_));
    gtk_widget_grab_focus(GTK_WIDGET(webView_));
}

void LinuxApp::ConfigureWebView() {
    g_signal_connect(webView_, "decide-policy", G_CALLBACK(OnDecidePolicy), this);
    g_signal_connect(webView_, "create", G_CALLBACK(OnCreateWebView), this);
    g_signal_connect(webView_, "permission-request", G_CALLBACK(OnPermissionRequest), this);
    g_signal_connect(webView_, "context-menu", G_CALLBACK(OnContextMenu), this);
    g_signal_connect(webView_, "load-changed", G_CALLBACK(OnLoadChanged), this);
    g_signal_connect(webView_, "user-message-received", G_CALLBACK(OnViewMessage), this);
}

void LinuxApp::NavigateToReader() {
    readerReady_ = false;
    const std::string url = settings::ReaderUrl(std::string(kOrigin) + "reader.html",
                                                language_, systemLanguage_);
    webkit_web_view_load_uri(webView_, url.c_str());
}

void LinuxApp::Present() {
    if (window_ != nullptr) {
        gtk_window_present(GTK_WINDOW(window_));
    }
}

void LinuxApp::OpenPaths(const std::vector<std::filesystem::path>& paths) {
    // Books named before the reader runs wait for it.
    if (!readerReady_) {
        pendingPaths_.insert(pendingPaths_.end(), paths.begin(), paths.end());
        return;
    }
    for (const std::filesystem::path& path : paths) {
        OpenBook(path);
    }
}

void LinuxApp::OpenBook(const std::filesystem::path& path) {
    gchar* display = g_filename_display_basename(path.c_str());
    const std::string name = display != nullptr ? display : "";
    g_free(display);
    PostJson(library_.Open(core::FileSource::Open(path), name, &places_, &bookmarks_));
}

gboolean LinuxApp::OnDrop(GtkDropTarget*, const GValue* value, double, double, gpointer data) {
    if (!G_VALUE_HOLDS(value, GDK_TYPE_FILE_LIST)) {
        return FALSE;
    }
    auto* list = static_cast<GdkFileList*>(g_value_get_boxed(value));
    GSList* files = gdk_file_list_get_files(list);
    const gboolean opened = static_cast<LinuxApp*>(data)->OpenDroppedFiles(files) ? TRUE : FALSE;
    g_slist_free(files);
    return opened;
}

// The books among dropped files open as tabs; anything else gets a word.
bool LinuxApp::OpenDroppedFiles(GSList* files) {
    std::vector<std::filesystem::path> paths;
    for (GSList* item = files; item != nullptr; item = item->next) {
        char* path = g_file_get_path(G_FILE(item->data));
        if (path != nullptr && host_rules::IsBookFileName(path)) {
            paths.emplace_back(path);
        }
        g_free(path);
    }
    if (paths.empty()) {
        SendStatus(Say("host.notBook"), "warning");
        return false;
    }
    OpenPaths(paths);
    return true;
}

// LEANBOOK_TEST_DROP: the file goes through the same steps as a real drop,
// once the first page shows.
void LinuxApp::TestDrop() {
    if (testDrop_.empty()) {
        return;
    }
    GFile* file = g_file_new_for_path(testDrop_.c_str());
    testDrop_.clear();
    GSList* files = g_slist_prepend(nullptr, file);
    OpenDroppedFiles(files);
    g_slist_free_full(files, g_object_unref);
}

void LinuxApp::ChooseBooks() {
    if (dialogOpen_ || window_ == nullptr) {
        return;
    }
    GtkFileDialog* dialog = gtk_file_dialog_new();
    gtk_file_dialog_set_title(dialog, Say("host.openTitle").c_str());
    gtk_file_dialog_set_modal(dialog, TRUE);
    GtkFileFilter* filter = gtk_file_filter_new();
    gtk_file_filter_set_name(filter, Say("host.epubFilter").c_str());
    gtk_file_filter_add_suffix(filter, "epub");
    gtk_file_filter_add_mime_type(filter, "application/epub+zip");
    GListStore* filters = g_list_store_new(GTK_TYPE_FILE_FILTER);
    g_list_store_append(filters, filter);
    gtk_file_dialog_set_filters(dialog, G_LIST_MODEL(filters));
    gtk_file_dialog_set_default_filter(dialog, filter);
    g_object_unref(filters);
    g_object_unref(filter);
    dialogOpen_ = true;
    gtk_file_dialog_open_multiple(dialog, GTK_WINDOW(window_), nullptr, OnOpenDialogFinished, this);
    g_object_unref(dialog);
}

void LinuxApp::OnOpenDialogFinished(GObject* source, GAsyncResult* result, gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    self->dialogOpen_ = false;
    GListModel* files = gtk_file_dialog_open_multiple_finish(GTK_FILE_DIALOG(source), result, nullptr);
    if (files == nullptr) {
        return;  // cancelled
    }
    std::vector<std::filesystem::path> paths;
    const guint count = g_list_model_get_n_items(files);
    for (guint index = 0; index < count; ++index) {
        auto* file = static_cast<GFile*>(g_list_model_get_item(files, index));
        if (char* path = g_file_get_path(file)) {
            paths.emplace_back(path);
            g_free(path);
        }
        g_object_unref(file);
    }
    g_object_unref(files);
    self->OpenPaths(paths);
}

// A web link from a book opens in the user's browser, and only after a click
// in the reader. In a test run it is printed instead.
void LinuxApp::OpenExternal(std::string_view url) {
    const std::optional<std::string> link = core::NormalizeExternalLink(url);
    if (!link) {
        return;
    }
    if (options_.testHook) {
        std::string line = "LEANBOOK_EXTERNAL " + *link + "\n";
        std::fwrite(line.data(), 1, line.size(), stdout);
        std::fflush(stdout);
        return;
    }
    GtkUriLauncher* launcher = gtk_uri_launcher_new(link->c_str());
    gtk_uri_launcher_launch(launcher, GTK_WINDOW(window_), nullptr, nullptr, nullptr);
    g_object_unref(launcher);
}

void LinuxApp::OnLoadChanged(WebKitWebView*, WebKitLoadEvent event, gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    if (event == WEBKIT_LOAD_FINISHED) {
        TraceTiming("webview-ready");
        if (self->options_.guardTestPort && self->guardTestTimer_ == 0) {
            // The page's requests have been made or stopped by now.
            self->guardTestTimer_ = g_timeout_add(1500, OnGuardTestDone, self);
        }
    }
}

// The request guard ---------------------------------------------------------------

gboolean LinuxApp::OnContextMessage(WebKitWebContext*, WebKitUserMessage* message, gpointer data) {
    if (g_strcmp0(webkit_user_message_get_name(message), kGuardReadyMessage) != 0) {
        return FALSE;
    }
    static_cast<LinuxApp*>(data)->GuardReady();
    return TRUE;
}

void LinuxApp::GuardReady() {
    if (guardReady_ || guardFailed_) {
        return;
    }
    guardReady_ = true;
    TraceTiming("guard-ready");
    if (guardTimeout_ != 0) {
        g_source_remove(guardTimeout_);
        guardTimeout_ = 0;
    }
    std::vector<WebKitURISchemeRequest*> held;
    held.swap(heldRequests_);
    for (WebKitURISchemeRequest* request : held) {
        HandleScheme(request);
        g_object_unref(request);
    }
}

gboolean LinuxApp::OnGuardTimeout(gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    self->guardTimeout_ = 0;
    self->GuardFailed("the request guard did not start");
    return G_SOURCE_REMOVE;
}

// No page is served without the guard. The window says so and stays empty.
void LinuxApp::GuardFailed(std::string_view detail) {
    guardFailed_ = true;
    std::vector<WebKitURISchemeRequest*> held;
    held.swap(heldRequests_);
    for (WebKitURISchemeRequest* request : held) {
        FinishNotFound(request);
        g_object_unref(request);
    }
    std::cerr << "LeanBook could not start its request guard: " << detail << '\n';
    if (options_.smokeTest) {
        CompleteSmoke(false, detail);
        return;
    }
    GtkAlertDialog* dialog = gtk_alert_dialog_new("%s", Say("host.guardTitle").c_str());
    gtk_alert_dialog_set_detail(dialog, Say("host.guardDetail").c_str());
    gtk_alert_dialog_show(dialog, GTK_WINDOW(window_));
    g_object_unref(dialog);
}

gboolean LinuxApp::OnViewMessage(WebKitWebView*, WebKitUserMessage* message, gpointer data) {
    if (g_strcmp0(webkit_user_message_get_name(message), kGuardBlockedMessage) != 0) {
        return FALSE;
    }
    GVariant* parameters = webkit_user_message_get_parameters(message);
    const char* url = parameters != nullptr && g_variant_is_of_type(parameters, G_VARIANT_TYPE_STRING)
                          ? g_variant_get_string(parameters, nullptr)
                          : "";
    static_cast<LinuxApp*>(data)->RefuseRequest(url);
    return TRUE;
}

// --guard-test=PORT: a page with no policy whose every request points at a
// local port. Each one must be stopped by the guard and printed.
void LinuxApp::LoadGuardTest() {
    const std::string base = "http://127.0.0.1:" + std::to_string(*options_.guardTestPort) + "/";
    const std::string html =
        "<!DOCTYPE html><html><head><link rel=\"stylesheet\" href=\"" + base + "guard.css\"></head>"
        "<body><img src=\"" + base + "guard.png\" alt=\"\"><script src=\"" + base +
        "guard.js\"></script><script>fetch(\"" + base +
        "guard-fetch\").catch(function () {});</script></body></html>";
    webkit_web_view_load_html(webView_, html.c_str(), "about:blank");
}

gboolean LinuxApp::OnGuardTestDone(gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    self->guardTestTimer_ = 0;
    const std::string line = "LEANBOOK_GUARD_TEST done ready=" +
                             std::string(self->guardReady_ ? "1" : "0") + "\n";
    std::fwrite(line.data(), 1, line.size(), stdout);
    std::fflush(stdout);
    gtk_window_destroy(GTK_WINDOW(self->window_));
    return G_SOURCE_REMOVE;
}

// Requests ---------------------------------------------------------------------

void LinuxApp::OnScheme(WebKitURISchemeRequest* request, gpointer data) {
    static_cast<LinuxApp*>(data)->HandleScheme(request);
}

void LinuxApp::HandleScheme(WebKitURISchemeRequest* request) {
    if (guardFailed_) {
        FinishNotFound(request);
        return;
    }
    if (!guardReady_) {
        // Held until the guard runs in the web process that asked.
        heldRequests_.push_back(WEBKIT_URI_SCHEME_REQUEST(g_object_ref(request)));
        return;
    }
    const std::string url = webkit_uri_scheme_request_get_uri(request);
    const char* method = webkit_uri_scheme_request_get_http_method(request);
    if (!host_rules::IsAppRequest(url, kOrigin) ||
        (method != nullptr && g_strcmp0(method, "GET") != 0)) {
        RefuseRequest(url);
        FinishNotFound(request);
        return;
    }
    const std::optional<std::string> path = host_rules::PathOnOrigin(url, kOrigin);
    if (path && host_rules::StartsWithIgnoringCase(*path, host_rules::kBookPrefix)) {
        ServeBookPart(request, *path);
        return;
    }
    const std::string asset = host_rules::AssetPath(url, kOrigin);
    if (asset.empty()) {
        FinishNotFound(request);
        return;
    }
    ServeAsset(request, asset);
}

void LinuxApp::ServeBookPart(WebKitURISchemeRequest* request, const std::string& path) {
    core::ServedPart served = library_.Serve(path);
    if (served.status != 200) {
        FinishResponse(request, nullptr, 404, "text/plain", core::kBookPartPolicy);
        return;
    }
    auto* body = new std::string(std::move(served.body));
    GBytes* bytes = g_bytes_new_with_free_func(body->data(), body->size(),
                                               [](gpointer data) { delete static_cast<std::string*>(data); },
                                               body);
    FinishResponse(request, bytes, 200, served.contentType.c_str(), core::kBookPartPolicy);
    g_bytes_unref(bytes);
}

void LinuxApp::ServeAsset(WebKitURISchemeRequest* request, const std::string& path) {
    const char* contentType = host_rules::AssetContentType(path);
    const std::filesystem::path candidate = assetRoot_ / path;
    std::error_code error;
    const bool regular = contentType != nullptr &&
                         std::filesystem::is_regular_file(candidate, error) &&
                         core::IsPathWithin(assetRoot_, candidate);
    if (!regular || std::filesystem::file_size(candidate, error) >
                        static_cast<std::uintmax_t>(kMaximumAssetBytes)) {
        FinishNotFound(request);
        return;
    }
    gchar* contents = nullptr;
    gsize length = 0;
    if (!g_file_get_contents(candidate.c_str(), &contents, &length, nullptr)) {
        FinishNotFound(request);
        return;
    }
    GBytes* body = g_bytes_new_take(contents, length);
    FinishResponse(request, body, 200, contentType);
    g_bytes_unref(body);
}

void LinuxApp::RefuseRequest(std::string_view url) {
    ++refusedRequests_;
    if (options_.testHook) {
        const std::string line = host_rules::BlockedLine(url);
        std::fwrite(line.data(), 1, line.size(), stdout);
        std::fflush(stdout);
    }
}

gboolean LinuxApp::OnDecidePolicy(WebKitWebView*, WebKitPolicyDecision* decision,
                                  WebKitPolicyDecisionType type, gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    switch (type) {
        case WEBKIT_POLICY_DECISION_TYPE_NAVIGATION_ACTION: {
            WebKitNavigationAction* action = webkit_navigation_policy_decision_get_navigation_action(
                WEBKIT_NAVIGATION_POLICY_DECISION(decision));
            WebKitURIRequest* request = webkit_navigation_action_get_request(action);
            const char* uri = webkit_uri_request_get_uri(request);
            const std::string url = uri == nullptr ? "" : uri;
            // Only the reader page itself; a frame starts at about:blank.
            if (host_rules::IsAllowedNavigation(url, kOrigin)) {
                webkit_policy_decision_use(decision);
            } else {
                self->RefuseRequest(url);
                webkit_policy_decision_ignore(decision);
            }
            return TRUE;
        }
        case WEBKIT_POLICY_DECISION_TYPE_NEW_WINDOW_ACTION:
            webkit_policy_decision_ignore(decision);
            return TRUE;
        case WEBKIT_POLICY_DECISION_TYPE_RESPONSE: {
            WebKitURIResponse* response =
                webkit_response_policy_decision_get_response(WEBKIT_RESPONSE_POLICY_DECISION(decision));
            const char* uri = webkit_uri_response_get_uri(response);
            const std::string url = uri == nullptr ? "" : uri;
            if (host_rules::IsAppRequest(url, kOrigin) || url == "about:blank") {
                webkit_policy_decision_use(decision);
            } else {
                self->RefuseRequest(url);
                webkit_policy_decision_ignore(decision);
            }
            return TRUE;
        }
        default:
            webkit_policy_decision_ignore(decision);
            return TRUE;
    }
}

GtkWidget* LinuxApp::OnCreateWebView(WebKitWebView*, WebKitNavigationAction*, gpointer) {
    return nullptr;
}

gboolean LinuxApp::OnPermissionRequest(WebKitWebView*, WebKitPermissionRequest* request,
                                       gpointer) {
    webkit_permission_request_deny(request);
    return TRUE;
}

void LinuxApp::OnDownloadStarted(WebKitNetworkSession*, WebKitDownload* download, gpointer) {
    webkit_download_cancel(download);
}

// The context menu keeps only copying and selecting.
gboolean LinuxApp::OnContextMenu(WebKitWebView*, WebKitContextMenu* menu, WebKitHitTestResult*,
                                 gpointer) {
    GList* items = g_list_copy(webkit_context_menu_get_items(menu));
    for (GList* node = items; node != nullptr; node = node->next) {
        auto* item = static_cast<WebKitContextMenuItem*>(node->data);
        const WebKitContextMenuAction action = webkit_context_menu_item_get_stock_action(item);
        if (action != WEBKIT_CONTEXT_MENU_ACTION_COPY &&
            action != WEBKIT_CONTEXT_MENU_ACTION_SELECT_ALL &&
            action != WEBKIT_CONTEXT_MENU_ACTION_CUT && action != WEBKIT_CONTEXT_MENU_ACTION_PASTE) {
            webkit_context_menu_remove(menu, item);
        }
    }
    g_list_free(items);
    return webkit_context_menu_get_n_items(menu) == 0 ? TRUE : FALSE;
}

// Messages ---------------------------------------------------------------------

void LinuxApp::OnScriptMessage(WebKitUserContentManager*, JSCValue* value, gpointer data) {
    static_cast<LinuxApp*>(data)->HandleMessage(value);
}

void LinuxApp::HandleMessage(JSCValue* message) {
    if (!jsc_value_is_string(message)) {
        return;
    }
    char* raw = jsc_value_to_string(message);
    const std::optional<host_json::Object> parsed = host_json::ParseMessage(raw == nullptr ? "" : raw);
    g_free(raw);
    if (!parsed) {
        return;
    }
    const std::string type = host_json::GetString(*parsed, "type").value_or("");
    if (type == "ready") {
        readerReady_ = true;
        TraceTiming("reader-ready");
        SendHost();
        SendTheme();
        SendReading();
        if (!testActions_.empty()) {
            std::string json = "{\"type\":\"testActions\",\"actions\":\"";
            core::AppendJsonString(json, testActions_);
            json += "\"}";
            PostJson(json);
        }
        if (pendingPaths_.empty()) {
            SendEmpty();
        } else {
            const std::vector<std::filesystem::path> paths = std::move(pendingPaths_);
            pendingPaths_.clear();
            OpenPaths(paths);
        }
    } else if (type == "rendered") {
        if (!firstRenderSeen_) {
            firstRenderSeen_ = true;
            TraceTiming("rendered", "state=" + host_json::GetString(*parsed, "state").value_or(""));
            if (options_.exitAfterRenderMs && exitTimer_ == 0) {
                exitTimer_ = g_timeout_add(*options_.exitAfterRenderMs, OnExitAfterRender, this);
            }
            if (!options_.screenshotPath.empty() && screenshotTimer_ == 0 && testActions_.empty()) {
                // Fonts and pictures settle within a moment of the first page.
                screenshotTimer_ = g_timeout_add(400, OnScreenshotDelay, this);
            }
        }
        TestDrop();
        // With test actions the page is checked once the reader has done them.
        if (options_.smokeTest && testActions_.empty()) {
            StartSmokeProbe();
        }
    } else if (type == "actionsDone") {
        if (options_.smokeTest) {
            StartSmokeProbe();
        }
        if (!options_.screenshotPath.empty() && screenshotTimer_ == 0) {
            screenshotTimer_ = g_timeout_add(400, OnScreenshotDelay, this);
        }
    } else if (type == "setReading") {
        if (settings::SetReadingOption(&reading_, host_json::GetString(*parsed, "name").value_or(""),
                                       host_json::GetString(*parsed, "value").value_or(""))) {
            SaveSettings();
        }
    } else if (type == "place") {
        const std::string key = host_json::GetString(*parsed, "key").value_or("");
        const std::string place = host_json::GetString(*parsed, "place").value_or("");
        const auto now = static_cast<std::uint64_t>(g_get_real_time() / G_USEC_PER_SEC);
        if (places_.Set(key, place, now)) {
            SavePlaces();
        }
    } else if (type == "clearPlaces") {
        places_.Clear();
        SavePlaces();
        PostJson("{\"type\":\"placesCleared\"}");
    } else if (type == "addBookmark") {
        ChangeBookmark(core::BookmarkChange::Add, *parsed);
    } else if (type == "removeBookmark") {
        ChangeBookmark(core::BookmarkChange::Remove, *parsed);
    } else if (type == "clearBookmarks") {
        ClearBookmarks();
    } else if (type == "chapter") {
        // A test run prints each chapter the reader shows and what chose it.
        const std::optional<unsigned> index = host_json::GetUnsigned(*parsed, "index");
        if (options_.testHook && index) {
            if (const std::optional<std::string> line = host_rules::ChapterLine(
                    *index, host_json::GetString(*parsed, "cause").value_or(""))) {
                std::fwrite(line->data(), 1, line->size(), stdout);
                std::fflush(stdout);
            }
        }
    } else if (type == "find") {
        // Find in a tab's book (src/core/Find.h). The core limits the query.
        const std::optional<unsigned> tab = host_json::GetUnsigned(*parsed, "tab");
        const std::optional<unsigned> id = host_json::GetUnsigned(*parsed, "id");
        const std::optional<std::string> query = host_json::GetString(*parsed, "query");
        if (tab && id && query) {
            PostJson(library_.Find(*tab, *query, *id));
        }
    } else if (type == "close") {
        if (const std::optional<unsigned> tab = host_json::GetUnsigned(*parsed, "tab")) {
            library_.Close(static_cast<unsigned>(*tab));
        }
    } else if (type == "activate") {
        if (const std::optional<unsigned> tab = host_json::GetUnsigned(*parsed, "tab")) {
            library_.Activate(static_cast<unsigned>(*tab));
        }
    } else if (type == "documentTitle") {
        const std::string title = host_json::GetString(*parsed, "title").value_or("");
        const std::string window = title.empty() ? "LeanBook" : title.substr(0, 200) + " - LeanBook";
        gtk_window_set_title(GTK_WINDOW(window_), window.c_str());
    } else if (type == "openExternal") {
        OpenExternal(host_json::GetString(*parsed, "url").value_or(""));
    } else if (type == "setTheme") {
        const std::string name = host_json::GetString(*parsed, "theme").value_or("");
        if (settings::IsThemeName(name)) {
            theme_ = settings::ParseTheme(name);
            ApplyWindowTheme();
            SaveSettings();
        }
    } else if (type == "setLanguage") {
        const std::string name = host_json::GetString(*parsed, "language").value_or("");
        if (settings::IsLanguageName(name)) {
            // The reader changes its own words in place, so open books stay
            // open; the host's own strings follow from now on.
            language_ = settings::ParseLanguage(name);
            SaveSettings();
        }
    } else if (type == "open") {
        ChooseBooks();
    }
}

void LinuxApp::PostJson(const std::string& json) {
    if (webView_ == nullptr || !readerReady_) {
        return;
    }
    // The JSON is an object literal, never a string the page evaluates.
    std::string script = "window.dispatchEvent(new CustomEvent(\"leanbook-message\",{detail:";
    script += json;
    script += "}));";
    webkit_web_view_evaluate_javascript(webView_, script.c_str(),
                                        static_cast<gssize>(script.size()), nullptr, nullptr,
                                        nullptr, nullptr, nullptr);
}

void LinuxApp::SendHost() {
    std::string json = "{\"type\":\"host\",\"platform\":\"linux\",\"version\":\"";
    core::AppendJsonString(json, LEANBOOK_VERSION);
    json += "\",\"language\":\"";
    json += settings::LanguageName(language_);
    json += "\",\"systemLanguage\":\"";
    core::AppendJsonString(json, systemLanguage_);
    json += "\"}";
    PostJson(json);
}

void LinuxApp::SendTheme() {
    std::string json = "{\"type\":\"theme\",\"theme\":\"";
    json += settings::ThemeName(theme_);
    json += "\"}";
    PostJson(json);
}

void LinuxApp::SendReading() {
    PostJson(settings::ReadingOptionsJson(reading_));
}

void LinuxApp::SendEmpty() {
    PostJson("{\"type\":\"empty\"}");
}

void LinuxApp::SendStatus(std::string_view message, std::string_view tone) {
    std::string json = "{\"type\":\"status\",\"message\":\"";
    core::AppendJsonString(json, message);
    json += "\",\"tone\":\"";
    core::AppendJsonString(json, tone);
    json += "\"}";
    PostJson(json);
}

// Settings and theme -------------------------------------------------------------

void LinuxApp::LoadSettings() {
    const char* const* names = g_get_language_names();
    systemLanguage_ = names != nullptr && names[0] != nullptr ? names[0] : "en";
    if (options_.testHook) {
        if (const char* language = g_getenv("LEANBOOK_TEST_LANGUAGE")) {
            language_ = settings::ParseLanguage(language);
        }
        if (const char* theme = g_getenv("LEANBOOK_TEST_THEME")) {
            theme_ = settings::ParseTheme(theme);
        }
        return;
    }
    // The reading options: each saved name, read only if its value is allowed.
    GKeyFile* file = g_key_file_new();
    if (g_key_file_load_from_file(file, SettingsPath().c_str(), G_KEY_FILE_NONE, nullptr)) {
        if (char* theme = g_key_file_get_string(file, "Reader", "Theme", nullptr)) {
            theme_ = settings::ParseTheme(theme);
            g_free(theme);
        }
        if (char* language = g_key_file_get_string(file, "Reader", "Language", nullptr)) {
            language_ = settings::ParseLanguage(language);
            g_free(language);
        }
        for (const settings::ReadingOptionName& option : settings::kReadingOptionNames) {
            if (char* value = g_key_file_get_string(file, "Reader", option.name, nullptr)) {
                settings::SetReadingOption(&reading_, option.name, value);
                g_free(value);
            }
        }
    }
    g_key_file_unref(file);
}

void LinuxApp::LoadPlaces() {
    placesPath_ = PlacesPath(options_.testHook);
    gchar* contents = nullptr;
    gsize length = 0;
    if (!placesPath_.empty() && g_file_get_contents(placesPath_.c_str(), &contents, &length, nullptr)) {
        places_.Load(std::string_view(contents, length));
    }
    g_free(contents);
}

void LinuxApp::SavePlaces() const {
    if (!placesPath_.empty()) {
        WriteWhole(placesPath_, places_.Serialize());
    }
}

void LinuxApp::LoadBookmarks() {
    if (placesPath_.empty()) {
        return;
    }
    bookmarksPath_ = placesPath_.parent_path() / "bookmarks.txt";
    gchar* contents = nullptr;
    gsize length = 0;
    GError* error = nullptr;
    if (g_file_get_contents(bookmarksPath_.c_str(), &contents, &length, &error)) {
        bookmarks_.Load(std::string_view(contents, length));
    } else {
        bookmarksReadable_ = g_error_matches(error, G_FILE_ERROR, G_FILE_ERROR_NOENT) != FALSE;
    }
    g_clear_error(&error);
    g_free(contents);
}

// A damaged file is kept as bookmarks-damaged.txt before the first write.
bool LinuxApp::SaveBookmarks(const std::string& text) {
    if (bookmarksPath_.empty()) {
        return true;  // a test run that keeps nothing
    }
    if (!bookmarksReadable_) {
        return false;
    }
    if (bookmarks_.Damaged()) {
        std::error_code error;
        std::filesystem::copy_file(bookmarksPath_, bookmarksPath_.parent_path() / "bookmarks-damaged.txt",
                                   std::filesystem::copy_options::overwrite_existing, error);
        if (error) {
            return false;
        }
    }
    if (!WriteWhole(bookmarksPath_, text)) {
        return false;
    }
    bookmarks_.ForgetDamage();
    return true;
}

void LinuxApp::ChangeBookmark(core::BookmarkChange change, const host_json::Object& message) {
    const std::string answer = core::ChangeBookmarks(
        bookmarks_, change, host_json::GetString(message, "key").value_or(""),
        host_json::GetString(message, "place").value_or(""), host_json::GetUnsigned(message, "permille").value_or(0),
        static_cast<std::uint64_t>(g_get_real_time() / G_USEC_PER_SEC),
        [this](const std::string& text) { return SaveBookmarks(text); });
    if (!answer.empty()) {
        PostJson(answer);
    }
}

// Every bookmark goes, with the copy of a damaged file.
void LinuxApp::ClearBookmarks() {
    const bool cleared = core::ClearBookmarks(bookmarks_, [this](const std::string& text) {
        if (bookmarksPath_.empty()) {
            return true;
        }
        std::error_code error;
        std::filesystem::remove(bookmarksPath_.parent_path() / "bookmarks-damaged.txt", error);
        return !error && WriteWhole(bookmarksPath_, text);
    });
    if (cleared) {
        bookmarks_.ForgetDamage();
        bookmarksReadable_ = true;
    }
    PostJson(cleared ? "{\"type\":\"bookmarksCleared\",\"ok\":true}" : "{\"type\":\"bookmarksCleared\",\"ok\":false}");
}

void LinuxApp::SaveSettings() const {
    if (options_.testHook) {
        return;
    }
    const std::filesystem::path path = SettingsPath();
    std::error_code ignored;
    std::filesystem::create_directories(path.parent_path(), ignored);
    GKeyFile* file = g_key_file_new();
    g_key_file_load_from_file(file, path.c_str(), G_KEY_FILE_KEEP_COMMENTS, nullptr);
    g_key_file_set_string(file, "Reader", "Theme", settings::ThemeName(theme_));
    g_key_file_set_string(file, "Reader", "Language", settings::LanguageName(language_));
    for (const settings::ReadingOptionName& option : settings::kReadingOptionNames) {
        g_key_file_set_string(file, "Reader", option.name, (reading_.*option.member).c_str());
    }
    g_key_file_save_to_file(file, path.c_str(), nullptr);
    g_key_file_unref(file);
}

const char* LinuxApp::InterfaceLanguage() const {
    return settings::ResolveInterfaceLanguage(language_, systemLanguage_);
}

std::string LinuxApp::Say(std::string_view key) const {
    return std::string(host_text::Text(InterfaceLanguage(), key));
}

bool LinuxApp::SystemPrefersDark() const {
    gboolean dark = FALSE;
    g_object_get(gtk_settings_get_default(), "gtk-application-prefer-dark-theme", &dark, nullptr);
    return dark == TRUE;
}

void LinuxApp::OnSystemThemeChanged(GObject*, GParamSpec*, gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    if (self->theme_ == settings::Theme::System) {
        self->ApplyWindowTheme();
    }
}

void LinuxApp::ApplyWindowTheme() {
    const settings::Rgb canvas = settings::ThemeCanvas(theme_, SystemPrefersDark());
    if (window_ != nullptr) {
        if (windowCss_ == nullptr) {
            windowCss_ = gtk_css_provider_new();
            gtk_style_context_add_provider_for_display(
                gtk_widget_get_display(window_), GTK_STYLE_PROVIDER(windowCss_),
                GTK_STYLE_PROVIDER_PRIORITY_APPLICATION);
        }
        char css[96];
        std::snprintf(css, sizeof(css), "window { background-color: #%02x%02x%02x; }",
                      canvas.red, canvas.green, canvas.blue);
        gtk_css_provider_load_from_string(windowCss_, css);
    }
    if (webView_ != nullptr) {
        GdkRGBA background = {canvas.red / 255.0f, canvas.green / 255.0f, canvas.blue / 255.0f,
                              1.0f};
        webkit_web_view_set_background_color(webView_, &background);
    }
}

// Test hooks ---------------------------------------------------------------------

gboolean LinuxApp::OnExitAfterRender(gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    self->exitTimer_ = 0;
    gtk_window_destroy(GTK_WINDOW(self->window_));
    return G_SOURCE_REMOVE;
}

gboolean LinuxApp::OnSmokeTimeout(gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    self->smokeTimeout_ = 0;
    self->CompleteSmoke(false, "timed out before the reader showed its page");
    return G_SOURCE_REMOVE;
}

void LinuxApp::StartSmokeProbe() {
    if (smokeComplete_ || smokeProbeStarted_ || webView_ == nullptr) {
        return;
    }
    smokeProbeStarted_ = true;
    const std::string probe = std::string("(function(){") + host_rules::kSmokeProbeScript + "}())";
    webkit_web_view_evaluate_javascript(webView_, probe.c_str(), static_cast<gssize>(probe.size()),
                                        nullptr, nullptr, nullptr, OnSmokeProbeFinished, this);
}

void LinuxApp::OnSmokeProbeFinished(GObject* source, GAsyncResult* result, gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    GError* error = nullptr;
    JSCValue* value = webkit_web_view_evaluate_javascript_finish(WEBKIT_WEB_VIEW(source), result,
                                                                 &error);
    if (value == nullptr || !jsc_value_is_string(value)) {
        self->CompleteSmoke(false, error != nullptr ? error->message : "the DOM probe failed");
        g_clear_error(&error);
        g_clear_object(&value);
        return;
    }
    char* raw = jsc_value_to_string(value);
    self->smokeProbe_ = raw == nullptr ? "" : raw;
    g_free(raw);
    g_object_unref(value);
    // Messages the probe caused (a clicked web link) arrive before the verdict.
    g_timeout_add(300, OnSmokeVerdict, self);
}

gboolean LinuxApp::OnSmokeVerdict(gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    const std::optional<host_json::Object> values = host_json::ParseMessage(self->smokeProbe_);
    const char* expected = g_getenv("LEANBOOK_SMOKE_EXPECT");
    const std::string expect = expected != nullptr ? expected : "";
    const bool success = values && host_rules::SmokeProbePasses(*values, expect, self->InterfaceLanguage(),
                                                                self->refusedRequests_);
    self->CompleteSmoke(success, self->smokeProbe_ + " refused=" + std::to_string(self->refusedRequests_));
    return G_SOURCE_REMOVE;
}

// Test hooks: a PNG of the web view ----------------------------------------------

gboolean LinuxApp::OnScreenshotDelay(gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    self->screenshotTimer_ = 0;
    self->TakeScreenshot();
    return G_SOURCE_REMOVE;
}

void LinuxApp::TakeScreenshot() {
    if (screenshotTaken_ || webView_ == nullptr) {
        return;
    }
    screenshotTaken_ = true;
    webkit_web_view_get_snapshot(webView_, WEBKIT_SNAPSHOT_REGION_VISIBLE, WEBKIT_SNAPSHOT_OPTIONS_NONE,
                                 nullptr, OnSnapshotFinished, this);
}

void LinuxApp::OnSnapshotFinished(GObject* source, GAsyncResult* result, gpointer data) {
    auto* self = static_cast<LinuxApp*>(data);
    GError* error = nullptr;
    GdkTexture* texture = webkit_web_view_get_snapshot_finish(WEBKIT_WEB_VIEW(source), result, &error);
    bool saved = false;
    if (texture != nullptr) {
        saved = gdk_texture_save_to_png(texture, self->options_.screenshotPath.c_str()) == TRUE;
        g_object_unref(texture);
    }
    std::cerr << "LeanBook screenshot: " << (saved ? "saved " : "FAILED ") << self->options_.screenshotPath;
    if (error != nullptr) {
        std::cerr << ": " << error->message;
        g_clear_error(&error);
    }
    std::cerr << '\n';
    *self->exitCode_ = saved ? 0 : 1;
    if (self->window_ != nullptr) {
        gtk_window_destroy(GTK_WINDOW(self->window_));
    }
}

void LinuxApp::CompleteSmoke(bool success, std::string_view detail) {
    if (!options_.smokeTest || smokeComplete_) {
        return;
    }
    smokeComplete_ = true;
    *exitCode_ = success ? 0 : 1;
    std::cerr << "LeanBook Linux smoke: " << (success ? "PASS: " : "FAIL: ") << detail << '\n';
    if (window_ != nullptr) {
        gtk_window_destroy(GTK_WINDOW(window_));
    }
}

}  // namespace leanbook::linux_host
