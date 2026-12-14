#include "Platform.h"

#include <windows.h>
#include <shlobj.h>

#include <algorithm>
#include <filesystem>
#include <limits>

#include "core/TestHooks.h"

namespace leanbook::windows_host {
namespace {

bool timingEnabled = false;

void WriteToHandle(DWORD which, std::string_view line) {
    HANDLE output = GetStdHandle(which);
    if (output == nullptr || output == INVALID_HANDLE_VALUE || line.empty()) {
        return;
    }
    // One unbuffered write per line, so a reader of the pipe sees each line
    // as soon as it happens.
    DWORD written = 0;
    WriteFile(output, line.data(), static_cast<DWORD>(line.size()), &written, nullptr);
}

// Reads with explicit offsets, so no shared file position is involved.
class WindowsFileSource final : public core::ByteSource {
public:
    WindowsFileSource(HANDLE file, std::uint64_t size) : file_(file), size_(size) {}
    ~WindowsFileSource() override { CloseHandle(file_); }
    WindowsFileSource(const WindowsFileSource&) = delete;
    WindowsFileSource& operator=(const WindowsFileSource&) = delete;

    std::uint64_t Size() const override { return size_; }

    bool ReadAt(std::uint64_t offset, void* buffer, std::size_t size) override {
        if (offset > size_ || size_ - offset < size) {
            return false;
        }
        auto* bytes = static_cast<char*>(buffer);
        while (size > 0) {
            const DWORD chunk = static_cast<DWORD>(std::min<std::size_t>(size, 1u << 30));
            OVERLAPPED overlapped = {};
            overlapped.Offset = static_cast<DWORD>(offset & 0xFFFFFFFFu);
            overlapped.OffsetHigh = static_cast<DWORD>(offset >> 32);
            DWORD read = 0;
            if (!ReadFile(file_, bytes, chunk, &read, &overlapped) || read != chunk) {
                return false;
            }
            bytes += chunk;
            offset += chunk;
            size -= chunk;
        }
        return true;
    }

private:
    HANDLE file_;
    std::uint64_t size_;
};

}  // namespace

std::unique_ptr<core::ByteSource> OpenBookFile(const std::wstring& path) {
    HANDLE file = CreateFileW(path.c_str(), GENERIC_READ,
                              FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, nullptr,
                              OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) {
        return nullptr;
    }
    LARGE_INTEGER size = {};
    if (GetFileType(file) != FILE_TYPE_DISK || !GetFileSizeEx(file, &size) || size.QuadPart < 0) {
        CloseHandle(file);
        return nullptr;
    }
    return std::make_unique<WindowsFileSource>(file, static_cast<std::uint64_t>(size.QuadPart));
}

std::wstring Utf8ToWide(std::string_view value) {
    if (value.empty() ||
        value.size() > static_cast<std::size_t>(std::numeric_limits<int>::max())) {
        return {};
    }
    const int required = MultiByteToWideChar(
        CP_UTF8, MB_ERR_INVALID_CHARS, value.data(), static_cast<int>(value.size()), nullptr, 0);
    if (required <= 0) {
        return {};
    }
    std::wstring output(static_cast<std::size_t>(required), L'\0');
    MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, value.data(),
                        static_cast<int>(value.size()), output.data(), required);
    return output;
}

std::string WideToUtf8(std::wstring_view value) {
    if (value.empty() ||
        value.size() > static_cast<std::size_t>(std::numeric_limits<int>::max())) {
        return {};
    }
    const int required = WideCharToMultiByte(CP_UTF8, 0, value.data(),
                                             static_cast<int>(value.size()), nullptr, 0,
                                             nullptr, nullptr);
    if (required <= 0) {
        return {};
    }
    std::string output(static_cast<std::size_t>(required), '\0');
    WideCharToMultiByte(CP_UTF8, 0, value.data(), static_cast<int>(value.size()), output.data(),
                        required, nullptr, nullptr);
    return output;
}

std::wstring ExecutablePath() {
    std::wstring path(32768, L'\0');
    const DWORD length =
        GetModuleFileNameW(nullptr, path.data(), static_cast<DWORD>(path.size()));
    if (length == 0 || length >= path.size()) {
        return {};
    }
    path.resize(length);
    return path;
}

std::wstring ExecutableDirectory() {
    const std::wstring path = ExecutablePath();
    if (path.empty()) {
        return L".";
    }
    return std::filesystem::path(path).parent_path().wstring();
}

std::wstring LocalAppDataDirectory() {
    wchar_t* rawPath = nullptr;
    if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &rawPath))) {
        CoTaskMemFree(rawPath);
        return ExecutableDirectory();
    }
    std::wstring path(rawPath);
    CoTaskMemFree(rawPath);
    return path;
}

std::wstring EnvironmentValue(const wchar_t* name) {
    const DWORD required = GetEnvironmentVariableW(name, nullptr, 0);
    if (required == 0) {
        return {};
    }
    std::wstring value(required, L'\0');
    const DWORD written = GetEnvironmentVariableW(name, value.data(), required);
    value.resize(written);
    return value;
}

void EnableTiming() {
    timingEnabled = true;
}

bool TimingEnabled() {
    return timingEnabled;
}

std::uint64_t MillisecondsSinceProcessStart() {
    FILETIME creation = {};
    FILETIME exitTime = {};
    FILETIME kernel = {};
    FILETIME user = {};
    if (!GetProcessTimes(GetCurrentProcess(), &creation, &exitTime, &kernel, &user)) {
        return 0;
    }
    FILETIME now = {};
    GetSystemTimePreciseAsFileTime(&now);
    const std::uint64_t start =
        (static_cast<std::uint64_t>(creation.dwHighDateTime) << 32) | creation.dwLowDateTime;
    const std::uint64_t current =
        (static_cast<std::uint64_t>(now.dwHighDateTime) << 32) | now.dwLowDateTime;
    return current > start ? (current - start) / 10000 : 0;
}

void TraceTiming(std::string_view event, std::string_view details) {
    if (!timingEnabled) {
        return;
    }
    WriteToHandle(STD_OUTPUT_HANDLE,
                  test_hooks::FormatTimingLine(event, MillisecondsSinceProcessStart(), details));
}

void WriteStandardError(std::string_view line) {
    WriteToHandle(STD_ERROR_HANDLE, line);
}

void WriteStandardOutput(std::string_view line) {
    WriteToHandle(STD_OUTPUT_HANDLE, line);
}

}  // namespace leanbook::windows_host
