#pragma once

#include <cstdint>
#include <string>
#include <string_view>

namespace leanbook::windows_host {

std::wstring Utf8ToWide(std::string_view value);
std::string WideToUtf8(std::wstring_view value);

std::wstring ExecutablePath();
std::wstring ExecutableDirectory();
std::wstring LocalAppDataDirectory();
std::wstring EnvironmentValue(const wchar_t* name);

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
