// The Linux request guard: a WebKit web process extension that stops every
// request a page makes unless it is for the app itself (docs/SPEC.md
// section 3). WebKit loads it into each web process from LeanBook's own
// folder, before any page exists. It tells the window once that it runs, so
// the window serves nothing until it has heard that, and it names each
// request it stops, which a test run prints.

#include <webkit/webkit-web-process-extension.h>

#include <string>
#include <string_view>

#include "core/HostRules.h"
#include "linux/GuardMessages.h"

namespace {

using leanbook::linux_host::kGuardBlockedMessage;
using leanbook::linux_host::kGuardReadyMessage;

gboolean OnSendRequest(WebKitWebPage* page, WebKitURIRequest* request, WebKitURIResponse*, gpointer) {
    const char* uri = webkit_uri_request_get_uri(request);
    const std::string_view url = uri == nullptr ? std::string_view() : std::string_view(uri);
    if (leanbook::host_rules::IsGuardedRequestAllowed(url)) {
        return FALSE;
    }
    const std::string named(url.substr(0, 512));
    webkit_web_page_send_message_to_view(
        page, webkit_user_message_new(kGuardBlockedMessage, g_variant_new_string(named.c_str())),
        nullptr, nullptr, nullptr);
    return TRUE;  // the request is not sent
}

void OnPageCreated(WebKitWebProcessExtension*, WebKitWebPage* page, gpointer) {
    g_signal_connect(page, "send-request", G_CALLBACK(OnSendRequest), nullptr);
}

}  // namespace

extern "C" G_MODULE_EXPORT void webkit_web_process_extension_initialize(
    WebKitWebProcessExtension* extension) {
    g_signal_connect(extension, "page-created", G_CALLBACK(OnPageCreated), nullptr);
    webkit_web_process_extension_send_message_to_context(
        extension, webkit_user_message_new(kGuardReadyMessage, nullptr), nullptr, nullptr, nullptr);
}
