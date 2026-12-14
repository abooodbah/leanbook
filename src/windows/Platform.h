#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <string_view>

#include "core/ByteSource.h"

namespace leanbook::windows_host {

std::wstring Utf8ToWide(std::string_view value);
std::string WideToUtf8(std::wstring_view value);

std::wstring ExecutablePath();
std::wstring ExecutableDirectory();
std::wstring LocalAppDataDirectory();
std::wstring EnvironmentValue(const wchar_t* name);

// A book file, opened read-only so that it can still be moved, renamed or
// deleted while it is open. Nothing for a directory, a device or a file that
// cannot be read.
std::unique_ptr<core::ByteSource> OpenBookFile(const std::wstring& path);

// --trace-timing. Until EnableTiming() is called, TraceTiming() does nothing.
// Lines go to standard output, which a GUI program has only when the caller
// redirects it, for example Start-Process -RedirectStandardOutput.
void EnableTiming();
bool TimingEnabled();
std::uint64_t MillisecondsSinceProcessStart();
void TraceTiming(std::string_view event, std::string_view details = {});

// Writes one line to standard error, if the caller gave the process one.
void WriteStandardError(std::string_view line);
// Writes one line to standard output, if the caller gave the process one.
void WriteStandardOutput(std::string_view line);

}  // namespace leanbook::windows_host
