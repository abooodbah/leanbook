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
| `src/core/Failure.h` | LeanDoc `src/core/Failure.h` | Renamed; book wording. |
| `src/core/Zip.h`, `src/core/Zip.cpp` | LeanDoc `src/core/Zip.*` | Rewritten around a byte source, so a book is read from the file in place instead of being loaded whole. LeanBook's limits are checked when the book opens; adds the letter-case lookup. The CRC check is kept; the writer is not. |
| `src/core/Xml.h`, `src/core/Xml.cpp` | LeanDoc `src/core/Xml.*` | The hardened pugixml set-up and the depth check kept. A DOCTYPE, which LeanDoc refused, is now accepted, without loading a DTD or expanding the book's entities. Adds the encoding step (UTF-16, byte order marks, Latin-1), the HTML named entities and the EPUB namespaces. |
| `src/core/Json.h` | LeanDoc `src/core/DocCore.cpp` (`AppendJsonString`, `EscapeJsonString`, `IsPathWithin`) | Moved into a header of its own. |
| `src/core/TestHooks.h` | LeanDoc `src/windows/TestHooks.h` and `src/linux/TestHooks.h` | One portable copy for both hosts, with an argument parser. |
| `src/core/HostRules.h` | LeanDoc `src/windows/App.cpp` (`AssetPath`, `AssetContentType`) and `src/core/ReaderSettings.h` (`IsReaderUrl`) | Shared by both hosts; adds the rule that refuses every request outside the app origin. |
| `src/windows/WebViewStart.h` | LeanSlides `src/windows/WebViewStart.h` | Renamed only. |
| `src/windows/main.cpp` | LeanDoc `src/windows/main.cpp` | Single instance and forwarding kept; update and first-run options removed. |
| `src/windows/App.h`, `src/windows/App.cpp` | LeanDoc `src/windows/App.*` | WebView2 start, settings, request handling, theme and smoke test kept; every request outside the app origin is now refused; editor, update check, first run, page view and documents removed. |
| `src/windows/Platform.h`, `src/windows/Platform.cpp` | LeanDoc `src/windows/Platform.*` | Document reading removed. |
| `src/windows/LeanBook.rc`, `src/windows/LeanBook.manifest.in`, `src/windows/resource.h` | LeanDoc `src/windows/LeanDoc.rc`, `LeanDoc.manifest.in`, `resource.h` | Renamed. |
| `src/linux/main.cpp` | LeanDoc `src/linux/main.cpp` | Single instance kept; test script and update options removed. |
| `src/linux/LinuxApp.h`, `src/linux/LinuxApp.cpp` | LeanDoc `src/linux/LinuxApp.*` | WebKit set-up, scheme handler, policies, theme and smoke test kept; adds the request guard (`src/linux/RequestGuard.cpp`, new) and the closed proxy; editor, update check, first run, file watching and documents removed. |
| `src/linux/Timing.h`, `src/linux/Timing.cpp` | LeanDoc `src/linux/Timing.*` | Renamed. |
| `assets/reader.html` | LeanDoc `assets/reader.html` | The top bar, empty page and settings panel, with LeanBook's words. |
| `assets/reader.css` | LeanDoc `assets/reader.css` | Fonts, theme tokens, top bar, tabs, outline, settings, empty page and status toast; the Word page styles were left out. |
| `assets/reader.js` | LeanDoc `assets/reader.js` | Host bridge, theme, settings panel, shortcut list and status toast. |
| `assets/text.js` | LeanDoc `assets/fidelity.js` (the interface strings and the language rule) | LeanBook's strings. |
| `scripts/stage-runtime-assets.mjs` | LeanDoc `scripts/stage-runtime-assets.mjs` | LeanBook's file list. |
| `scripts/Get-WebView2Sdk.ps1` | LeanDoc `scripts/Get-WebView2Sdk.ps1` | Unchanged; same pinned SDK and hash. |
| `scripts/build-brand-assets.mjs` | LeanDoc `scripts/build-brand-assets.mjs` | Renders LeanBook's mark; no macOS icon yet. |
| `cmake/Hosts.cmake`, `cmake/leanbook-version.h.in`, `CMakeLists.txt`, `src/core/CMakeLists.txt` | LeanDoc's CMake files | LeanBook's targets and tests. |
| `tests/core/TestZip.h`, `tests/core/TestZip.cpp` | LeanDoc `tests/core/TestZip.*` | The ZIP writer kept; the Word helpers replaced with EPUB ones. |
| `tests/core/FuzzOpen.cpp` | LeanDoc `tests/core/FuzzOpen.cpp` | The libFuzzer entry point kept; now opens books and reads every part. |
| `third_party/miniz/*`, `third_party/pugixml/*` | LeanDoc `third_party/` | The code and licence files unchanged; the READMEs rewritten for LeanBook. |
| `tests/hosts/HostLogicTests.cpp` | LeanDoc `tests/hosts/HostLogicTests.cpp` | The checks for the copied headers, plus the request rules and the hook parser. |
| `THIRD_PARTY_NOTICES.md` | LeanDoc `THIRD_PARTY_NOTICES.md` | Only the parts LeanBook ships. |
| `.github/workflows/build.yml` | LeanDoc `.github/workflows/build.yml` | Windows and Linux jobs only, with the measurements; in step 6 the package jobs and the release job (a draft, for a version tag only). |
| `scripts/package-release.ps1` | LeanDoc `scripts/package-release.ps1` | LeanBook's files; the signing option removed. |
| `installer/install.ps1`, `installer/uninstall.ps1`, `installer/README.md` | LeanDoc `installer/*` | Registers `.epub` with the `LeanBook.Book` ProgID instead of the Word types. |
| `scripts/package-linux.sh`, `scripts/package-appimage.sh`, `packaging/appimage/AppRun` | LeanDoc's files of the same names | LeanBook's names and paths; the AppImage checks that the request guard is inside. |
| `packaging/linux/io.github.abooodbah.leanbook.desktop`, `...metainfo.xml.in` | LeanDoc `packaging/linux/*` | LeanBook's words, `application/epub+zip`, one draft release. |
| `cmake/Packaging.cmake` | LeanDoc `cmake/Hosts.cmake` (install rules and CPack) | Moved to a file of its own; adds the Windows install layout. |
| `tests/hosts/Test-DebianPackage.sh` | LeanDoc `tests/hosts/Test-DebianPackage.sh` | Also checks the request guard, `text.js`, `find.js` and the README. |
| `tests/hosts/Test-DebLifecycle.sh`, `tests/hosts/Test-AppImageLifecycle.sh` | LeanDoc's files of the same names | Open a generated book instead of a document; the .deb test also checks the request guard. |
| `store/msix/*` | LeanDoc `store/msix/*` | `.epub` only; the install test takes the book's title; the logos drawn again from LeanBook's mark. |
| `.github/workflows/store-msix.yml` | LeanDoc `.github/workflows/store-msix.yml` | Runs for a version tag or by hand only, and makes its own sample book. |
| `site/styles.css` | LeanDoc `site/styles.css` | The colour tokens, fonts and spacing only; the page and its layout are LeanBook's. |
| `tests/policy/check-docs.mjs` | LeanDoc `site/validate.mjs` | Covers the README, changelog and release notes too; checks every measured number against `docs/measurements.json` and the README's keys against the reader. |
| `CHANGELOG.md`, `docs/releases/v0.1.0.md` | LeanDoc's files of the same kind | The headings and the release file table; the text is LeanBook's. |

## Written for LeanBook

`brand/leanbook-mark.svg` and the icons made from it, `docs/SPEC.md`,
`tests/policy/check-names.mjs`, `tests/reader/*.test.mjs`, `tests/perf/*`,
and in step 2 the EPUB core: `src/core/Epub.*`, `ByteSource.*`, `Paths.*`,
`Entities.*` (with `scripts/write-entity-table.py`), `Sha1.*`, `Limits.h`,
`tools/inspect/main.cpp`, `tests/core/CoreTests.cpp` and
`tests/fixtures/*`; in step 3 the reading of a book: `src/core/Serve.*`,
`Css.*`, `Library.*`, `SmokeProbe.h` (its checks follow LeanDoc's smoke
probe), the book view in `assets/reader.*`, `tests/core/ServeTests.cpp`,
`tests/hosts/run_book.py` and `tests/perf/screenshots.py`; in step 4
`src/core/Places.*`, `src/core/Bookmarks.*`, `src/core/Find.*`, `assets/find.js`,
`tests/core/FindTests.cpp` and `tests/hosts/run_scenario.py`; in step 5
`scripts/host-text.mjs`, `src/core/HostText.h` and the Chinese and Japanese
strings; in step 6 `tests/hosts/Test-LinuxPackages.sh`,
`tests/hosts/Test-WindowsPackage.ps1` (its checks follow LeanDoc's
Windows lifecycle test) and `tests/policy/check-release.mjs`; in step 7 the README, `site/index.html`,
`site/README.md` and `scripts/docs-measurements.mjs`.

## Not copied

The Word core (`DocCore`, `Word`, `Odt`, `Cfb`), the editor choice, the
update check, the first-run panel (`FirstRun.h`), `WindowFrame.h` (macOS
only), `InterfaceText.h`, and LeanDoc's Word test corpus and its scripts.
