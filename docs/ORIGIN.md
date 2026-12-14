# Where LeanBook's files came from

LeanBook starts from LeanDoc, the Word reader in the same family, and takes
one header from LeanSlides. Both are by the same author and MIT licensed. The
files below were copied from these tags and then renamed: namespace
`leanbook`, program `LeanBook.exe` and `leanbook`, settings under
`Software\LeanBook` and `leanbook/settings.ini`, window class
`LeanBook.Reader.Window`, mutex `Local\LeanBook.Reader.*` and the LeanBook
icon. Everything about Word documents was left out.

- `abooodbah/leandoc` at tag `v0.6.1` (commit 11a8b75)
- `abooodbah/leanslides` at tag `v0.2.0` (commit e88017b)

`tests/policy/check-names.mjs` fails the build if the old name appears in any
file outside this record, the spec, the progress notes and the measurements
that compare the two apps.

## Copied and adapted

| LeanBook file | From | What changed |
| --- | --- | --- |
| `src/core/HostJson.h` | LeanDoc `src/core/HostJson.h` | Renamed only. |
| `src/core/Links.h`, `src/core/Links.cpp` | LeanDoc `src/core/Links.*` | Renamed only. |
| `src/core/ReaderSettings.h` | LeanDoc `src/core/ReaderSettings.h` | Page colour removed; LeanBook has the five themes and the language. |
| `src/core/Json.h` | LeanDoc `src/core/DocCore.cpp` (`AppendJsonString`, `EscapeJsonString`, `IsPathWithin`) | Moved into a header of its own. |
| `src/core/TestHooks.h` | LeanDoc `src/windows/TestHooks.h` and `src/linux/TestHooks.h` | One portable copy for both hosts, with an argument parser. |
| `src/core/HostRules.h` | LeanDoc `src/windows/App.cpp` (`AssetPath`, `AssetContentType`) and `src/core/ReaderSettings.h` (`IsReaderUrl`) | Shared by both hosts; adds the rule that refuses every request outside the app origin. |
| `src/windows/WebViewStart.h` | LeanSlides `src/windows/WebViewStart.h` | Renamed only. |
| `src/windows/main.cpp` | LeanDoc `src/windows/main.cpp` | Single instance and forwarding kept; update and first-run options removed. |
| `src/windows/App.h`, `src/windows/App.cpp` | LeanDoc `src/windows/App.*` | WebView2 start, settings, request handling, theme and smoke test kept; every request outside the app origin is now refused; editor, update check, first run, page view and documents removed. |
| `src/windows/Platform.h`, `src/windows/Platform.cpp` | LeanDoc `src/windows/Platform.*` | Document reading removed. |
| `src/windows/LeanBook.rc`, `src/windows/LeanBook.manifest.in`, `src/windows/resource.h` | LeanDoc `src/windows/LeanDoc.rc`, `LeanDoc.manifest.in`, `resource.h` | Renamed. |
| `src/linux/main.cpp` | LeanDoc `src/linux/main.cpp` | Single instance kept; test script and update options removed. |
| `src/linux/LinuxApp.h`, `src/linux/LinuxApp.cpp` | LeanDoc `src/linux/LinuxApp.*` | WebKit set-up, scheme handler, policies, theme and smoke test kept; adds the content filter and the closed proxy; editor, update check, first run, file watching and documents removed. |
| `src/linux/Timing.h`, `src/linux/Timing.cpp` | LeanDoc `src/linux/Timing.*` | Renamed. |
| `assets/reader.html` | LeanDoc `assets/reader.html` | The top bar, empty page and settings panel, with LeanBook's words. |
| `assets/reader.css` | LeanDoc `assets/reader.css` | Fonts, theme tokens, top bar, tabs, outline, settings, empty page and status toast; the Word page styles were left out. |
| `assets/reader.js` | LeanDoc `assets/reader.js` | Host bridge, theme, settings panel, shortcut list and status toast. |
| `assets/text.js` | LeanDoc `assets/fidelity.js` (the interface strings and the language rule) | LeanBook's strings. |
| `scripts/stage-runtime-assets.mjs` | LeanDoc `scripts/stage-runtime-assets.mjs` | LeanBook's file list. |
| `scripts/Get-WebView2Sdk.ps1` | LeanDoc `scripts/Get-WebView2Sdk.ps1` | Unchanged; same pinned SDK and hash. |
| `scripts/build-brand-assets.mjs` | LeanDoc `scripts/build-brand-assets.mjs` | Renders LeanBook's mark; no macOS icon yet. |
| `cmake/Hosts.cmake`, `cmake/leanbook-version.h.in`, `CMakeLists.txt`, `src/core/CMakeLists.txt` | LeanDoc's CMake files | LeanBook's targets and tests. |
| `tests/hosts/HostLogicTests.cpp` | LeanDoc `tests/hosts/HostLogicTests.cpp` | The checks for the copied headers, plus the request rules and the hook parser. |
| `THIRD_PARTY_NOTICES.md` | LeanDoc `THIRD_PARTY_NOTICES.md` | Only the parts LeanBook ships. |
| `.github/workflows/build.yml` | LeanDoc `.github/workflows/build.yml` | Windows and Linux jobs only, with the measurements. |

## Written for LeanBook

`brand/leanbook-mark.svg` and the icons made from it, `docs/SPEC.md`,
`tests/policy/check-names.mjs`, `tests/reader/*.test.mjs`, and
`tests/perf/*`.

## Not copied

The Word core (`DocCore`, `Word`, `Odt`, `Cfb`), the editor choice, the
update check, the first-run panel (`FirstRun.h`) and `WindowFrame.h` (macOS
only). The ZIP reader and the XML parser (`Zip.*`, `Xml.*`, `Failure.h`) and
the third-party miniz and pugixml come with the EPUB core in step 2.
