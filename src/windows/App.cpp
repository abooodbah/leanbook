#include "App.h"

#include <dwmapi.h>
#include <shellapi.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <shobjidl.h>

#include <algorithm>
#include <filesystem>
#include <utility>

#include "Platform.h"
#include "WebViewStart.h"
#include "WebView2EnvironmentOptions.h"
#include "core/HostJson.h"
#include "core/HostRules.h"
#include "core/Json.h"
#include "leanbook-version.h"
#include "resource.h"

using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;
using Microsoft::WRL::Make;

namespace leanbook::windows_host {
namespace {

constexpr std::string_view kOrigin = host_rules::kWindowsOrigin;
constexpr wchar_t kSettingsKey[] = L"Software\\LeanBook";
constexpr ULONGLONG kMaximumAssetBytes = 16ull * 1024ull * 1024ull;

constexpr UINT_PTR kSmokeTimer = 1;
constexpr UINT_PTR kExitAfterRenderTimer = 2;
constexpr UINT_PTR kWebViewStartTimer = 3;
constexpr UINT kSmokeTimeoutMs = 60000;

// A static reader needs no GPU rasterization, and the network service can
// run in the browser process because the host answers every request itself.
// Every LeanBook process on one profile folder must use the same arguments.
constexpr wchar_t kBrowserArguments[] =
    L"--disable-background-networking --disable-component-update "
    L"--disable-sync --no-first-run --disk-cache-size=1048576 "
    L"--media-cache-size=1048576 --disable-gpu --disable-software-rasterizer "
    L"--enable-features=NetworkServiceInProcess2";

bool StartsWithInsensitive(std::wstring_view value, std::wstring_view prefix) {
    return value.size() >= prefix.size() &&
           CompareStringOrdinal(value.data(), static_cast<int>(prefix.size()), prefix.data(),
                                static_cast<int>(prefix.size()), TRUE) == CSTR_EQUAL;
}

bool SystemUsesDarkApps() {
    DWORD value = 1;
    DWORD size = sizeof(value);
    if (RegGetValueW(HKEY_CURRENT_USER,
                     L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
                     L"AppsUseLightTheme", RRF_RT_REG_DWORD, nullptr, &value,
                     &size) != ERROR_SUCCESS) {
        return false;
    }
    return value == 0;
}

std::wstring TakeString(LPWSTR raw) {
    std::wstring value = raw == nullptr ? L"" : raw;
    CoTaskMemFree(raw);
    return value;
}

// The context menu keeps only copying and selecting.
bool IsAllowedContextMenuItem(std::wstring_view name) {
    return name == L"copy" || name == L"selectAll" || name == L"cut" || name == L"paste";
}

void FilterContextMenu(ICoreWebView2ContextMenuItemCollection* items) {
    UINT32 count = 0;
    items->get_Count(&count);
    for (UINT32 index = count; index > 0; --index) {
        ComPtr<ICoreWebView2ContextMenuItem> item;
        if (FAILED(items->GetValueAtIndex(index - 1, &item))) {
            continue;
        }
        COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND kind = COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_COMMAND;
        item->get_Kind(&kind);
        LPWSTR rawName = nullptr;
        item->get_Name(&rawName);
        const std::wstring name = TakeString(rawName);
        if (kind == COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_SUBMENU ||
            (kind != COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_SEPARATOR &&
             !IsAllowedContextMenuItem(name))) {
            items->RemoveValueAtIndex(index - 1);
        }
    }
}

}  // namespace

LeanBookApp::LeanBookApp(LaunchOptions options) : options_(std::move(options)) {}

int LeanBookApp::Run(HINSTANCE instance, int showCommand) {
    instance_ = instance;
    LoadSettings();
    const std::wstring overridden = EnvironmentValue(L"LEANBOOK_ASSETS_DIR");
    assetDirectory_ = overridden.empty()
                          ? (std::filesystem::path(ExecutableDirectory()) / L"assets").wstring()
                          : overridden;

    const HRESULT comResult =
        CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
    const bool shouldUninitialize = SUCCEEDED(comResult);
    SetCurrentProcessExplicitAppUserModelID(L"LeanBook.Reader");

    if (!CreateMainWindow(showCommand)) {
        if (shouldUninitialize) {
            CoUninitialize();
        }
        return 1;
    }
    pendingPaths_ = std::move(options_.paths);
    if (options_.smokeTest) {
        SetTimer(window_, kSmokeTimer, kSmokeTimeoutMs, nullptr);
    }
    StartWebView(false);

    MSG message = {};
    while (GetMessageW(&message, nullptr, 0, 0) > 0) {
        TranslateMessage(&message);
        DispatchMessageW(&message);
    }
    if (shouldUninitialize) {
        CoUninitialize();
    }
    return options_.smokeTest ? exitCode_ : static_cast<int>(message.wParam);
}

bool LeanBookApp::CreateMainWindow(int showCommand) {
    const settings::Rgb canvas = WindowCanvas();
    WNDCLASSEXW windowClass = {};
    windowClass.cbSize = sizeof(windowClass);
    windowClass.lpfnWndProc = WindowProcedure;
    windowClass.hInstance = instance_;
    windowClass.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    windowClass.hIcon = LoadIconW(instance_, MAKEINTRESOURCEW(IDI_LEANBOOK));
    windowClass.hIconSm = static_cast<HICON>(
        LoadImageW(instance_, MAKEINTRESOURCEW(IDI_LEANBOOK), IMAGE_ICON,
                   GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON), LR_DEFAULTCOLOR));
    windowClass.hbrBackground = CreateSolidBrush(RGB(canvas.red, canvas.green, canvas.blue));
    windowClass.lpszClassName = kWindowClassName;
    if (!RegisterClassExW(&windowClass) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
        return false;
    }
    const UINT dpi = GetDpiForSystem();
    RECT bounds = {0, 0, MulDiv(1120, static_cast<int>(dpi), 96),
                   MulDiv(820, static_cast<int>(dpi), 96)};
    AdjustWindowRectExForDpi(&bounds, WS_OVERLAPPEDWINDOW, FALSE, 0, dpi);
    window_ = CreateWindowExW(0, kWindowClassName, L"LeanBook", WS_OVERLAPPEDWINDOW,
                              CW_USEDEFAULT, CW_USEDEFAULT, bounds.right - bounds.left,
                              bounds.bottom - bounds.top, nullptr, nullptr, instance_, this);
    if (window_ == nullptr) {
        return false;
    }
    ApplyWindowTheme();
    ShowWindow(window_, options_.smokeTest ? SW_SHOWNOACTIVATE : showCommand);
    UpdateWindow(window_);
    TraceTiming("window-visible");
    return true;
}

LRESULT CALLBACK LeanBookApp::WindowProcedure(HWND window, UINT message, WPARAM wParam,
                                              LPARAM lParam) {
    auto* app = reinterpret_cast<LeanBookApp*>(GetWindowLongPtrW(window, GWLP_USERDATA));
    if (message == WM_NCCREATE) {
        const auto* create = reinterpret_cast<CREATESTRUCTW*>(lParam);
        app = static_cast<LeanBookApp*>(create->lpCreateParams);
        app->window_ = window;
        SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(app));
    }
    return app == nullptr ? DefWindowProcW(window, message, wParam, lParam)
                          : app->HandleWindowMessage(message, wParam, lParam);
}

LRESULT LeanBookApp::HandleWindowMessage(UINT message, WPARAM wParam, LPARAM lParam) {
    switch (message) {
        case WM_SIZE:
            ResizeWebView();
            return 0;
        case WM_DPICHANGED: {
            const auto* suggested = reinterpret_cast<RECT*>(lParam);
            SetWindowPos(window_, nullptr, suggested->left, suggested->top,
                         suggested->right - suggested->left, suggested->bottom - suggested->top,
                         SWP_NOACTIVATE | SWP_NOZORDER);
            return 0;
        }
        case WM_GETMINMAXINFO: {
            auto* sizing = reinterpret_cast<MINMAXINFO*>(lParam);
            const UINT dpi = GetDpiForWindow(window_);
            sizing->ptMinTrackSize.x = MulDiv(640, static_cast<int>(dpi), 96);
            sizing->ptMinTrackSize.y = MulDiv(480, static_cast<int>(dpi), 96);
            return 0;
        }
        case WM_TIMER:
            if (wParam == kSmokeTimer) {
                CompleteSmoke(false, "timed out before the reader showed its page");
            } else if (wParam == kExitAfterRenderTimer) {
                KillTimer(window_, kExitAfterRenderTimer);
                DestroyWindow(window_);
            } else if (wParam == kWebViewStartTimer) {
                KillTimer(window_, kWebViewStartTimer);
                if (!webViewStarted_) {
                    WebViewStartFailed();
                }
            }
            return 0;
        case WM_COPYDATA:
            return ReceiveOpenRequest(reinterpret_cast<const COPYDATASTRUCT*>(lParam)) ? TRUE
                                                                                       : FALSE;
        case WM_SETTINGCHANGE:
            if (theme_ == settings::Theme::System) {
                ApplyWindowTheme();
                SendTheme();
            }
            return 0;
        case WM_ERASEBKGND:
            return 1;
        case WM_DESTROY:
            KillTimer(window_, kSmokeTimer);
            KillTimer(window_, kExitAfterRenderTimer);
            KillTimer(window_, kWebViewStartTimer);
            if (controller_ != nullptr) {
                controller_->Close();
            }
            PostQuitMessage(exitCode_);
            return 0;
        default:
            return DefWindowProcW(window_, message, wParam, lParam);
    }
}

// WebView2 -----------------------------------------------------------------------

// One user-data folder per user; every LeanBook process on it starts with the
// same options, as WebView2 requires. A start that fails or hangs is tried
// once more on a second folder inside the first (WebViewStart.h).
void LeanBookApp::StartWebView(bool onRecoveryFolder) {
    startOnRecoveryFolder_ = onRecoveryFolder;
    webViewStarted_ = false;
    const std::filesystem::path dataFolder =
        std::filesystem::path(LocalAppDataDirectory()) / L"LeanBook";
    const std::wstring userData = WebViewFolder(dataFolder.wstring(), onRecoveryFolder);
    std::error_code ignored;
    std::filesystem::create_directories(userData, ignored);

    auto environmentOptions = Make<CoreWebView2EnvironmentOptions>();
    environmentOptions->put_AdditionalBrowserArguments(kBrowserArguments);
    ComPtr<ICoreWebView2EnvironmentOptions5> options5;
    if (SUCCEEDED(environmentOptions.As(&options5))) {
        // Tracking prevention exists for third-party web content, which the
        // reader never loads.
        options5->put_EnableTrackingPrevention(FALSE);
    }
    if (!onRecoveryFolder) {
        SetTimer(window_, kWebViewStartTimer, kWebViewStartTimeoutMs, nullptr);
    }
    const bool recovery = onRecoveryFolder;
    const HRESULT started = CreateCoreWebView2EnvironmentWithOptions(
        nullptr, userData.c_str(), environmentOptions.Get(),
        Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [this, recovery](HRESULT result, ICoreWebView2Environment* environment) -> HRESULT {
                if (recovery != startOnRecoveryFolder_ || webViewStarted_) {
                    return S_OK;  // an abandoned start
                }
                if (FAILED(result) || environment == nullptr) {
                    WebViewStartFailed();
                    return S_OK;
                }
                environment_ = environment;
                return environment_->CreateCoreWebView2Controller(
                    window_,
                    Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                        [this, recovery](HRESULT controllerResult,
                                         ICoreWebView2Controller* controller) -> HRESULT {
                            if (recovery != startOnRecoveryFolder_ || webViewStarted_) {
                                if (controller != nullptr) {
                                    controller->Close();
                                }
                                return S_OK;
                            }
                            if (FAILED(controllerResult) || controller == nullptr) {
                                WebViewStartFailed();
                                return S_OK;
                            }
                            webViewStarted_ = true;
                            KillTimer(window_, kWebViewStartTimer);
                            controller_ = controller;
                            controller_->get_CoreWebView2(&webView_);
                            ConfigureWebView();
                            ResizeWebView();
                            NavigateToReader();
                            return S_OK;
                        })
                        .Get());
            })
            .Get());
    if (FAILED(started)) {
        WebViewStartFailed();
    }
}

void LeanBookApp::WebViewStartFailed() {
    KillTimer(window_, kWebViewStartTimer);
    if (NextWebViewStartStep(startOnRecoveryFolder_) == WebViewStartStep::RetryOnRecoveryFolder) {
        StartWebView(true);
        return;
    }
    Fail("LeanBook needs the Microsoft Edge WebView2 Runtime, and it could not start.");
}

void LeanBookApp::Fail(const std::string& message) {
    if (options_.smokeTest) {
        CompleteSmoke(false, message);
        return;
    }
    MessageBoxW(window_, Utf8ToWide(message).c_str(), L"LeanBook", MB_OK | MB_ICONERROR);
}

void LeanBookApp::ResizeWebView() {
    if (controller_ == nullptr || window_ == nullptr) {
        return;
    }
    RECT bounds = {};
    GetClientRect(window_, &bounds);
    controller_->put_Bounds(bounds);
}

void LeanBookApp::ConfigureWebView() {
    ComPtr<ICoreWebView2Settings> settings;
    webView_->get_Settings(&settings);
    settings->put_IsScriptEnabled(TRUE);
    settings->put_IsWebMessageEnabled(TRUE);
    settings->put_AreDefaultScriptDialogsEnabled(FALSE);
    settings->put_IsStatusBarEnabled(FALSE);
    settings->put_AreDevToolsEnabled(FALSE);
    settings->put_IsZoomControlEnabled(FALSE);
    settings->put_IsBuiltInErrorPageEnabled(FALSE);
    ComPtr<ICoreWebView2Settings3> settings3;
    if (SUCCEEDED(settings.As(&settings3))) {
        settings3->put_AreBrowserAcceleratorKeysEnabled(FALSE);
    }
    ComPtr<ICoreWebView2Settings4> settings4;
    if (SUCCEEDED(settings.As(&settings4))) {
        settings4->put_IsPasswordAutosaveEnabled(FALSE);
        settings4->put_IsGeneralAutofillEnabled(FALSE);
    }
    ComPtr<ICoreWebView2Settings8> settings8;
    if (SUCCEEDED(settings.As(&settings8))) {
        settings8->put_IsReputationCheckingRequired(FALSE);
    }
    ComPtr<ICoreWebView2Controller2> controller2;
    if (SUCCEEDED(controller_.As(&controller2))) {
        const settings::Rgb canvas = WindowCanvas();
        controller2->put_DefaultBackgroundColor(
            COREWEBVIEW2_COLOR{255, canvas.red, canvas.green, canvas.blue});
    }

    EventRegistrationToken token = {};
    ComPtr<ICoreWebView2_11> webView11;
    if (SUCCEEDED(webView_.As(&webView11))) {
        settings->put_AreDefaultContextMenusEnabled(TRUE);
        webView11->add_ContextMenuRequested(
            Callback<ICoreWebView2ContextMenuRequestedEventHandler>(
                [](ICoreWebView2*, ICoreWebView2ContextMenuRequestedEventArgs* arguments)
                    -> HRESULT {
                    ComPtr<ICoreWebView2ContextMenuItemCollection> items;
                    if (SUCCEEDED(arguments->get_MenuItems(&items))) {
                        FilterContextMenu(items.Get());
                    }
                    return S_OK;
                })
                .Get(),
            &token);
    } else {
        settings->put_AreDefaultContextMenusEnabled(FALSE);
    }

    if (options_.smokeTest) {
        // The smoke check counts Content Security Policy violations from the
        // first script onwards.
        webView_->AddScriptToExecuteOnDocumentCreated(
            L"window.__leanbookCspViolations = 0;"
            L"document.addEventListener('securitypolicyviolation', function () {"
            L"  window.__leanbookCspViolations += 1; });",
            nullptr);
    }

    webView_->add_WebMessageReceived(
        Callback<ICoreWebView2WebMessageReceivedEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* arguments)
                -> HRESULT {
                HandleWebMessage(arguments);
                return S_OK;
            })
            .Get(),
        &token);

    // Only the reader page itself loads in the top frame.
    webView_->add_NavigationStarting(
        Callback<ICoreWebView2NavigationStartingEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* arguments)
                -> HRESULT {
                LPWSTR rawUri = nullptr;
                arguments->get_Uri(&rawUri);
                const std::string uri = WideToUtf8(TakeString(rawUri));
                if (!host_rules::IsAllowedNavigation(uri, kOrigin)) {
                    arguments->put_Cancel(TRUE);
                    RefuseRequest(uri);
                }
                return S_OK;
            })
            .Get(),
        &token);
    webView_->add_FrameNavigationStarting(
        Callback<ICoreWebView2NavigationStartingEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* arguments)
                -> HRESULT {
                LPWSTR rawUri = nullptr;
                arguments->get_Uri(&rawUri);
                const std::string uri = WideToUtf8(TakeString(rawUri));
                if (!host_rules::IsAllowedNavigation(uri, kOrigin)) {
                    arguments->put_Cancel(TRUE);
                    RefuseRequest(uri);
                }
                return S_OK;
            })
            .Get(),
        &token);
    webView_->add_NavigationCompleted(
        Callback<ICoreWebView2NavigationCompletedEventHandler>(
            [](ICoreWebView2*, ICoreWebView2NavigationCompletedEventArgs*) -> HRESULT {
                TraceTiming("webview-ready");
                return S_OK;
            })
            .Get(),
        &token);
    webView_->add_NewWindowRequested(
        Callback<ICoreWebView2NewWindowRequestedEventHandler>(
            [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* arguments) -> HRESULT {
                arguments->put_Handled(TRUE);
                return S_OK;
            })
            .Get(),
        &token);
    webView_->add_PermissionRequested(
        Callback<ICoreWebView2PermissionRequestedEventHandler>(
            [](ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs* arguments) -> HRESULT {
                arguments->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
                return S_OK;
            })
            .Get(),
        &token);
    ComPtr<ICoreWebView2_4> webView4;
    if (SUCCEEDED(webView_.As(&webView4))) {
        webView4->add_DownloadStarting(
            Callback<ICoreWebView2DownloadStartingEventHandler>(
                [](ICoreWebView2*, ICoreWebView2DownloadStartingEventArgs* arguments) -> HRESULT {
                    arguments->put_Cancel(TRUE);
                    return S_OK;
                })
                .Get(),
            &token);
    }

    // Every request is answered by the host (docs/SPEC.md section 3): the app
    // origin from the assets folder, anything else refused without touching
    // the network.
    webView_->AddWebResourceRequestedFilter(L"*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
    webView_->add_WebResourceRequested(
        Callback<ICoreWebView2WebResourceRequestedEventHandler>(
            [this](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* arguments)
                -> HRESULT {
                HandleRequest(arguments);
                return S_OK;
            })
            .Get(),
        &token);
}

void LeanBookApp::NavigateToReader() {
    if (webView_ == nullptr) {
        return;
    }
    readerReady_ = false;
    const std::string url = settings::ReaderUrl(std::string(kOrigin) + "reader.html", language_,
                                                systemLanguage_);
    webView_->Navigate(Utf8ToWide(url).c_str());
}

// Requests -----------------------------------------------------------------------

void LeanBookApp::RefuseRequest(std::string_view url) {
    ++refusedRequests_;
    if (options_.testHook) {
        WriteStandardOutput(host_rules::BlockedLine(url));
    }
}

void LeanBookApp::HandleRequest(ICoreWebView2WebResourceRequestedEventArgs* arguments) {
    if (environment_ == nullptr) {
        return;
    }
    ComPtr<ICoreWebView2WebResourceRequest> request;
    if (FAILED(arguments->get_Request(&request))) {
        return;
    }
    LPWSTR rawUri = nullptr;
    LPWSTR rawMethod = nullptr;
    request->get_Uri(&rawUri);
    request->get_Method(&rawMethod);
    const std::string uri = WideToUtf8(TakeString(rawUri));
    const bool isGet = TakeString(rawMethod) == L"GET";

    const std::wstring commonHeaders = L"X-Content-Type-Options: nosniff\r\nCache-Control: no-store";
    const auto respond = [this, arguments](IStream* content, int status, const wchar_t* reason,
                                           const std::wstring& headers) {
        ComPtr<ICoreWebView2WebResourceResponse> response;
        if (SUCCEEDED(environment_->CreateWebResourceResponse(content, status, reason,
                                                              headers.c_str(), &response))) {
            arguments->put_Response(response.Get());
        }
    };

    if (!host_rules::IsAppRequest(uri, kOrigin)) {
        RefuseRequest(uri);
        respond(nullptr, 403, L"Forbidden", commonHeaders);
        return;
    }
    const std::string asset = host_rules::AssetPath(uri, kOrigin);
    const char* contentType = asset.empty() ? nullptr : host_rules::AssetContentType(asset);
    if (!isGet || contentType == nullptr) {
        respond(nullptr, 404, L"Not Found", commonHeaders);
        return;
    }
    std::wstring candidate = assetDirectory_;
    if (!candidate.empty() && candidate.back() != L'\\') {
        candidate.push_back(L'\\');
    }
    for (const wchar_t character : Utf8ToWide(asset)) {
        candidate.push_back(character == L'/' ? L'\\' : character);
    }
    WIN32_FILE_ATTRIBUTE_DATA data = {};
    const bool regular =
        core::IsPathWithin(std::filesystem::path(assetDirectory_), std::filesystem::path(candidate)) &&
        GetFileAttributesExW(candidate.c_str(), GetFileExInfoStandard, &data) &&
        (data.dwFileAttributes & (FILE_ATTRIBUTE_DIRECTORY | FILE_ATTRIBUTE_REPARSE_POINT)) == 0 &&
        ((static_cast<ULONGLONG>(data.nFileSizeHigh) << 32) | data.nFileSizeLow) <=
            kMaximumAssetBytes;
    ComPtr<IStream> stream;
    if (!regular || FAILED(SHCreateStreamOnFileEx(candidate.c_str(),
                                                  STGM_READ | STGM_SHARE_DENY_WRITE,
                                                  FILE_ATTRIBUTE_NORMAL, FALSE, nullptr,
                                                  &stream))) {
        respond(nullptr, 404, L"Not Found", commonHeaders);
        return;
    }
    respond(stream.Get(), 200, L"OK",
            L"Content-Type: " + Utf8ToWide(contentType) + L"\r\n" + commonHeaders);
}

bool LeanBookApp::ReceiveOpenRequest(const COPYDATASTRUCT* data) {
    if (data == nullptr || data->dwData != kOpenBooksCopyData ||
        data->cbData % sizeof(wchar_t) != 0) {
        return false;
    }
    std::vector<std::wstring> paths;
    if (data->cbData > 0 && data->lpData != nullptr) {
        const std::wstring_view payload(static_cast<const wchar_t*>(data->lpData),
                                        data->cbData / sizeof(wchar_t));
        std::size_t start = 0;
        while (start < payload.size() && paths.size() < kMaximumForwardedPaths) {
            std::size_t end = payload.find(L'\0', start);
            if (end == std::wstring_view::npos) {
                end = payload.size();
            }
            if (end > start) {
                paths.emplace_back(payload.substr(start, end - start));
            }
            start = end + 1;
        }
    }
    if (IsIconic(window_)) {
        ShowWindow(window_, SW_RESTORE);
    }
    SetForegroundWindow(window_);
    OpenBooks(paths);
    return true;
}

void LeanBookApp::OpenBooks(const std::vector<std::wstring>& paths) {
    // Reading books arrives with the EPUB core and the reader (steps 2 and 3).
    pendingPaths_.insert(pendingPaths_.end(), paths.begin(), paths.end());
    if (readerReady_ && !paths.empty()) {
        SendStatus("This version of LeanBook cannot open books yet.", "warning");
    }
}

// Messages -----------------------------------------------------------------------

void LeanBookApp::HandleWebMessage(ICoreWebView2WebMessageReceivedEventArgs* arguments) {
    LPWSTR raw = nullptr;
    if (FAILED(arguments->TryGetWebMessageAsString(&raw))) {
        CoTaskMemFree(raw);
        return;
    }
    const std::string text = WideToUtf8(TakeString(raw));
    const std::optional<host_json::Object> parsed = host_json::ParseMessage(text);
    if (!parsed) {
        return;
    }
    const std::string type = host_json::GetString(*parsed, "type").value_or("");
    if (type == "ready") {
        readerReady_ = true;
        TraceTiming("reader-ready");
        SendHost();
        SendTheme();
        SendEmpty();
        if (!pendingPaths_.empty()) {
            SendStatus("This version of LeanBook cannot open books yet.", "warning");
        }
    } else if (type == "rendered") {
        if (!firstRenderSeen_) {
            firstRenderSeen_ = true;
            TraceTiming("rendered", "state=" + host_json::GetString(*parsed, "state").value_or(""));
            if (options_.exitAfterRenderMs) {
                SetTimer(window_, kExitAfterRenderTimer, *options_.exitAfterRenderMs, nullptr);
            }
        }
        if (options_.smokeTest) {
            StartSmokeProbe();
        }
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
            language_ = settings::ParseLanguage(name);
            SaveSettings();
            NavigateToReader();
        }
    } else if (type == "open") {
        SendStatus("This version of LeanBook cannot open books yet.", "warning");
    }
}

void LeanBookApp::PostJson(const std::string& json) {
    if (webView_ == nullptr || !readerReady_) {
        return;
    }
    const std::wstring wide = Utf8ToWide(json);
    if (!wide.empty()) {
        webView_->PostWebMessageAsJson(wide.c_str());
    }
}

void LeanBookApp::SendHost() {
    std::string json = "{\"type\":\"host\",\"platform\":\"windows\",\"version\":\"";
    json += LEANBOOK_VERSION_STRING;
    json += "\",\"language\":\"";
    json += settings::LanguageName(language_);
    json += "\",\"systemLanguage\":\"";
    core::AppendJsonString(json, systemLanguage_);
    json += "\"}";
    PostJson(json);
}

void LeanBookApp::SendTheme() {
    std::string json = "{\"type\":\"theme\",\"theme\":\"";
    json += settings::ThemeName(theme_);
    json += "\"}";
    PostJson(json);
}

void LeanBookApp::SendEmpty() {
    PostJson("{\"type\":\"empty\"}");
}

void LeanBookApp::SendStatus(std::string_view message, std::string_view tone) {
    std::string json = "{\"type\":\"status\",\"message\":\"";
    core::AppendJsonString(json, message);
    json += "\",\"tone\":\"";
    core::AppendJsonString(json, tone);
    json += "\"}";
    PostJson(json);
}

// Settings and theme -------------------------------------------------------------

void LeanBookApp::LoadSettings() {
    wchar_t locale[LOCALE_NAME_MAX_LENGTH] = {};
    if (LCIDToLocaleName(MAKELCID(GetUserDefaultUILanguage(), SORT_DEFAULT), locale,
                         LOCALE_NAME_MAX_LENGTH, 0) > 0) {
        systemLanguage_ = WideToUtf8(locale);
    }
    if (options_.testHook) {
        const std::wstring language = EnvironmentValue(L"LEANBOOK_TEST_LANGUAGE");
        if (!language.empty()) {
            language_ = settings::ParseLanguage(WideToUtf8(language));
        }
        return;
    }
    wchar_t value[16] = {};
    DWORD bytes = sizeof(value);
    if (RegGetValueW(HKEY_CURRENT_USER, kSettingsKey, L"Theme", RRF_RT_REG_SZ, nullptr, value,
                     &bytes) == ERROR_SUCCESS) {
        theme_ = settings::ParseTheme(WideToUtf8(value));
    }
    bytes = sizeof(value);
    if (RegGetValueW(HKEY_CURRENT_USER, kSettingsKey, L"Language", RRF_RT_REG_SZ, nullptr, value,
                     &bytes) == ERROR_SUCCESS) {
        language_ = settings::ParseLanguage(WideToUtf8(value));
    }
}

void LeanBookApp::SaveSettings() const {
    if (options_.testHook) {
        return;
    }
    HKEY key = nullptr;
    if (RegCreateKeyExW(HKEY_CURRENT_USER, kSettingsKey, 0, nullptr, 0, KEY_SET_VALUE, nullptr,
                        &key, nullptr) != ERROR_SUCCESS) {
        return;
    }
    const auto setString = [key](const wchar_t* name, const std::wstring& value) {
        RegSetValueExW(key, name, 0, REG_SZ, reinterpret_cast<const BYTE*>(value.c_str()),
                       static_cast<DWORD>((value.size() + 1) * sizeof(wchar_t)));
    };
    setString(L"Theme", Utf8ToWide(settings::ThemeName(theme_)));
    setString(L"Language", Utf8ToWide(settings::LanguageName(language_)));
    RegCloseKey(key);
}

const char* LeanBookApp::InterfaceLanguage() const {
    return settings::ResolveInterfaceLanguage(language_, systemLanguage_);
}

settings::Rgb LeanBookApp::WindowCanvas() const {
    return settings::ThemeCanvas(theme_, SystemUsesDarkApps());
}

void LeanBookApp::ApplyWindowTheme() {
    if (window_ == nullptr) {
        return;
    }
    const BOOL dark = settings::IsDarkTheme(theme_, SystemUsesDarkApps()) ? TRUE : FALSE;
    constexpr DWORD kImmersiveDarkMode = 20;
    if (FAILED(DwmSetWindowAttribute(window_, kImmersiveDarkMode, &dark, sizeof(dark)))) {
        constexpr DWORD kImmersiveDarkModeLegacy = 19;
        DwmSetWindowAttribute(window_, kImmersiveDarkModeLegacy, &dark, sizeof(dark));
    }
    ComPtr<ICoreWebView2Controller2> controller2;
    if (controller_ != nullptr && SUCCEEDED(controller_.As(&controller2))) {
        const settings::Rgb canvas = WindowCanvas();
        controller2->put_DefaultBackgroundColor(
            COREWEBVIEW2_COLOR{255, canvas.red, canvas.green, canvas.blue});
    }
}

// Test hooks ---------------------------------------------------------------------

void LeanBookApp::StartSmokeProbe() {
    if (smokeComplete_ || smokeProbeStarted_ || webView_ == nullptr) {
        return;
    }
    smokeProbeStarted_ = true;
    // The page shows what it should, no resource came from outside the app
    // origin, and the Content Security Policy reported nothing.
    static constexpr wchar_t kProbe[] = LR"JS(
(function () {
  var origin = location.protocol + "//" + location.host + "/";
  var root = document.documentElement;
  var offOrigin = performance.getEntriesByType("resource").filter(function (entry) {
    return entry.name.indexOf(origin) !== 0 && !/^(blob|data):/i.test(entry.name);
  }).length;
  var title = document.getElementById("stateTitle");
  return JSON.stringify({
    state: root.dataset.renderState || "",
    lang: root.lang,
    title: title && !title.hidden ? title.textContent.trim().length : 0,
    open: (document.getElementById("openButton") || {}).textContent || "",
    offOrigin: offOrigin,
    csp: window.__leanbookCspViolations || 0
  });
}())
)JS";
    webView_->ExecuteScript(
        kProbe, Callback<ICoreWebView2ExecuteScriptCompletedHandler>(
                    [this](HRESULT result, LPCWSTR resultJson) -> HRESULT {
                        if (FAILED(result) || resultJson == nullptr) {
                            CompleteSmoke(false, "the DOM probe failed");
                            return S_OK;
                        }
                        const std::string outer = WideToUtf8(resultJson);
                        const std::optional<host_json::Object> values =
                            host_json::ParseMessage(outer);
                        if (!values) {
                            CompleteSmoke(false, "the DOM probe returned " + outer);
                            return S_OK;
                        }
                        const bool success =
                            host_json::GetString(*values, "state").value_or("") == "empty" &&
                            host_json::GetString(*values, "lang").value_or("") ==
                                InterfaceLanguage() &&
                            host_json::GetUnsigned(*values, "title").value_or(0) > 0 &&
                            !host_json::GetString(*values, "open").value_or("").empty() &&
                            host_json::GetUnsigned(*values, "offOrigin").value_or(1) == 0 &&
                            host_json::GetUnsigned(*values, "csp").value_or(1) == 0 &&
                            refusedRequests_ == 0;
                        CompleteSmoke(success, outer + " refused=" +
                                                   std::to_string(refusedRequests_));
                        return S_OK;
                    })
                    .Get());
}

void LeanBookApp::CompleteSmoke(bool success, const std::string& detail) {
    if (!options_.smokeTest || smokeComplete_) {
        return;
    }
    smokeComplete_ = true;
    exitCode_ = success ? 0 : 1;
    WriteStandardError(std::string("LeanBook Windows smoke: ") + (success ? "PASS: " : "FAIL: ") +
                       detail + "\n");
    if (window_ != nullptr) {
        DestroyWindow(window_);
    } else {
        PostQuitMessage(exitCode_);
    }
}

}  // namespace leanbook::windows_host
