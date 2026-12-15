#pragma once

// The messages between the request guard (RequestGuard.cpp, in the web
// process) and the window (LinuxApp.cpp).

namespace leanbook::linux_host {

// Sent once by each web process, when the guard starts in it.
inline constexpr char kGuardReadyMessage[] = "leanbook-guard-ready";
// Sent for each request the guard stops, with its URL as a string.
inline constexpr char kGuardBlockedMessage[] = "leanbook-guard-blocked";
// The module's file name; the build puts it in a folder of its own.
inline constexpr char kGuardModuleName[] = "libleanbook-request-guard.so";

}  // namespace leanbook::linux_host
