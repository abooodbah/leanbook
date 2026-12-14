#include <windows.h>
#include <shellapi.h>

#include <cstdint>
#include <string>
#include <vector>

#include "App.h"
#include "Platform.h"
#include "core/TestHooks.h"

using leanbook::windows_host::LaunchOptions;
using leanbook::windows_host::LeanBookApp;

namespace {

LaunchOptions ParseArguments() {
    LaunchOptions options;
    int count = 0;
    wchar_t** raw = CommandLineToArgvW(GetCommandLineW(), &count);
    if (raw == nullptr) {
        return options;
    }
    std::vector<std::string> arguments;
    for (int index = 1; index < count; ++index) {
        arguments.push_back(leanbook::windows_host::WideToUtf8(raw[index]));
    }
    LocalFree(raw);
    const leanbook::test_hooks::Arguments parsed = leanbook::test_hooks::ParseArguments(arguments);
    options.smokeTest = parsed.smokeTest;
    options.testHook = parsed.testHook;
    options.exitAfterRenderMs = parsed.exitAfterRenderMs;
    options.screenshotPath = leanbook::windows_host::Utf8ToWide(parsed.screenshotPath);
    if (parsed.traceTiming) {
        leanbook::windows_host::EnableTiming();
    }
    for (const std::string& path : parsed.paths) {
        options.paths.push_back(leanbook::windows_host::Utf8ToWide(path));
    }
    return options;
}

// A forwarded path is opened by a process with a different working directory,
// so relative arguments are resolved here first.
std::wstring FullPath(const std::wstring& path) {
    const DWORD required = GetFullPathNameW(path.c_str(), 0, nullptr, nullptr);
    if (required == 0) {
        return path;
    }
    std::wstring full(required, L'\0');
    const DWORD written = GetFullPathNameW(path.c_str(), required, full.data(), nullptr);
    if (written == 0 || written >= required) {
        return path;
    }
    full.resize(written);
    return full;
}

// One reader per executable path: an installed copy and a portable copy each
// keep their own window and never take each other's books.
std::wstring InstanceMutexName(std::wstring executable) {
    CharUpperBuffW(executable.data(), static_cast<DWORD>(executable.size()));
    std::uint64_t hash = 14695981039346656037ull;  // FNV-1a
    for (const wchar_t character : executable) {
        hash ^= static_cast<std::uint64_t>(character);
        hash *= 1099511628211ull;
    }
    static constexpr wchar_t kHex[] = L"0123456789abcdef";
    std::wstring name = L"Local\\LeanBook.Reader.";
    for (int shift = 60; shift >= 0; shift -= 4) {
        name.push_back(kHex[(hash >> shift) & 0xF]);
    }
    return name;
}

bool IsSameExecutable(DWORD processId, const std::wstring& executable) {
    HANDLE process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, processId);
    if (process == nullptr) {
        return false;
    }
    std::wstring image(32768, L'\0');
    DWORD length = static_cast<DWORD>(image.size());
    const BOOL queried = QueryFullProcessImageNameW(process, 0, image.data(), &length);
    CloseHandle(process);
    if (!queried) {
        return false;
    }
    image.resize(length);
    return CompareStringOrdinal(image.c_str(), static_cast<int>(image.size()),
                                executable.c_str(), static_cast<int>(executable.size()),
                                TRUE) == CSTR_EQUAL;
}

HWND FindRunningReader(const std::wstring& executable) {
    HWND window = nullptr;
    while ((window = FindWindowExW(nullptr, window, LeanBookApp::kWindowClassName, nullptr)) !=
           nullptr) {
        DWORD processId = 0;
        GetWindowThreadProcessId(window, &processId);
        if (processId != GetCurrentProcessId() && IsSameExecutable(processId, executable)) {
            return window;
        }
    }
    return nullptr;
}

bool SendPaths(HWND target, const std::wstring& payload) {
    COPYDATASTRUCT data = {};
    data.dwData = LeanBookApp::kOpenBooksCopyData;
    data.cbData = static_cast<DWORD>(payload.size() * sizeof(wchar_t));
    data.lpData = payload.empty() ? nullptr : const_cast<wchar_t*>(payload.data());
    DWORD_PTR accepted = FALSE;
    return SendMessageTimeoutW(target, WM_COPYDATA, 0, reinterpret_cast<LPARAM>(&data),
                               SMTO_ABORTIFHUNG, 5000, &accepted) != 0 &&
           accepted == TRUE;
}

// Hands the books to the running window. An empty list just brings that
// window forward.
bool ForwardBooks(HWND target, const std::vector<std::wstring>& books) {
    DWORD processId = 0;
    GetWindowThreadProcessId(target, &processId);
    // This process was started by the user, so it may pass on its right to
    // take the foreground; without it Windows would only flash the taskbar.
    AllowSetForegroundWindow(processId);
    if (books.empty()) {
        return SendPaths(target, {});
    }
    std::wstring payload;
    std::size_t inPayload = 0;
    for (const std::wstring& book : books) {
        payload += FullPath(book);
        payload.push_back(L'\0');
        if (++inPayload == LeanBookApp::kMaximumForwardedPaths) {
            if (!SendPaths(target, payload)) {
                return false;
            }
            payload.clear();
            inPayload = 0;
        }
    }
    return payload.empty() || SendPaths(target, payload);
}

}  // namespace

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, wchar_t*, int showCommand) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    LaunchOptions options = ParseArguments();
    leanbook::windows_host::TraceTiming("process-start");
    const std::wstring executable = leanbook::windows_host::ExecutablePath();

    // The first launch owns this mutex for its lifetime. A later launch sends
    // its books to that window and exits. A test run starts its own window,
    // so it never hands its book to a window the user has.
    HANDLE instanceMutex = nullptr;
    bool ownsMutex = false;
    if (!options.testHook && !executable.empty()) {
        instanceMutex = CreateMutexW(nullptr, FALSE, InstanceMutexName(executable).c_str());
    }
    if (instanceMutex != nullptr) {
        const ULONGLONG deadline = GetTickCount64() + 5000;
        for (;;) {
            const DWORD wait = WaitForSingleObject(instanceMutex, 0);
            if (wait == WAIT_OBJECT_0 || wait == WAIT_ABANDONED) {
                ownsMutex = true;
                break;
            }
            const HWND running = FindRunningReader(executable);
            if (running != nullptr && ForwardBooks(running, options.paths)) {
                CloseHandle(instanceMutex);
                return 0;
            }
            if (GetTickCount64() >= deadline) {
                break;
            }
            Sleep(50);
        }
    }

    int exitCode = 0;
    {
        LeanBookApp app(std::move(options));
        exitCode = app.Run(instance, showCommand);
    }
    if (instanceMutex != nullptr) {
        if (ownsMutex) {
            ReleaseMutex(instanceMutex);
        }
        CloseHandle(instanceMutex);
    }
    return exitCode;
}
