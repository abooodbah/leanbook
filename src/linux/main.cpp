#include <gtk/gtk.h>
#include <sys/prctl.h>

#include <filesystem>
#include <iostream>
#include <string>
#include <vector>

#include "LinuxApp.h"
#include "Timing.h"
#include "core/TestHooks.h"

namespace {

constexpr char kApplicationId[] = "io.github.abooodbah.leanbook";

struct ApplicationState {
    std::vector<std::filesystem::path> books;
    leanbook::linux_host::LinuxApp* window = nullptr;
    leanbook::linux_host::HostOptions options;
    int exitCode = 1;
};

leanbook::linux_host::LinuxApp* EnsureWindow(GtkApplication* application,
                                             ApplicationState* state) {
    if (state->window == nullptr) {
        state->window =
            leanbook::linux_host::LinuxApp::Create(application, state->options, &state->exitCode);
    }
    return state->window;
}

void Activate(GtkApplication* application, gpointer data) {
    EnsureWindow(application, static_cast<ApplicationState*>(data))->Present();
}

// A later launch arrives here through D-Bus with its files, so they open in
// the running window instead of starting another web process.
void Open(GApplication* application, GFile** files, gint count, const gchar*, gpointer data) {
    auto* state = static_cast<ApplicationState*>(data);
    std::vector<std::filesystem::path> paths;
    for (gint index = 0; index < count; ++index) {
        if (char* path = g_file_get_path(files[index])) {
            paths.emplace_back(path);
            g_free(path);
        }
    }
    auto* window = EnsureWindow(GTK_APPLICATION(application), state);
    window->OpenPaths(paths);
    window->Present();
}

void ForgetWindow(GtkApplication*, GtkWindow*, gpointer data) {
    static_cast<ApplicationState*>(data)->window = nullptr;
}

GtkApplication* NewApplication(GApplicationFlags flags, ApplicationState* state) {
    GtkApplication* application = gtk_application_new(kApplicationId, flags);
    g_signal_connect(application, "activate", G_CALLBACK(Activate), state);
    g_signal_connect(application, "open", G_CALLBACK(Open), state);
    g_signal_connect(application, "window-removed", G_CALLBACK(ForgetWindow), state);
    return application;
}

}  // namespace

int main(int argc, char** argv) {
    // A book viewer gains nothing from transparent huge pages, which can grow
    // an idle heap when the system sets them to "always". They are turned off
    // for this process and the WebKit processes it starts, which inherit the
    // setting.
    prctl(PR_SET_THP_DISABLE, 1, 0, 0, 0);

    std::vector<std::string> arguments;
    for (int index = 1; index < argc; ++index) {
        const std::string argument(argv[index]);
        if (argument == "--help") {
            std::cout << "Usage: leanbook [--] [BOOK.epub ...]\n"
                      << "Test hooks: --smoke-test [BOOK], --trace-timing, "
                         "--exit-after-render=MS, --screenshot=FILE, --guard-test=PORT\n";
            return 0;
        }
        arguments.push_back(argument);
    }
    const leanbook::test_hooks::Arguments parsed = leanbook::test_hooks::ParseArguments(arguments);

    ApplicationState state;
    state.options.smokeTest = parsed.smokeTest;
    state.options.testHook = parsed.testHook;
    state.options.exitAfterRenderMs = parsed.exitAfterRenderMs;
    state.options.screenshotPath = parsed.screenshotPath;
    state.options.guardTestPort = parsed.guardTestPort;
    for (const std::string& path : parsed.paths) {
        state.books.emplace_back(path);
    }
    if (parsed.traceTiming) {
        leanbook::linux_host::EnableTiming();
        leanbook::linux_host::TraceTiming("process-start");
    }

    // A test run starts its own instance, so it never hands its file to a
    // window the user already has open.
    GApplicationFlags flags = G_APPLICATION_HANDLES_OPEN;
    if (parsed.testHook) {
        flags = static_cast<GApplicationFlags>(flags | G_APPLICATION_NON_UNIQUE);
    }
    GtkApplication* application = NewApplication(flags, &state);
    GError* error = nullptr;
    if (!g_application_register(G_APPLICATION(application), nullptr, &error)) {
        // Without a session bus there is no single instance; run alone.
        g_message("LeanBook runs without single-instance support: %s", error->message);
        g_clear_error(&error);
        g_object_unref(application);
        application = NewApplication(
            static_cast<GApplicationFlags>(flags | G_APPLICATION_NON_UNIQUE), &state);
        if (!g_application_register(G_APPLICATION(application), nullptr, &error)) {
            std::cerr << "LeanBook could not start: " << error->message << '\n';
            g_clear_error(&error);
            g_object_unref(application);
            return 1;
        }
    }

    // LeanBook reads its own arguments, so a file name that starts with a dash
    // after "--" stays a file name and GTK never reads it as an option.
    std::vector<GFile*> files;
    for (const auto& book : state.books) {
        files.push_back(g_file_new_for_path(book.c_str()));
    }
    int status = 0;
    if (g_application_get_is_remote(G_APPLICATION(application))) {
        if (files.empty()) {
            g_application_activate(G_APPLICATION(application));
        } else {
            g_application_open(G_APPLICATION(application), files.data(),
                               static_cast<gint>(files.size()), "");
        }
        if (GDBusConnection* connection =
                g_application_get_dbus_connection(G_APPLICATION(application))) {
            g_dbus_connection_flush_sync(connection, nullptr, nullptr);
        }
    } else {
        if (!files.empty()) {
            g_application_open(G_APPLICATION(application), files.data(),
                               static_cast<gint>(files.size()), "");
        }
        char* applicationArguments[] = {argv[0], nullptr};
        status = g_application_run(G_APPLICATION(application), 1, applicationArguments);
    }
    for (GFile* file : files) {
        g_object_unref(file);
    }
    g_object_unref(application);
    return parsed.smokeTest || !parsed.screenshotPath.empty() ? state.exitCode : status;
}
