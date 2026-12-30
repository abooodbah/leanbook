#pragma once

#include <windows.h>
#include <wrl.h>

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "WebView2.h"
#include "core/Library.h"
#include "core/Bookmarks.h"
#include "core/HostJson.h"
#include "core/Places.h"
#include "core/ReaderSettings.h"

namespace leanbook::windows_host {

struct LaunchOptions {
    bool smokeTest = false;
    // Any test hook: settings are neither read nor saved.
    bool testHook = false;
    std::optional<unsigned> exitAfterRenderMs;
    std::wstring screenshotPath;
    std::vector<std::wstring> paths;
};

// The one LeanBook window: Win32 around a WebView2 that shows the reader page.
class LeanBookApp final {
public:
    static constexpr wchar_t kWindowClassName[] = L"LeanBook.Reader.Window";
    // WM_COPYDATA tag of the paths a later launch hands to the running window.
    static constexpr ULONG_PTR kOpenBooksCopyData = 0x4C424F50;  // "LBOP"
    static constexpr std::size_t kMaximumForwardedPaths = 64;

    explicit LeanBookApp(LaunchOptions options);
    LeanBookApp(const LeanBookApp&) = delete;
    LeanBookApp& operator=(const LeanBookApp&) = delete;

    int Run(HINSTANCE instance, int showCommand);

private:
    static LRESULT CALLBACK WindowProcedure(HWND window, UINT message, WPARAM wParam,
                                            LPARAM lParam);
    LRESULT HandleWindowMessage(UINT message, WPARAM wParam, LPARAM lParam);
    bool CreateMainWindow(int showCommand);

    void StartWebView(bool onRecoveryFolder);
    HRESULT CreateController();
    void WebViewStartFailed();
    void ConfigureWebView();
    void ResizeWebView();
    void NavigateToReader();

    void HandleRequest(ICoreWebView2WebResourceRequestedEventArgs* arguments);
    void HandleWebMessage(ICoreWebView2WebMessageReceivedEventArgs* arguments);
    void RefuseRequest(std::string_view url);
    bool ReceiveOpenRequest(const COPYDATASTRUCT* data);
    void OpenBooks(const std::vector<std::wstring>& paths);
    void OpenBook(const std::wstring& path);
    void ChooseBooks();
    void OpenExternal(std::string_view url);

    void PostJson(const std::string& json);
    void SendHost();
    void SendTheme();
    void SendReading();
    void SendEmpty();
    void LoadPlaces();
    void SavePlaces() const;
    void LoadBookmarks();
    bool SaveBookmarks(const std::string& text);
    void ChangeBookmark(core::BookmarkChange change, const host_json::Object& message);
    void ClearBookmarks();
    void OpenDroppedFile(const std::wstring& path);
    void TestDrop();
    void SendStatus(std::string_view message, std::string_view tone);

    void LoadSettings();
    void SaveSettings() const;
    const char* InterfaceLanguage() const;
    // A host string in the interface language (core/HostText.h).
    std::string Say(std::string_view key) const;
    void ApplyWindowTheme();
    settings::Rgb WindowCanvas() const;

    void StartSmokeProbe();
    void FinishSmokeProbe();
    void CompleteSmoke(bool success, const std::string& detail);
    void TakeScreenshot();
    void Fail(const std::string& message);

    LaunchOptions options_;
    HINSTANCE instance_ = nullptr;
    HWND window_ = nullptr;
    std::wstring assetDirectory_;
    Microsoft::WRL::ComPtr<ICoreWebView2Environment> environment_;
    Microsoft::WRL::ComPtr<ICoreWebView2Controller> controller_;
    Microsoft::WRL::ComPtr<ICoreWebView2> webView_;
    bool startOnRecoveryFolder_ = false;
    bool webViewStarted_ = false;
    bool webViewRefused_ = false;  // refused before the window was made

    settings::Theme theme_ = settings::Theme::System;
    settings::ReadingOptions reading_;
    // Remembered places (docs/SPEC.md section 7). A test run keeps them only
    // in LEANBOOK_TEST_DATA_DIR, and none without it.
    core::PlaceStore places_;
    std::wstring placesPath_;
    // Bookmarks, in a file of their own beside the places. A file that is
    // there but cannot be read is never written over.
    core::BookmarkStore bookmarks_;
    std::wstring bookmarksPath_;
    bool bookmarksReadable_ = true;
    // Test runs only: the reader's steps (LEANBOOK_TEST_ACTIONS), and a file
    // to drop on the window once the first page shows (LEANBOOK_TEST_DROP).
    std::string testActions_;
    std::wstring testDrop_;
    settings::Language language_ = settings::Language::System;
    std::string systemLanguage_;
    std::vector<std::wstring> pendingPaths_;
    core::Library library_;

    bool readerReady_ = false;
    bool firstRenderSeen_ = false;
    bool smokeComplete_ = false;
    bool smokeProbeStarted_ = false;
    bool screenshotTaken_ = false;
    bool dialogOpen_ = false;
    std::string smokeProbe_;
    int exitCode_ = 0;
    std::uint64_t refusedRequests_ = 0;
};

}  // namespace leanbook::windows_host
