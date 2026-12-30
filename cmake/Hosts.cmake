# LeanBook's native hosts, reader assets and host tests. The root
# CMakeLists.txt includes this file after the portable core, so leanbook_core
# already exists.

option(LEANBOOK_BUILD_HOSTS "Build the native hosts" ON)
if(NOT LEANBOOK_BUILD_HOSTS)
  return()
endif()

set(LEANBOOK_ROOT "${CMAKE_CURRENT_LIST_DIR}/..")
cmake_path(NORMAL_PATH LEANBOOK_ROOT)
string(REGEX REPLACE "/$" "" LEANBOOK_ROOT "${LEANBOOK_ROOT}")
set(LEANBOOK_GENERATED_DIR "${CMAKE_BINARY_DIR}/generated")

configure_file(
  "${LEANBOOK_ROOT}/cmake/leanbook-version.h.in"
  "${LEANBOOK_GENERATED_DIR}/leanbook-version.h"
  @ONLY)

# Shipped notices: the root THIRD_PARTY_NOTICES.md, copied into every package.
set(LEANBOOK_NOTICES_FILE "${LEANBOOK_GENERATED_DIR}/THIRD_PARTY_NOTICES.md")
configure_file("${LEANBOOK_ROOT}/THIRD_PARTY_NOTICES.md" "${LEANBOOK_NOTICES_FILE}" COPYONLY)

find_program(LEANBOOK_NODE_EXECUTABLE NAMES node nodejs)
if(NOT LEANBOOK_NODE_EXECUTABLE)
  message(FATAL_ERROR "Node.js 20 or newer is required to stage the reader assets.")
endif()

# The reader assets are staged into the build tree. Hosts read them from there
# in tests and from their install location in packages.
set(LEANBOOK_RUNTIME_ASSETS "${CMAKE_BINARY_DIR}/runtime/assets")
set(LEANBOOK_RUNTIME_STAMP "${CMAKE_BINARY_DIR}/runtime/assets.stamp")
file(GLOB_RECURSE LEANBOOK_ASSET_INPUTS CONFIGURE_DEPENDS "${LEANBOOK_ROOT}/assets/*")
list(APPEND LEANBOOK_ASSET_INPUTS
  "${LEANBOOK_ROOT}/package.json"
  "${LEANBOOK_ROOT}/scripts/stage-runtime-assets.mjs")
add_custom_command(
  OUTPUT "${LEANBOOK_RUNTIME_STAMP}"
  COMMAND "${CMAKE_COMMAND}" -E remove_directory "${LEANBOOK_RUNTIME_ASSETS}"
  COMMAND "${LEANBOOK_NODE_EXECUTABLE}"
          "${LEANBOOK_ROOT}/scripts/stage-runtime-assets.mjs"
          "${LEANBOOK_RUNTIME_ASSETS}"
  COMMAND "${CMAKE_COMMAND}" -E touch "${LEANBOOK_RUNTIME_STAMP}"
  DEPENDS ${LEANBOOK_ASSET_INPUTS}
  WORKING_DIRECTORY "${LEANBOOK_ROOT}"
  COMMENT "Staging LeanBook's offline reader assets"
  VERBATIM)
add_custom_target(leanbook_runtime_assets ALL DEPENDS "${LEANBOOK_RUNTIME_STAMP}")

# The hosts' own strings come from the reader's string table
# (src/core/HostText.h).
set(LEANBOOK_GENERATED "${CMAKE_BINARY_DIR}/generated")
add_custom_command(
  OUTPUT "${LEANBOOK_GENERATED}/HostText.inc"
  COMMAND "${CMAKE_COMMAND}" -E make_directory "${LEANBOOK_GENERATED}"
  COMMAND "${LEANBOOK_NODE_EXECUTABLE}" "${LEANBOOK_ROOT}/scripts/host-text.mjs"
          "${LEANBOOK_GENERATED}/HostText.inc"
  DEPENDS "${LEANBOOK_ROOT}/assets/text.js" "${LEANBOOK_ROOT}/scripts/host-text.mjs"
  COMMENT "Writing the hosts' strings from the reader's string table"
  VERBATIM)
add_custom_target(leanbook_host_text DEPENDS "${LEANBOOK_GENERATED}/HostText.inc")

if(BUILD_TESTING)
  # Request rules, settings, hook parsing and message parsing are plain C++,
  # so every system checks the rules both hosts compile.
  add_executable(leanbook_host_logic_tests "${LEANBOOK_ROOT}/tests/hosts/HostLogicTests.cpp")
  target_compile_features(leanbook_host_logic_tests PRIVATE cxx_std_17)
  target_include_directories(leanbook_host_logic_tests PRIVATE "${LEANBOOK_ROOT}/src" "${LEANBOOK_GENERATED}")
  add_dependencies(leanbook_host_logic_tests leanbook_host_text)
  target_link_libraries(leanbook_host_logic_tests PRIVATE leanbook_core)
  target_compile_options(leanbook_host_logic_tests PRIVATE ${LEANBOOK_CORE_WARNINGS})
  add_test(NAME leanbook-host-logic COMMAND leanbook_host_logic_tests)

  # No file, setting or message may still carry the name of the app LeanBook
  # was copied from, apart from the record of where each file came from.
  add_test(
    NAME leanbook-name-policy
    COMMAND "${LEANBOOK_NODE_EXECUTABLE}" "${LEANBOOK_ROOT}/tests/policy/check-names.mjs"
    WORKING_DIRECTORY "${LEANBOOK_ROOT}")

  # The release files agree on the version and the .epub association, credit
  # every licence, and nothing publishes or deploys from a branch.
  add_test(
    NAME leanbook-release-policy
    COMMAND "${LEANBOOK_NODE_EXECUTABLE}" "${LEANBOOK_ROOT}/tests/policy/check-release.mjs"
    WORKING_DIRECTORY "${LEANBOOK_ROOT}")

  # The published pages have what search engines and visitors read, and no
  # local link is broken.
  add_test(
    NAME leanbook-site
    COMMAND "${LEANBOOK_NODE_EXECUTABLE}" "${LEANBOOK_ROOT}/site/validate.mjs"
    WORKING_DIRECTORY "${LEANBOOK_ROOT}")

  # The README, changelog, release notes and site agree with the build,
  # give only measured numbers, list the reader's keys, and follow the
  # writing rules.
  add_test(
    NAME leanbook-docs-policy
    COMMAND "${LEANBOOK_NODE_EXECUTABLE}" "${LEANBOOK_ROOT}/tests/policy/check-docs.mjs"
    WORKING_DIRECTORY "${LEANBOOK_ROOT}")

  # The reader's pure functions and its shortcut table, in Node.
  file(GLOB LEANBOOK_READER_TESTS CONFIGURE_DEPENDS "${LEANBOOK_ROOT}/tests/reader/*.test.mjs")
  add_test(
    NAME leanbook-reader-unit
    COMMAND "${LEANBOOK_NODE_EXECUTABLE}" --test ${LEANBOOK_READER_TESTS}
    WORKING_DIRECTORY "${LEANBOOK_ROOT}")

  option(LEANBOOK_ENABLE_GUI_TESTS "Run the real web-view smoke tests (Xvfb on Linux)" OFF)
endif()

# Windows: Win32 + WebView2 ------------------------------------------------------
# Books from tests/fixtures/make_books.py opened in the real window on each
# system (tests/hosts/run_book.py): name|arguments, the arguments separated
# by "|". The hostile book also checks that no request leaves the app. Every
# book must open at its first linear chapter (tests/hosts/run_book.py).
if(BUILD_TESTING AND LEANBOOK_ENABLE_GUI_TESTS)
  find_package(Python3 REQUIRED COMPONENTS Interpreter)
  set(LEANBOOK_BOOK_CASES
    "small|--book|small|--require|contents=4|--require|atStart=1"
    "hostile|--book|hostile|--hostile|--require|frameTitle=Mischief|--require|external=1"
    "broken-chapter|--book|broken-chapter|--require|broken=1"
    "drm|--book|drm|--expect|error"
    "zip-bomb|--book|zip-bomb|--expect|error"
    "epub2-ncx|--book|epub2-ncx|--require|contents=3"
    "arabic-rtl|--book|arabic-rtl|--require|contents=3"
    "japanese-vertical|--book|japanese-vertical|--require|contents=3|--require|atStart=1"
    "paths|--book|paths|--require|contents=2"
    "fixed-layout|--book|fixed-layout|--require|media=1"
    # A cover outside the reading order: the book starts at the first linear chapter.
    "cover-first|--book|cover-first|--first-chapter|1|--require|contents=3"
    # Six first launches, each on a new profile, must all start at chapter 1.
    "fresh-profile|--book|japanese-vertical|--fresh-profile|--launches|6|--require|atStart=1")
  # Reader features in the real window: tabs, places, text options, drops
  # (tests/hosts/run_scenario.py).
  set(LEANBOOK_SCENARIOS tabs same-book place clear-places text-options drop drop-not-book
    paged paged-keys paged-snap paged-chapters paged-columns paged-vertical vertical-width paged-rtl find find-paged
    bookmarks bookmarks-back bookmarks-text-size bookmarks-paged bookmarks-vertical bookmarks-vertical-again bookmarks-vertical-paged bookmarks-rtl
    bookmarks-remove bookmarks-clear bookmarks-damaged
    find-none language-zh language-ja language-switch keyboard announce names)
  # Windows high contrast is emulated through WebView2; WebKitGTK has none.
  set(LEANBOOK_WINDOWS_SCENARIOS ${LEANBOOK_SCENARIOS} high-contrast)
endif()

if(WIN32)
  set(LEANBOOK_WEBVIEW2_VERSION "1.0.4078.44")
  set(LEANBOOK_WEBVIEW2_SDK
    "${LEANBOOK_ROOT}/obj/webview2/${LEANBOOK_WEBVIEW2_VERSION}"
    CACHE PATH "Extracted Microsoft.Web.WebView2 NuGet package")
  if(NOT EXISTS "${LEANBOOK_WEBVIEW2_SDK}/build/native/include/WebView2.h")
    message(FATAL_ERROR
      "The WebView2 SDK ${LEANBOOK_WEBVIEW2_VERSION} is missing at ${LEANBOOK_WEBVIEW2_SDK}. "
      "Run scripts/Get-WebView2Sdk.ps1 first.")
  endif()
  set(LEANBOOK_WEBVIEW2_NATIVE "${LEANBOOK_WEBVIEW2_SDK}/build/native/x64")

  configure_file(
    "${LEANBOOK_ROOT}/src/windows/LeanBook.manifest.in"
    "${LEANBOOK_GENERATED_DIR}/LeanBook.manifest"
    @ONLY)

  add_executable(LeanBook WIN32
    "${LEANBOOK_ROOT}/src/windows/main.cpp"
    "${LEANBOOK_ROOT}/src/windows/App.cpp"
    "${LEANBOOK_ROOT}/src/windows/Platform.cpp"
    "${LEANBOOK_ROOT}/src/windows/LeanBook.rc"
    "${LEANBOOK_GENERATED_DIR}/LeanBook.manifest")
  add_dependencies(LeanBook leanbook_runtime_assets leanbook_host_text)
  target_compile_features(LeanBook PRIVATE cxx_std_17)
  target_include_directories(LeanBook PRIVATE
    "${LEANBOOK_ROOT}/src"
    "${LEANBOOK_ROOT}/src/windows"
    "${LEANBOOK_GENERATED_DIR}"
    "${LEANBOOK_GENERATED}"
    "${LEANBOOK_WEBVIEW2_SDK}/build/native/include")
  target_compile_definitions(LeanBook PRIVATE
    UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN _WIN32_WINNT=0x0A00)
  if(MSVC)
    target_compile_options(LeanBook PRIVATE
      $<$<COMPILE_LANGUAGE:CXX>:/W4 /permissive- /utf-8 /sdl /WX>)
  endif()
  target_link_libraries(LeanBook PRIVATE
    leanbook_core
    "${LEANBOOK_WEBVIEW2_NATIVE}/WebView2Loader.dll.lib"
    user32 gdi32 shell32 ole32 shlwapi dwmapi advapi32)
  # The loader DLL ships beside LeanBook.exe, and the staged reader assets sit
  # in assets/ so the build tree runs as it is.
  add_custom_command(TARGET LeanBook POST_BUILD
    COMMAND "${CMAKE_COMMAND}" -E copy_if_different
            "${LEANBOOK_WEBVIEW2_NATIVE}/WebView2Loader.dll"
            "$<TARGET_FILE_DIR:LeanBook>/WebView2Loader.dll"
    COMMAND "${CMAKE_COMMAND}" -E copy_directory
            "${LEANBOOK_RUNTIME_ASSETS}" "$<TARGET_FILE_DIR:LeanBook>/assets"
    VERBATIM)

  if(BUILD_TESTING AND LEANBOOK_ENABLE_GUI_TESTS)
    add_test(NAME leanbook-windows-empty-window COMMAND LeanBook --smoke-test)
    # A reader that cannot load its page must make the smoke test fail.
    add_test(NAME leanbook-windows-missing-reader COMMAND LeanBook --smoke-test)
    set_tests_properties(leanbook-windows-empty-window PROPERTIES
      TIMEOUT 90
      ENVIRONMENT "LEANBOOK_ASSETS_DIR=${LEANBOOK_RUNTIME_ASSETS}")
    set_tests_properties(leanbook-windows-missing-reader PROPERTIES
      TIMEOUT 90
      WILL_FAIL TRUE
      ENVIRONMENT "LEANBOOK_ASSETS_DIR=${CMAKE_BINARY_DIR}/no-assets")
    foreach(case IN LISTS LEANBOOK_BOOK_CASES)
      string(REPLACE "|" ";" arguments "${case}")
      list(POP_FRONT arguments name)
      add_test(NAME leanbook-windows-book-${name}
        COMMAND Python3::Interpreter "${LEANBOOK_ROOT}/tests/hosts/run_book.py"
                --exe "$<TARGET_FILE:LeanBook>" ${arguments})
      set_tests_properties(leanbook-windows-book-${name} PROPERTIES
        TIMEOUT 120
        ENVIRONMENT "LEANBOOK_ASSETS_DIR=${LEANBOOK_RUNTIME_ASSETS};LEANBOOK_TEST_TMP=${CMAKE_BINARY_DIR}")
    endforeach()
    foreach(scenario IN LISTS LEANBOOK_WINDOWS_SCENARIOS)
      add_test(NAME leanbook-windows-scenario-${scenario}
        COMMAND Python3::Interpreter "${LEANBOOK_ROOT}/tests/hosts/run_scenario.py"
                --exe "$<TARGET_FILE:LeanBook>" --scenario ${scenario})
      set_tests_properties(leanbook-windows-scenario-${scenario} PROPERTIES
        TIMEOUT 180
        ENVIRONMENT "LEANBOOK_ASSETS_DIR=${LEANBOOK_RUNTIME_ASSETS};LEANBOOK_TEST_TMP=${CMAKE_BINARY_DIR}")
    endforeach()
  endif()
endif()

# Linux: GTK 4 + WebKitGTK 6.0 ---------------------------------------------------
if(CMAKE_SYSTEM_NAME STREQUAL "Linux")
  find_package(PkgConfig REQUIRED)
  pkg_check_modules(GTK4 REQUIRED IMPORTED_TARGET "gtk4>=4.10")
  pkg_check_modules(WEBKITGTK REQUIRED IMPORTED_TARGET "webkitgtk-6.0>=2.44")
  pkg_check_modules(WEBKITGTK_EXTENSION REQUIRED IMPORTED_TARGET
    "webkitgtk-web-process-extension-6.0>=2.44")

  # The request guard (src/linux/RequestGuard.cpp), a WebKit web process
  # extension, lives in a folder of its own under lib/leanbook. The program
  # finds it at a path fixed here, relative to its own folder, so the build
  # tree mirrors the install: bin/leanbook beside lib/leanbook/.
  set(LEANBOOK_GUARD_INSTALL_DIR "lib/leanbook/web-process-extension")
  file(RELATIVE_PATH LEANBOOK_GUARD_FROM_BIN
    "${CMAKE_INSTALL_PREFIX}/${CMAKE_INSTALL_BINDIR}"
    "${CMAKE_INSTALL_PREFIX}/${LEANBOOK_GUARD_INSTALL_DIR}")
  add_library(leanbook_request_guard MODULE "${LEANBOOK_ROOT}/src/linux/RequestGuard.cpp")
  set_target_properties(leanbook_request_guard PROPERTIES
    OUTPUT_NAME "leanbook-request-guard"
    PREFIX "lib"
    LIBRARY_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/${LEANBOOK_GUARD_INSTALL_DIR}")
  target_compile_features(leanbook_request_guard PRIVATE cxx_std_17)
  target_compile_options(leanbook_request_guard PRIVATE -Wall -Wextra -Wpedantic -Werror)
  target_include_directories(leanbook_request_guard PRIVATE "${LEANBOOK_ROOT}/src")
  target_link_libraries(leanbook_request_guard PRIVATE PkgConfig::WEBKITGTK_EXTENSION)

  add_executable(leanbook
    "${LEANBOOK_ROOT}/src/linux/main.cpp"
    "${LEANBOOK_ROOT}/src/linux/LinuxApp.cpp"
    "${LEANBOOK_ROOT}/src/linux/Timing.cpp")
  add_dependencies(leanbook leanbook_runtime_assets leanbook_request_guard leanbook_host_text)
  set_target_properties(leanbook PROPERTIES
    RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/${CMAKE_INSTALL_BINDIR}")
  target_compile_features(leanbook PRIVATE cxx_std_17)
  target_compile_options(leanbook PRIVATE -Wall -Wextra -Wpedantic -Werror)
  target_include_directories(leanbook PRIVATE "${LEANBOOK_ROOT}/src" "${LEANBOOK_GENERATED}")
  target_compile_definitions(leanbook PRIVATE
    "LEANBOOK_INSTALL_ASSETS_DIR=\"${CMAKE_INSTALL_FULL_DATADIR}/leanbook/assets\""
    "LEANBOOK_GUARD_DIRECTORY=\"${LEANBOOK_GUARD_FROM_BIN}\""
    "LEANBOOK_VERSION=\"${PROJECT_VERSION}\"")
  target_link_libraries(leanbook PRIVATE leanbook_core PkgConfig::GTK4 PkgConfig::WEBKITGTK)

  install(TARGETS leanbook RUNTIME DESTINATION "${CMAKE_INSTALL_BINDIR}")
  install(TARGETS leanbook_request_guard LIBRARY DESTINATION "${LEANBOOK_GUARD_INSTALL_DIR}")
  install(DIRECTORY "${LEANBOOK_RUNTIME_ASSETS}/"
    DESTINATION "${CMAKE_INSTALL_DATADIR}/leanbook/assets")
  install(FILES "${LEANBOOK_ROOT}/LICENSE" "${LEANBOOK_NOTICES_FILE}"
    DESTINATION "${CMAKE_INSTALL_DOCDIR}")

  if(BUILD_TESTING AND LEANBOOK_ENABLE_GUI_TESTS)
    find_program(LEANBOOK_XVFB_RUN_EXECUTABLE NAMES xvfb-run REQUIRED)
    set(LEANBOOK_LINUX_TEST_ENVIRONMENT
      "WEBKIT_DISABLE_COMPOSITING_MODE=1;GTK_A11Y=none;XDG_CONFIG_HOME=${CMAKE_BINARY_DIR}/test-config;XDG_CACHE_HOME=${CMAKE_BINARY_DIR}/test-cache")
    add_test(
      NAME leanbook-linux-empty-window
      COMMAND "${LEANBOOK_XVFB_RUN_EXECUTABLE}" -a "$<TARGET_FILE:leanbook>" --smoke-test)
    # A reader that cannot load its page must make the smoke test fail.
    add_test(
      NAME leanbook-linux-missing-reader
      COMMAND "${LEANBOOK_XVFB_RUN_EXECUTABLE}" -a "$<TARGET_FILE:leanbook>" --smoke-test)
    set_tests_properties(leanbook-linux-empty-window PROPERTIES
      TIMEOUT 90
      ENVIRONMENT "LEANBOOK_ASSETS_DIR=${LEANBOOK_RUNTIME_ASSETS};${LEANBOOK_LINUX_TEST_ENVIRONMENT}")
    set_tests_properties(leanbook-linux-missing-reader PROPERTIES
      TIMEOUT 90
      WILL_FAIL TRUE
      ENVIRONMENT "LEANBOOK_ASSETS_DIR=${CMAKE_BINARY_DIR}/no-assets;${LEANBOOK_LINUX_TEST_ENVIRONMENT}")
    foreach(case IN LISTS LEANBOOK_BOOK_CASES)
      string(REPLACE "|" ";" arguments "${case}")
      list(POP_FRONT arguments name)
      add_test(NAME leanbook-linux-book-${name}
        COMMAND Python3::Interpreter "${LEANBOOK_ROOT}/tests/hosts/run_book.py"
                --exe "$<TARGET_FILE:leanbook>" ${arguments}
                --wrapper "${LEANBOOK_XVFB_RUN_EXECUTABLE}" -a -s "-screen 0 1280x900x24")
      set_tests_properties(leanbook-linux-book-${name} PROPERTIES
        TIMEOUT 120
        ENVIRONMENT "LEANBOOK_ASSETS_DIR=${LEANBOOK_RUNTIME_ASSETS};LEANBOOK_TEST_TMP=${CMAKE_BINARY_DIR};${LEANBOOK_LINUX_TEST_ENVIRONMENT}")
    endforeach()
    foreach(scenario IN LISTS LEANBOOK_SCENARIOS)
      add_test(NAME leanbook-linux-scenario-${scenario}
        COMMAND Python3::Interpreter "${LEANBOOK_ROOT}/tests/hosts/run_scenario.py"
                --exe "$<TARGET_FILE:leanbook>" --scenario ${scenario}
                --wrapper "${LEANBOOK_XVFB_RUN_EXECUTABLE}" -a -s "-screen 0 1280x900x24")
      set_tests_properties(leanbook-linux-scenario-${scenario} PROPERTIES
        TIMEOUT 180
        ENVIRONMENT "LEANBOOK_ASSETS_DIR=${LEANBOOK_RUNTIME_ASSETS};LEANBOOK_TEST_TMP=${CMAKE_BINARY_DIR};${LEANBOOK_LINUX_TEST_ENVIRONMENT}")
    endforeach()

    # The request guard: present, missing, not a library, and stopping every
    # request a page without a policy makes (tests/hosts/run_guard.py).
    foreach(case IN ITEMS present missing broken wiring)
      add_test(NAME leanbook-linux-guard-${case}
        COMMAND Python3::Interpreter "${LEANBOOK_ROOT}/tests/hosts/run_guard.py"
                --exe "$<TARGET_FILE:leanbook>" --module "$<TARGET_FILE:leanbook_request_guard>"
                --case ${case}
                --wrapper "${LEANBOOK_XVFB_RUN_EXECUTABLE}" -a -s "-screen 0 1280x900x24")
      set_tests_properties(leanbook-linux-guard-${case} PROPERTIES
        TIMEOUT 120
        ENVIRONMENT "LEANBOOK_ASSETS_DIR=${LEANBOOK_RUNTIME_ASSETS};LEANBOOK_TEST_TMP=${CMAKE_BINARY_DIR};${LEANBOOK_LINUX_TEST_ENVIRONMENT}")
    endforeach()
  endif()
endif()
