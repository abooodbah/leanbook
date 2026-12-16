# LeanBook pull requests

Eight branches, each based on the one before, all on `main` at `c4b5ef6`.
Open them in this order. Each has green CI on GitHub Actions at the head
named below. Every figure in the measurement tables is from a GitHub CI
runner (`windows-2025-vs2026` and `ubuntu-24.04` images), not from a real
PC. Mutation runs were made in a Linux container unless a table says CI.

| Order | Branch | Base | Title |
| --- | --- | --- | --- |
| 1 | `book/scaffold` | `main` | Scaffold LeanBook: an empty window on Windows and Linux |
| 2 | `book/core` | `book/scaffold` | Add the EPUB core: ZIP in place, package, spine, contents and limits |
| 3 | `book/reading` | `book/core` | Read books: chapters from allow lists, served by both hosts |
| 4 | `book/features` | `book/reading` | Open books as tabs, remember places, add text options, and guard Linux requests |
| 5 | `book/paged-find` | `book/features` | Add the paged view and Find across the book |
| 6 | `book/languages` | `book/paged-find` | Add Simplified Chinese and Japanese, F6 and screen reader names |
| 7 | `book/packaging` | `book/languages` | Package LeanBook: Windows ZIP and installer, Store MSIX, .deb and AppImage |
| 8 | `book/docs` | `book/packaging` | Write the README, changelog, 0.1.0 release notes and a draft site |

How the figures were taken: five runs after one warm-up launch, on the same
runner as LeanDoc 0.6.1 (its released Windows ZIP, and its released .deb on
Linux), with a small Word file made by `tests/perf/make_small_docx.py`.
"Window visible" is launch to the window on screen. "First page" is launch
to the first rendered page: the empty state for an empty window, the first
chapter loaded and sized for a book. Memory is the peak private memory of
the whole process tree, sampled every 100 ms. Each cell is the median with
the range in brackets. The aims: a Windows ZIP no larger than LeanDoc's
1,194,992 bytes, and start-up and memory no worse than LeanDoc's with a
small document.

## 1. Scaffold LeanBook: an empty window on Windows and Linux

- Branch: `book/scaffold`, head `bbeca5e`
- Base: `main`
- Commits:
  - `2e1b07c` tests only. Built alone in the container, it fails at
    configure: there is no `CMakeLists.txt` yet, so no host or test builds.
  - `adabd90` the scaffold.
  - `9c3f182`, `b6368e1`, `bbeca5e` fixes for what the first CI runs found
    (below).
- CI: run 49421249525 at `bbeca5e`. Windows x64: 5 of 5 tests passed.
  Linux x86-64: 5 of 5 passed.

### What changed and why

LeanBook starts from LeanDoc 0.6.1 and takes `WebViewStart.h` from
LeanSlides 0.2.0, as the brief asks. Only what an empty reader needs was
copied, and every name was changed: namespace `leanbook`, `LeanBook.exe` and
`leanbook`, `Software\LeanBook` and `leanbook/settings.ini`, window class
`LeanBook.Reader.Window`, mutex `Local\LeanBook.Reader.*`, and a new icon.
`docs/ORIGIN.md` lists each file, where it came from and what changed.

- CMake for both systems. CI runs on pushes to `main` and `book/**`, on
  pull requests and by hand.
- Windows host: Win32 and WebView2. Every request goes through
  `WebResourceRequested` with a filter of `*`. Anything outside
  `https://app.leanbook.invalid/` gets 403 without touching the network.
- Linux host: GTK 4 and WebKitGTK 6.0 on the `leanbook://app/` scheme. A
  WebKit content filter blocks every URL that is not `leanbook:`, `data:`,
  `blob:` or `about:`. The network session's proxy points at a closed local
  port as a second barrier. The reader page loads only after the filter is
  compiled.
- The reader page with LeanDoc's top bar, settings panel, five themes and
  shortcut list. Its strings live in one table (`assets/text.js`).
- `docs/SPEC.md` records chapter isolation, the place format, the limits,
  the request rules and the test hooks. `PROGRESS.md`,
  `THIRD_PARTY_NOTICES.md` (IBM Plex 5.3.0 under the OFL, the WebView2 SDK)
  and a short README.
- `tests/policy/check-names.mjs` fails the build if any file outside the
  origin record, the spec, the progress notes and the measurements names
  the old app, or carries an attribution line.

What the first CI runs found, and the fixes:

- `9c3f182`: the Windows image now has Visual Studio 2026, not 2022, so the
  pinned generator failed at configure. CMake now picks the Visual Studio.
  The workflow sets the static C runtime, as LeanDoc does, so
  `LeanBook.exe` needs no Visual C++ redistributable.
- `b6368e1`: on Windows nothing had made `artifacts/perf` yet, so writing
  the small Word file failed. The script now makes the folder.
- `bbeca5e`: `Split-Path` refuses an empty string, so the Windows
  measurement of the empty window stopped before writing its results.

### Tests

- `leanbook-host-logic`: request rules, asset paths, JSON, hooks, settings,
  external links, the WebView2 start retry.
- `leanbook-name-policy`, `leanbook-reader-unit` (strings and shortcut table).
- `leanbook-{windows,linux}-empty-window`: the real window starts, the page
  shows the empty state in the right language, and no request leaves the
  origin. `-missing-reader` must fail when the assets are missing.

### Mutation results

Run in a Linux container, not on CI, on the scaffold before the rebase onto
`c4b5ef6`. The rebase and the three CI fixes change none of the files
mutated here.

Logic command: `cmake --build build && ctest --test-dir build -R 'leanbook-(host-logic|name-policy|reader-unit)' --output-on-failure --timeout 120`.
Window command: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'leanbook-linux-empty-window' --output-on-failure --timeout 120`.
After each was reverted: `100% tests passed, 0 tests failed out of 5`.

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| S1 | `src/core/HostRules.h` | `IsAppRequest` joins its two conditions with `\|\|` instead of `&&` | logic | `FAIL  requests to anywhere else are refused` |
| S2 | `src/core/HostRules.h` | `AssetPath` no longer refuses a `..` segment | logic | `FAIL  empty, dot and escaped segments are refused` |
| S3 | `src/core/HostRules.h` | `BlockedLine` replaces DEL only and prints other control characters | logic | `FAIL  a blocked request is one printable line` |
| S4 | `src/core/TestHooks.h` | the `--exit-after-render` bound raised from 600000 to 6000000 | logic | `FAIL  anything but plain milliseconds is refused` |
| S5 | `src/core/Links.cpp` | a link of any other scheme is returned unchanged | logic | `FAIL  other schemes and malformed links are refused` |
| S6 | `assets/reader.js` | Ctrl+/ removed from the shortcut table while the settings tooltip still names it | logic | `not ok 1 - every listed shortcut has words, a group, a key test and an action`, then `not ok 2 - every key a string names is a listed shortcut` (`settings.buttonTitle names Ctrl+/, which is not a listed shortcut`) |
| S7 | `src/linux/main.cpp` | a comment names the app LeanBook was copied from | logic | `src/linux/main.cpp:68: names the origin app` |
| S8 | `assets/reader.html` | the reader page links a style sheet on a remote host | window | `LeanBook Linux smoke: FAIL: {"state":"empty",...,"offOrigin":0,"csp":1} refused=0` |

Survivors: none. S3 was first written as `line.push_back(character)`, which did
not compile (`unused variable 'byte'`). The form above compiles and fails the
test. No mutation was run on the Windows host code.

### Measurements

CI run 49421249525, on the CI runners named at the top.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 80 ms (78 to 99) | 815 ms (792 to 831) | 88.7 MiB (87.9 to 91.5) |
| Windows | LeanBook | nothing (empty window) | 89 ms (86 to 105) | 681 ms (608 to 710) | 81.7 MiB (80.0 to 84.0) |
| Linux | LeanDoc 0.6.1 | small.docx | 149 ms (145 to 152) | 545 ms (544 to 550) | 243.8 MiB (242.4 to 246.8) |
| Linux | LeanBook | nothing (empty window) | 143 ms (140 to 147) | 457 ms (407 to 870) | 209.7 MiB (205.3 to 213.0) |

Windows ZIP: 351,284 bytes. LeanDoc 0.6.1's is 1,194,992 bytes.

Misses: on Windows the window became visible 9 ms later than LeanDoc's at
the median (89 against 80 ms); the ranges overlap (86 to 105 against 78 to
99). The first page came 134 ms sooner and the tree peaked 7.0 MiB lower. I
have not found what costs the 9 ms. On Linux every median is lower than
LeanDoc's; one of the five first pages took 870 ms (see the core branch for
the same pattern).

### Known gaps

- English only. No Chinese or Japanese strings yet (step 5).
- The Windows figures are from a CI runner, not from a real PC.

## 2. Add the EPUB core: ZIP in place, package, spine, contents and limits

- Branch: `book/core`, head `1a185fa`
- Base: `book/scaffold`
- Commits:
  - `b44717d` tests only. Built alone in the container, it fails to build:
    `tests/core/CoreTests.cpp:13:10: fatal error: core/Entities.h: No such file or directory`.
  - `041c3fe` the core.
  - `1a185fa` generated books, fuzzing and a macOS build of the core.
- CI: run 49421253010 at `1a185fa`. Windows x64: 7 of 7 tests passed.
  Linux x86-64: 7 of 7. Core under sanitizers and fuzzing: 2 of 2, then
  libFuzzer for 121 seconds. Core on macOS (no host): 2 of 2.

### What changed and why

The portable core that every later step uses, with no interface code and no
Windows or Linux code, so macOS and Android can use it later.

- ZIP: read in place through a byte source, so a book is never loaded whole
  or unpacked to disk. When a book opens, the core checks the number of
  entries, every name, duplicates, the total declared size and every
  entry's compression ratio, so a ZIP bomb fails before anything is
  inflated. Each part is inflated into a buffer of exactly its declared size
  and its CRC is checked.
- Package: container, OPF, manifest, spine with fallbacks, EPUB 2 and 3
  metadata (title, authors with roles, language, identifier, cover),
  `rendition:layout` and Apple's fixed-layout option, and
  `page-progression-direction`.
- Contents from the EPUB 3 nav, else the NCX, else the spine (with a
  notice). Entries past 20,000 or 16 levels are dropped and reported.
- Paths: relative, percent-encoded segment by segment, resolved inside the
  archive only. A path that climbs out is refused. A name that differs only
  in letter case is found unless two entries match.
- XML: a DOCTYPE is accepted, but no external DTD is loaded and no entity
  the book defines is expanded. The 248 HTML 4 named entities such as
  `&nbsp;` work. UTF-16 with or without a byte order mark, a UTF-8 byte
  order mark, and declared Latin-1 or windows-1252 are read.
- DRM: `encryption.xml` with any algorithm other than the two font
  obfuscation methods, a Readium LCP licence or Apple's `sinf.xml` stops the
  book with a plain message. LeanBook never tries to decrypt. Fonts
  obfuscated with the IDPF or Adobe method are restored when read.
- `leanbook-inspect` prints the core's report of a book as JSON.
- miniz 3.1.2 and pugixml 1.16 come unchanged from LeanDoc's `third_party/`
  with their licence files, and are listed in `THIRD_PARTY_NOTICES.md`.
- `docs/SPEC.md` now lists every error, problem and notice code, the DRM
  rule and the font methods.

### Tests

- `leanbook-core`: 105 checks on books built in memory, including a sweep of
  truncated copies (every 3 bytes) and 3,000 seeded byte edits of a book
  (3,771 damaged books tried, 1,063 still opened, none crashed).
- `leanbook-core-books`: 79 checks on 16 books written by
  `tests/fixtures/make_books.py` with Python's zipfile, opened through
  `leanbook-inspect`. The ZIP bomb must be refused in under 2 seconds.
- CI job `core-fuzz`: the core tests under AddressSanitizer and UBSan, then
  120 seconds of libFuzzer on OpenBook and ReadPart, seeded with the small
  generated books. On CI: `Done 60654 runs in 121 second(s)`, peak RSS
  247 MB, no crash.
- CI job `core-macos`: the core and its tests built alone on macOS
  (`macos-26-arm64`), to show it needs no Windows or Linux code.

### Mutation results

Run in a Linux container, not on CI, on the core before the rebase onto
`c4b5ef6`. The rebase changes none of the files mutated here.

Command for each: `cmake --build build --target leanbook_core_tests leanbook-inspect && ctest --test-dir build -R leanbook-core --output-on-failure --timeout 120`. After each was reverted: `100% tests passed, 0 tests failed out of 2`.

| # | File | Mutation | First failing line |
| --- | --- | --- | --- |
| M1 | `src/core/Zip.cpp` | the ratio check when the book opens replaced by `false` | `FAIL  a part compressed more than 100 to 1 fails at open` |
| M2 | `src/core/Paths.cpp` | `..` above the root stays at the root instead of being refused | `FAIL  climbing out of the archive is refused` |
| M3 | `src/core/Xml.cpp` | HTML named entities never mapped (`0u & HtmlEntityCodePoint(name)`) | `FAIL  the NCX gives the contents, with &nbsp; read through its DOCTYPE` |
| M4 | `src/core/Epub.cpp` | an unknown encryption algorithm treated as allowed | `FAIL  content encrypted with AES is DRM, with a plain message` |
| M5 | `src/core/Epub.cpp` | `kIdpfObfuscatedBytes` 1040 changed to 1024 | `FAIL  an IDPF-obfuscated font is restored` |
| M6 | `src/core/Epub.cpp` | `page-progression-direction` compared with `"RTL"` | `FAIL  page-progression-direction rtl is read` |
| M7 | `src/core/Epub.cpp` | the NCX never read | `FAIL  the NCX gives the contents, with &nbsp; read through its DOCTYPE` |
| M8 | `src/core/Zip.cpp` | the letter-case lookup without lowercasing | `FAIL  a path that differs only in letter case and encoding finds its entry; one that climbs out is dropped` |
| M9 | `src/core/Zip.cpp` | the CRC check replaced by `false` | `FAIL  a part whose CRC does not match is refused` |
| M10 | `src/core/Xml.cpp` | UTF-16 LE with a byte order mark decoded as big-endian | `FAIL  a UTF-16LE package with a byte order mark opens` |
| M11 | `src/core/Epub.cpp` | the Readium LCP licence check removed | `FAIL  an LCP licence is DRM` |

Survivors: none. A first form of M2 (`continue` in place of the refusal)
made the test run loop. ctest stopped it at `***Timeout 120.05 sec`. M8 was
first written without `std::string(...)` and did not compile.

### Measurements

CI run 49421253010. The hosts do not use the core yet, so the window is the
scaffold's.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 79 ms (66 to 84) | 641 ms (623 to 693) | 88.2 MiB (87.4 to 92.1) |
| Windows | LeanBook | nothing (empty window) | 77 ms (72 to 89) | 561 ms (493 to 571) | 81.6 MiB (80.9 to 82.5) |
| Linux | LeanDoc 0.6.1 | small.docx | 182 ms (179 to 184) | 690 ms (666 to 697) | 242.2 MiB (240.3 to 247.5) |
| Linux | LeanBook | nothing (empty window) | 181 ms (176 to 189) | 975 ms (546 to 982) | 213.9 MiB (208.8 to 214.3) |

Windows ZIP: 351,843 bytes. LeanDoc 0.6.1's is 1,194,992 bytes.

Miss: on Linux the empty window's first page took 975 ms at the median
against LeanDoc's 690 ms. The five runs were 982, 546, 962, 975 and 976 ms:
four near 0.97 s and one near 0.55 s. This branch adds no code to the hosts,
and the same build of the window on the scaffold branch had a median of
457 ms, with one run of 870 ms. The reading branch also has one such run
(945 ms). In the container, 11 traced runs after a cold start rendered in
307 to 437 ms, so I could not reproduce it there. The reading branch now
records every start-up step and shows which step takes the time (see its
measurements). The cause is not found yet.

### Known gaps

- A spine item that is neither XHTML nor SVG and has no fallback is reported
  as a problem. The reader names it in step 3.
- Contents built from the spine have no titles. The reader numbers them
  instead of reading every chapter for a heading.
- The slow Linux first pages above.

## 3. Read books: chapters from allow lists, served by both hosts

- Branch: `book/reading`, head `60136a6`
- Base: `book/core`
- Commits:
  - `1fc5f80` tests only. Built alone in the container, it fails to build:
    `tests/core/ServeTests.cpp:15:10: fatal error: core/Library.h: No such file or directory`.
  - `396f112` reading.
  - `cdf6277` CI measurements of three books, and screenshots.
  - `abd43ac` a test for handlers on MathML and SVG elements (see R1).
  - `1f271f8`, `5cfd06e`, `be4e222`, `61d4b3d`, `5bf680f`, `8ced080`,
    `9aff912`, `99d38b8` fixes for what CI found (below).
  - `cc52d8c` a new title for the hostile test book. Its old title was a
    line from a well-known novel.
  - `15a0b04` every start-up step kept in the Linux measurements.
  - `60136a6` progress notes.
- CI: run 49475798431 at `60136a6`. Windows x64: 18 of 18 tests passed.
  Linux x86-64: 18 of 18. Core under sanitizers and fuzzing: 3 of 3, then
  libFuzzer: `Done 35691 runs in 121 second(s)`, peak RSS 250 MB, no crash.
  Core on macOS (no host): 3 of 3.

### What changed and why

- Core (`src/core/Serve.*`, `Css.*`): each chapter is parsed and written
  again from an XHTML, SVG and MathML allow list. Scripts, event handlers,
  forms and their controls, frames, objects, embeds, applets, `base`,
  `meta` and templates are removed. An element outside the list keeps its
  text (an object's or a video's fallback). Every URL in a chapter, a style
  attribute, a `<style>` element or a style sheet is resolved inside the
  book. It becomes that part's URL under `/book/<tab>/<generation>/`, or it
  is removed (the keyword `none` in CSS). Web links stay links, marked for
  the browser. Pictures and fonts are served as stored, obfuscated fonts
  restored. Scripts, audio, video and the package files are never served.
- A chapter that is not well-formed is shown as far as it could be read and
  marked. The reader names it above the chapter. A spine item that is
  missing or not content is named the same way, and the rest of the book
  reads.
- `src/core/Library.*`: the open books of a window, shared by both hosts.
  Only the active tab's parts are served. Another tab, an older generation
  or a closed book gets 404.
- Both hosts: books named on the command line or handed to a running window
  open. Open and Ctrl+O show the system's file dialog. Book parts are served
  with `script-src 'none'` and the rest of the policy in `docs/SPEC.md`. A
  web link opens in the browser only when it is clicked, after
  `NormalizeExternalLink`. On Windows the book file is opened so that it can
  still be moved or renamed while it is open, and the request filter covers
  frames and workers as well as the page.
- Reader: one chapter at a time in a frame, sized to the chapter so the
  reader scrolls. The contents with the current chapter highlighted. Next
  and previous chapter by button and by Alt+Page Down and Alt+Page Up.
  Links between chapters and footnote links. Back (Alt+Left or the mouse's
  back button). Right-to-left books (the chapter buttons turn round) and
  vertical Japanese (the chapter is as tall as the view and scrolls from the
  right). The book's language on chapters that state none. Dark themes that
  set text, link and border colours and clear backgrounds, leaving pictures
  as they are. A notice for fixed-layout books.
- A new chapter opens at its start and stays there until the reader first
  scrolls, types, clicks or touches. Layout that moves it before then is
  undone.
- Test hooks: `--screenshot=FILE`, and `LEANBOOK_TEST_THEME` in test runs.

One decision changed from the scaffold's spec, and the spec now says so:
the chapter frame's sandbox is `allow-same-origin allow-scripts`, not
`allow-same-origin` alone. WebKitGTK does not run the reader's own event
listeners in a frame sandboxed without scripts (checked in the container: a
click dispatched in the chapter reached 0 listeners), so links and keys in
a chapter would do nothing on Linux. Chromium runs them either way. The book
still runs nothing: the allow list removes every script and handler, and
the chapter's policy is `script-src 'none'`. Each smoke test adds a script
to the chapter and fails if it runs (mutation R9 shows that check depends
on the policy).

What CI found, and the fixes:

- `1f271f8`: MSVC treats warning C4456 as an error under `/WX`. A local
  named `text` hid another; it is now `windowTitle`.
- `5cfd06e`: WebView2 returns a script's result as JSON, so the Windows
  host prints the probe as a quoted string. The test runner read only the
  object form, so every Windows book test failed. It now reads both.
- `be4e222`: the Windows hostile-book test counted three resources from
  outside the app (in a run since replaced). They were the `url("")` the
  core wrote for removed CSS URLs: never fetched, but Chromium records them
  as resources with empty names, which I confirmed in a local Chromium. A
  removed CSS URL is now the keyword `none`, which is neither fetched nor
  recorded. The same commit fixes an unquoted `src()`, which is
  not a URL, being passed on as `url()`. It is now `none` as well.
- `61d4b3d`, `5bf680f`, `8ced080`, `9aff912`: on Windows the vertical
  Japanese book opened with its title off to the right, not at its start.
  - `61d4b3d`: the chapter grows wider after it is sized. The view now keeps
    its distance from the right edge, where vertical text starts, not the
    left. The probe reports whether a chapter opened at its start
    (`atStart`), and the small and vertical books require it.
  - `5bf680f`: the page was 32 px taller than the view, which brings a
    vertical scroll bar on Windows. A vertical chapter is now fitted to the
    view's height and never scrolls up and down.
  - `8ced080`: the probe reports the sizes behind the start position.
  - `9aff912`: the runner still showed the view at the far left
    (`startGap` 492 of 492) after the reader had put it at the right. I did
    not find what moved it. The reader now holds a new chapter at its start
    until the reader's first wheel, key, pointer or touch. CI runs
    49426978618, 49431326737 and 49432189511 failed with
    `FAIL atStart is 0, expected 1`; the runs since pass.
- `99d38b8`: the Linux runner has no Chinese or Japanese font, so the
  vertical Japanese screenshot showed boxes for the title and no text. The
  Linux CI job now installs `fonts-noto-cjk`. It is for CI only; LeanBook
  ships no font for these languages and uses the system's.

### Tests

- `leanbook-serve`: 94 checks on the allow lists, links, pictures, styles,
  SVG, MathML, entities, broken chapters, served types and the Library.
- `leanbook-host-logic`: book navigation rules, the screenshot flag and the
  smoke verdict.
- `leanbook-{windows,linux}-book-*`, ten per system, through
  `tests/hosts/run_book.py`: small, hostile, broken-chapter, drm, zip-bomb,
  epub2-ncx, arabic-rtl, japanese-vertical, paths and fixed-layout, each
  opened in the real window. The probe checks the page language, no
  resource from outside the app, no policy violation, no refused request,
  content in the chapter, no script, handler, form, frame or object left in
  it, that an injected script does not run, and that the reader hears a
  click in the chapter. The small and vertical books must open at their
  start.
- The hostile book points every remote reference (scripts, images,
  `srcset`, fonts, `@import`, a background, a refresh, `base`, a form, an
  iframe, an object, an embed, a video, SVG, a MathML handler) at a local
  TCP listener run by the test. The test fails if the listener receives any
  connection, if any request is refused or blocked, or if clicking the
  book's web link does not reach the host as exactly one
  `LEANBOOK_EXTERNAL` line.

### Mutation results

Run in a Linux container, not on CI, at `60136a6`.

Core command: `cmake --build build --target leanbook_serve_tests leanbook_core_tests leanbook-inspect && ctest --test-dir build -R 'leanbook-(serve|core)' --output-on-failure --timeout 120`.
Window command: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'leanbook-linux-book' --output-on-failure --timeout 120`.
After each was reverted: `100% tests passed, 0 tests failed out of 18`.

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| R1 | `src/core/Serve.cpp` | the event-handler rule turned off (`continue` replaced by `(void)0`) | core | `FAIL  MathML and SVG elements lose their event handlers and keep their other attributes` |
| R2 | `src/core/Serve.cpp` | `script` taken off the list of elements removed with their content | core | `FAIL  scripts are removed with their text` |
| R3 | `src/core/Css.cpp` | every CSS URL left as the book wrote it | core | `FAIL  style attributes keep their rules but lose remote URLs, however escaped` |
| R4 | `src/core/Serve.cpp` | `IsAllowedDataImage` accepts any URL that is not empty | core | `FAIL  a picture named in other letter case and encoding is found` |
| R5 | `src/core/Serve.cpp` | links of any scheme kept (`true \|\|` before the web scheme test) | core | `FAIL  scripts are removed with their text` (the `javascript:` link survives) |
| R6 | `src/core/Serve.cpp` | the media type a reference needs is ignored | core | `FAIL  a script is never a picture` |
| R7 | `src/core/Serve.cpp` | broken chapters not marked | core | `FAIL  a broken chapter is marked as broken` |
| R8 | `src/core/Library.cpp` | tabs that are not active are served | core | `FAIL  an inactive tab is not served` |
| R9 | `src/linux/LinuxApp.cpp` | book parts sent without their Content Security Policy | window | `leanbook-linux-book-small`: `FAIL the smoke probe failed`; the probe read `"frameScript": 1` (the injected script ran) |
| R10 | `src/core/HostRules.h` | the chapter frame's navigation refused | window | `leanbook-linux-book-small`: `FAIL no smoke result line` (no chapter loaded; the test stopped after 30 s) |
| R11 | `assets/reader.js` | a clicked web link never sent to the host | window | `leanbook-linux-book-hostile`: `FAIL web link lines were [], expected ['LEANBOOK_EXTERNAL http://127.0.0.1:54297/page.html']` |
| R12 | `assets/reader.html` | `allow-scripts` removed from the chapter frame | window | `leanbook-linux-book-small`: `FAIL the smoke probe failed`; the probe read `"heard": 0` |
| R13 | `assets/reader.js` | `scrollToStart` puts every chapter at the left edge, vertical ones too | window | `leanbook-linux-book-japanese-vertical`: `FAIL atStart is 0, expected 1` |

Survivors: none. R1 survived at `396f112`: the HTML and SVG allow lists
drop handlers anyway, but MathML keeps most attributes, and no test had a
handler on a MathML element. `abd43ac` adds that test (and a MathML handler
to the hostile book); R1 now fails as shown. R3 and R6 were first written in
forms that did not compile (an unused parameter); the forms above compile
and fail the tests.

Windows: no mutation was run on the Windows host code. The nearest
evidence is the history above: at `8ced080`, the same code without the
hold, `leanbook-windows-book-japanese-vertical` failed with
`FAIL atStart is 0, expected 1` (run 49432189511).

### Measurements

CI run 49475798431 at `60136a6`, on the CI runners named at the top.
small.epub is 334 KB; thousand-pages.epub is about 300,000 words;
image-heavy.epub is about 30 MB with 24 pictures, six of them (1000 by
680) in its first chapter. All three come from `tests/fixtures/make_books.py`.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 88 ms (76 to 103) | 821 ms (764 to 851) | 90.4 MiB (87.4 to 92.7) |
| Windows | LeanBook | nothing (empty window) | 84 ms (78 to 172) | 722 ms (673 to 906) | 84.8 MiB (82.3 to 85.1) |
| Windows | LeanBook | small.epub | 95 ms (74 to 102) | 792 ms (760 to 798) | 86.3 MiB (85.4 to 88.1) |
| Windows | LeanBook | thousand-pages.epub | 92 ms (81 to 96) | 767 ms (733 to 815) | 88.6 MiB (86.9 to 92.2) |
| Windows | LeanBook | image-heavy.epub | 86 ms (77 to 88) | 886 ms (874 to 975) | 94.1 MiB (92.0 to 107.3) |
| Linux | LeanDoc 0.6.1 | small.docx | 192 ms (187 to 194) | 754 ms (744 to 772) | 244.6 MiB (240.5 to 247.8) |
| Linux | LeanBook | nothing (empty window) | 188 ms (187 to 193) | 611 ms (554 to 1012) | 212.2 MiB (207.1 to 214.2) |
| Linux | LeanBook | small.epub | 189 ms (188 to 192) | 1070 ms (730 to 1092) | 220.9 MiB (219.5 to 223.2) |
| Linux | LeanBook | thousand-pages.epub | 190 ms (186 to 193) | 785 ms (733 to 1105) | 227.5 MiB (226.5 to 229.0) |
| Linux | LeanBook | image-heavy.epub | 191 ms (186 to 194) | 857 ms (839 to 1192) | 256.6 MiB (251.9 to 259.2) |

Windows ZIP: 488,058 bytes, against LeanDoc 0.6.1's 1,194,992. Inside it:
`LeanBook.exe` 569,856 bytes, `WebView2Loader.dll` 164,192, five IBM Plex
fonts 106,248, the reader's HTML, CSS and scripts 80,138 (sizes before
compression).

Against LeanDoc with a small document, LeanBook with the small book:

- Windows: first page 29 ms sooner and the tree 4.1 MiB lower at the
  median. Miss: the window became visible 7 ms later (95 against 88 ms);
  the ranges overlap (74 to 102 against 76 to 103). I have not found what
  costs those 7 ms.
- Linux: window visible 3 ms sooner and the tree 23.7 MiB lower. Miss: the
  first page took 1070 ms at the median against 754 ms. The five runs were
  1077, 1070, 1092, 735 and 730 ms. The two fast runs beat every LeanDoc
  run (744 to 772 ms); the three slow ones are about 0.35 s later.

Where the Linux time goes. `15a0b04` keeps every timing step of every run.
In all 20 LeanBook runs the window was visible by 194 ms and the request
filter was ready by 225 ms. The difference is the next step, from starting
the web view to the reader page reporting that it runs (`reader-ready`):
459 to 539 ms in the 12 fast runs, 933 to 1007 ms in the 8 slow ones.
LeanDoc's 5 runs reached `webview-ready` between 650 and 679 ms, none slow;
none of its 15 runs on these three branches were slow. In that step
LeanBook's set-up differs from LeanDoc's in two ways: the request filter
added to the web view, and the network session's proxy pointed at a closed
port. I have not tested whether either causes the slow runs. In the
container no run was slow.

Update after the review: two measurement-only CI runs on a scratch branch,
`book/scratch-linux-startup`, measured the small book 20 times in each
form, five runs at a time, taking turns on one runner. A run counts as
slow when it is more than 200 ms above the slowest run without the filter
in the same CI run.

| CI run | Form | First page | Slow runs | Peak private memory, median |
| --- | --- | --- | --- | --- |
| 49528697576 | as built | 670 ms (603 to 1033) | 9 of 20 | 222.3 MiB |
| 49528697576 | request filter off | 623 ms (602 to 656) | 0 of 20 | 227.1 MiB |
| 49528697576 | closed proxy off | 640.5 ms (601 to 1051) | 9 of 20 | 221.7 MiB |
| 49530224887 | as built | 763.5 ms (708 to 1153) | 4 of 20 | 221.5 MiB |
| 49530224887 | request filter off | 744.5 ms (688 to 797) | 0 of 20 | 227.7 MiB |
| 49530224887 | filter added before the web view exists | 755.5 ms (715 to 1159) | 4 of 20 | 219.9 MiB |
| 49530224887 | compiled filter loaded from its store | 763 ms (743 to 1137) | 3 of 20 | 222.4 MiB |

The request filter causes the slow runs; the closed proxy does not. The
two ways of keeping the filter that were tried do not help. Without the
filter the tree peaked about 5 to 6 MiB higher; I have not looked into
why. A fix is proposed and waits for an answer; this branch is unchanged.

What costs most: the image-heavy book. Its first page took 886 ms on
Windows and 857 ms on Linux at the median. Its tree peaked at 94.1 MiB on
Windows (107.3 MiB in the worst run) and 256.6 MiB on Linux, 12.0 MiB above
LeanDoc with its small document, because the six pictures of its first
chapter are decoded in the web process.

### Screenshots

From CI run 49475798431 at `60136a6`, the `windows` and `linux`
artifacts, each made by `tests/perf/screenshots.py`: `epub2-ncx`
("Letters from the Orchard" by Wren Abbott), `arabic-rtl` ("حديقة الفانوس" by سلمى ناصر) and
`japanese-vertical` ("灯台守の手紙" by 青木 澄), each in Light and Dark.
Every title, author and sentence is invented by
`tests/fixtures/make_books.py`.

### New strings

All in English. No Chinese or Japanese strings yet (step 5). New keys:
`contents.*`, `book.label`, `chapter.*`, `notice.fixedLayout`,
`notice.contentsTruncated`, `error.*`, `shortcut.open`,
`shortcut.nextChapter`, `shortcut.previousChapter`, `shortcut.back`,
`shortcut.group.reading`. `open.title` now names Ctrl+O, which works.

### Known gaps

- One chapter at a time: no continuous scrolling into the next chapter yet,
  no paged view, no remembered place, no text options, no find, no tabs and
  no drag and drop (step 4).
- Footnotes are followed as links. They do not open in a pop-up.
- In the dark themes, a picture drawn in black on a transparent background
  can be hard to see, because pictures are not changed.
- A book font is used when the book's CSS names it. The choice between book
  and reader fonts comes with the text options.
- What moved the vertical chapter on the Windows runner is not known. The
  hold covers it, but a real Windows PC has not been tried.
- A Linux system without a Chinese or Japanese font shows boxes for those
  books, as other apps do.
- In the Linux screenshot of the vertical book, the Japanese comma and full
  stop sit at the start of the next cell instead of at the top right of
  their own, as Windows draws them. Not looked into yet.
- The Linux slow first pages and the 7 ms Windows window miss above.
- All Windows checks ran on a CI runner. Nobody has opened a book on a real
  Windows or Linux PC, used a screen reader with it, or tried a high
  contrast theme.

## 4. Open books as tabs, remember places, add text options, and guard Linux requests

Step 4, first part.

- Branch: `book/features`, head `da7f37d`
- Base: `book/reading`
- Commits:
  - `afb187a` tests only for the first chapter. It fails in CI (run
    49530281256) on both systems:
    `HostLogicTests.cpp(143,15): error C2039: 'ChapterLine': is not a member of 'leanbook::host_rules'`
    on Windows and `HostLogicTests.cpp:143:15: error: ‘ChapterLine’ is not a member of ‘hr’`
    on Linux.
  - `a3ec461` each chapter change carries its cause.
  - `47b0fb5` the fresh-profile test checks that the new profile was used.
  - `65dbe76` progress notes.
  - `4d62e7b` tests only for the Linux request guard. CI run 49566675141
    fails on both systems: Linux at configure,
    `CMake Error at cmake/Hosts.cmake:233 (add_test): ... No target "leanbook_request_guard"`,
    and Windows with
    `HostLogicTests.cpp(143,15): error C2039: 'IsGuardedRequestAllowed': is not a member of 'leanbook::host_rules'`.
  - `be180d4` the request guard, in place of the content filter. CI run
    49567511638: Windows 20 of 20, Linux 24 of 24.
  - `613644b` tests only for tabs, places, text options and drops. CI run
    49569324820 fails on both systems:
    `HostLogicTests.cpp:142:15: error: ‘IsBookFileName’ is not a member of ‘hr’`
    on Linux and
    `HostLogicTests.cpp(142,15): error C2039: 'IsBookFileName': is not a member of 'leanbook::host_rules'`
    on Windows.
  - `7e982d4` tabs, places, text options and drops. CI run 49569683556:
    Windows failed `leanbook-windows-book-fresh-profile` in 1 of 3
    launches, with the vertical book at its far left.
  - `6e99a7c` the reading area is watched for size changes and the start is
    held through them; the fresh-profile test opens the book 6 times and
    reports the hold. CI run 49571688505: Windows failed again, and the
    probe read hold `start` and a view at 0, the far left.
  - `da7f37d` the vertical reading area runs right to left, so a vertical
    chapter's start is scroll offset 0 on both engines.
- CI: run 49590749395 at `da7f37d`. Windows x64: 27 of 27 tests passed.
  Linux x86-64: 31 of 31. Core under sanitizers and fuzzing: 3 of 3, then
  libFuzzer: `Done 42327 runs in 121 second(s)`, no crash. Core on macOS (no
  host): 3 of 3.

### What changed and why

**The first chapter.** On a real PC the vertical test book once opened at
its third chapter, on a first launch with a new profile. No code path picks
a chapter without input, so the start is now checked and every chapter
change can be traced:

- Each chapter change carries its cause: `open`, `next`, `previous`,
  `contents`, `link`, `back`, `place` or `tab` (and `find` from the next
  branch). In a test run, or with
  `--trace-timing`, the host prints it as `LEANBOOK_CHAPTER <index> <cause>`.
  Only these causes are printed, so a page cannot add other text to the
  output. `LeanBook.exe --trace-timing book.epub > trace.txt` on a PC shows
  what chose each chapter.
- Every book test requires exactly one `<first> open` line for the first
  linear chapter. A new generated book, `cover-first` ("The Glass Ferry"
  by Lio Marsh), puts a non-linear cover before three chapters and must
  open at its second spine item.
- A test opens the vertical book on a new profile 6 times and checks that
  each new profile was used.

**The Linux request guard (option A).** The step 3 experiments showed that
WebKit's content filter made some Linux starts about 0.4 s slower. The
filter is replaced by a WebKit web process extension,
`libleanbook-request-guard.so`. It lets a page ask only for the app origin
(`leanbook://app/`), its blobs, `data:` and `about:` URLs, and stops every
other request before it is sent.

- It loads from `lib/leanbook/web-process-extension/`, found from
  `/proc/self/exe` at a relative path fixed by the build
  (`LEANBOOK_GUARD_DIRECTORY`), never from an environment variable or a
  search path. That folder holds nothing else.
- It fails closed. If the file is missing, the window refuses at once and
  says so. If the guard has not reported within 15 seconds, the window
  refuses everything it held. Either way no page loads.
- The closed proxy stays as a second barrier.

The gate, as agreed: a measurement-only CI run on the scratch branch
`book/scratch-linux-guard`, run 49564772909, opened the small book 20
times in each form, five runs at a time, taking turns on one runner. A run
counts as slow when it is more than 200 ms above the slowest run with no
barrier.

| Form | First page | Slow runs | Peak private memory, median |
| --- | --- | --- | --- |
| no barrier | 599 ms (584 to 629) | 0 of 20 | 226.2 MiB |
| content filter, as in step 3 | 610.5 ms (599 to 1017) | 1 of 20 | 222.2 MiB |
| request guard | 607.5 ms (588 to 634) | 0 of 20 | 221.3 MiB |

No guard run was slow, so the guard was applied. The hostile book still
sees zero connections with the filter gone. Four new tests cover the
guard: present, missing, broken (a file that is not a library), and
wiring (a page with no policy asks a local listener for a style sheet, a
picture, a script and a fetch; every one must be stopped and named).

**Tabs and drops.** Each opened book is a tab. A book whose key is already
open comes forward instead of opening twice. Only the shown tab's chapter
is loaded, and the host serves only that tab's parts. A dropped `.epub`
opens as a tab; any other dropped file is refused with a message.

**The remembered place** (`docs/SPEC.md` section 7). The key is the
FNV-1a 64-bit hash of the package identifier and the package document, so
the place follows a moved or renamed file. The place is
`v1;<spine>;<element path>;<offset>`, the first visible character. It is
saved 0.4 s after the view stops moving, when a chapter loads and when a
book or tab is left, in `places.txt` (at most 1,000 books, no book text).
The view is held on the place through a change of text size, spacing,
font, width or window size until the reader scrolls, types, clicks or
touches. Settings has "Forget all reading positions".

**Text options.** Text size (Ctrl++, Ctrl+-, Ctrl+0), line spacing, page
width, and the book's font or the reader's serif or sans. They are saved
with the other settings. The five themes were already in place.

**Vertical chapters.** The Windows runner moved a new vertical chapter to
its far left after the reader had placed it at its start. Holding the start
was not enough (above). The reading area of a vertical chapter now runs
right to left, so its start is scroll offset 0 on both engines, and the
probe measures from the right.

### Tests

- `leanbook-core`: places (the store, its limits, a bad line dropped) and
  the book key, including a renamed copy of a book.
- `leanbook-host-logic`: the chapter line, `IsBookFileName`,
  `IsGuardedRequestAllowed`, and the reading options.
- Linux: `leanbook-linux-guard-{present,missing,broken,wiring}`.
- Both systems: `scenario-tabs`, `scenario-same-book`, `scenario-place`,
  `scenario-clear-places`, `scenario-text-options`, `scenario-drop`,
  `scenario-drop-not-book`, run by `tests/hosts/run_scenario.py` with
  `LEANBOOK_TEST_ACTIONS`.

### Mutation results

All run in a Linux container, not on CI. After each was reverted the whole
suite passed: F at `a3ec461` (20 of 20), A at `da7f37d` (31 of 31), G at
`cb42a59` on the docs branch, whose guard code is the code this branch adds
(50 of 50).

First chapter, F1 to F5. Window command:
`cmake --build build && dbus-run-session -- ctest --test-dir build -R 'leanbook-linux-book-(small|cover-first|fresh-profile)' --output-on-failure --timeout 120`.
Logic command:
`cmake --build build --target leanbook_host_logic_tests && ctest --test-dir build -R 'leanbook-host-logic' --output-on-failure --timeout 120`.

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| F1 | `assets/reader.js` | a new book opens at its last spine item | window | `leanbook-linux-book-small`: `FAIL chapter lines were ['LEANBOOK_CHAPTER 4 open'], expected ['LEANBOOK_CHAPTER 0 open']` |
| F2 | `assets/reader.js` | the loop that skips non-linear items replaced by `while (false)` | window | `leanbook-linux-book-cover-first`: `FAIL chapter lines were ['LEANBOOK_CHAPTER 0 open'], expected ['LEANBOOK_CHAPTER 1 open']` |
| F3 | `assets/reader.js` | Next run twice right after a book opens (the chapter-3 symptom) | window | `leanbook-linux-book-small`: `FAIL chapter lines were ['LEANBOOK_CHAPTER 0 open', 'LEANBOOK_CHAPTER 1 next', 'LEANBOOK_CHAPTER 2 next'], expected ['LEANBOOK_CHAPTER 0 open']` |
| F4 | `src/core/HostRules.h` | `ChapterLine` prints any cause that is not empty | logic | `FAIL  any other cause is not printed` |
| F5 | `assets/reader.js` | the reader no longer marks the chapter it shows | window | `leanbook-linux-book-small`: `FAIL chapter is -1, expected 0` |

Features, A1 to A11:

Commands:

- c1: `cmake --build build && ctest --test-dir build -R 'leanbook-(core|serve)$' --output-on-failure --timeout 120`
- c2: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-same-book' --output-on-failure --timeout 180`
- c3: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-place$' --output-on-failure --timeout 180`
- c4: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-clear-places' --output-on-failure --timeout 180`
- c5: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-text-options' --output-on-failure --timeout 180`
- c6: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-drop-not-book' --output-on-failure --timeout 180`
- c7: `cmake --build build && ctest --test-dir build -R 'leanbook-host-logic' --output-on-failure --timeout 120`
- c8: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'book-(japanese|fresh)' --output-on-failure --timeout 180`
- c9: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-tabs' --output-on-failure --timeout 180`

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| A1 | `src/core/Places.cpp` | the places file keeps more than 1,000 books | c1 | `FAIL  at most 1,000 books are kept, the oldest dropped first` |
| A2 | `src/core/Places.cpp` | a place 65 elements deep is accepted | c1 | `FAIL  an element path deeper than 64 is refused` |
| A3 | `src/core/Library.cpp` | the saved place is looked up under the wrong key | c1 | `FAIL  a saved place goes with its book, whatever the file is called` |
| A4 | `assets/reader.js` | the same book opens twice | c2 | `FAIL launch 1: tabs is 2, expected 1` |
| A5 | `assets/reader.js` | the reader never sends its place to the host | c3 | `FAIL launch 2: chapter is 0, expected 2` |
| A6 | `src/linux/LinuxApp.cpp` | Forget all reading positions forgets nothing | c4 | `FAIL launch 2: chapter is 2, expected 0` |
| A7 | `assets/reader.js` | the text size is ignored | c5 | `FAIL launch 1: paragraph is 18px, expected 1.5 x 18px` |
| A8 | `src/linux/LinuxApp.cpp` | a dropped file that is not a book is opened | c6 | `FAIL launch 1: status is 'notes.txt could not be opened. This file is not an EPUB book.', expected 'LeanBook opens .epub files.'` |
| A9 | `src/core/ReaderSettings.h` | a reading option takes any value | c7 | `FAIL  a value or name outside the lists changes nothing` |
| A10 | `assets/reader.css` | the vertical reading area is left to right again | c8 | `FAIL atStart is 0, expected 1` |
| A11 | `assets/reader.js` | a tab shown again is reported as a remembered place | c9 | `FAIL launch 1: chapter lines were ['0 open', '0 open', '0 open', '2 contents', '0 place', '2 place', '0 place'], expected ['0 open', '0 open', '0 open', '2 contents', '0 tab', '2 tab', '0 tab']` |

The request guard, G1 to G5:

Commands:

- c1: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'leanbook-(host-logic|linux-guard-|linux-book-hostile)' --output-on-failure --timeout 180`

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| G1 | `src/linux/RequestGuard.cpp` | the guard lets every request through | c1 | `leanbook-linux-guard-wiring: FAIL the guard did not stop http://127.0.0.1:45729/guard.css; blocked lines were []` |
| G2 | `src/core/HostRules.h` | a blob of any origin is let through | c1 | `leanbook-host-logic: FAIL  the guard stops every other request` |
| G3 | `src/linux/LinuxApp.cpp` | a missing guard file is not refused | c1 | `leanbook-linux-guard-missing: FAIL no line saying 'the request guard is missing'` |
| G4 | `src/linux/LinuxApp.cpp` | a guard that never starts is not refused | c1 | `leanbook-linux-guard-broken: FAIL no line saying 'the request guard did not start'` |
| G5 | `src/linux/LinuxApp.cpp` | the web view is not told where the guard is | c1 | `leanbook-linux-book-hostile: FAIL no smoke result line` |

Survivors: none. Windows: no mutation was run on the Windows host code;
the Windows scenario tests run the same reader code.

### Measurements

CI run 49590749395 at `da7f37d`, on the CI runners named at the top.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 69 ms (64 to 69) | 601 ms (569 to 639) | 89.0 MiB (87.6 to 93.2) |
| Windows | LeanBook | nothing (empty window) | 64 ms (56 to 73) | 526 ms (482 to 553) | 82.5 MiB (82.3 to 85.5) |
| Windows | LeanBook | small.epub | 72 ms (68 to 74) | 595 ms (569 to 607) | 86.2 MiB (85.6 to 88.6) |
| Windows | LeanBook | thousand-pages.epub | 70 ms (55 to 74) | 582 ms (557 to 626) | 88.2 MiB (87.2 to 90.1) |
| Windows | LeanBook | image-heavy.epub | 63 ms (54 to 70) | 664 ms (657 to 666) | 94.6 MiB (91.5 to 96.0) |
| Linux | LeanDoc 0.6.1 | small.docx | 193 ms (189 to 196) | 733 ms (730 to 748) | 243.8 MiB (239.8 to 244.9) |
| Linux | LeanBook | nothing (empty window) | 194 ms (186 to 197) | 582 ms (558 to 591) | 211.5 MiB (206.9 to 215.8) |
| Linux | LeanBook | small.epub | 189 ms (187 to 194) | 708 ms (692 to 720) | 223.0 MiB (218.2 to 227.3) |
| Linux | LeanBook | thousand-pages.epub | 192 ms (189 to 199) | 764 ms (738 to 770) | 230.2 MiB (229.8 to 232.0) |
| Linux | LeanBook | image-heavy.epub | 194 ms (188 to 195) | 823 ms (818 to 833) | 263.2 MiB (262.1 to 266.7) |

Windows ZIP: 549,385 bytes, against LeanDoc 0.6.1's 1,194,992.

Against LeanDoc with a small document, LeanBook with the small book:

- Windows: first page 6 ms sooner and the tree 2.8 MiB lower at the
  median. Miss: the window became visible 3 ms later (72 against 69 ms),
  with overlapping ranges (68 to 74 against 64 to 69).
- Linux: the window 4 ms sooner, the first page 25 ms sooner and the tree
  20.8 MiB lower. With the guard, no LeanBook run in this table was slow.

What costs most: the image-heavy book, 664 ms to its first page on Windows
and 94.6 MiB at the median; on Linux 263.2 MiB, 19.4 MiB above LeanDoc with
its small document, because the first chapter's six pictures are decoded in
the web process.

### Screenshots

In the `windows` and `linux` artifacts of run 49590749395: `epub2-ncx`
("Letters from the Orchard" by Wren Abbott), `arabic-rtl` ("حديقة الفانوس"
by سلمى ناصر) and `japanese-vertical` ("灯台守の手紙" by 青木 澄), each in
Light and Dark. All three are invented by `tests/fixtures/make_books.py`.

### New strings

All in English; Chinese and Japanese come in step 5. New keys:
`shortcut.group.tabs`, `shortcut.group.text`, `shortcut.nextTab`,
`shortcut.previousTab`, `shortcut.closeTab`, `shortcut.tabByPosition`,
`shortcut.lastTab`, `shortcut.largerText`, `shortcut.smallerText`,
`shortcut.resetText`, `tabs.label`, `tabs.closeTitle`, `text.*` (20 keys),
`places.label`, `places.note`, `places.clear`, `places.cleared`,
`error.notOpened`.

### Known gaps

- The paged view and Find come on the next branch.
- What moved the vertical chapter on the Windows runner was not found. The
  right-to-left reading area makes the start offset 0, so the move no
  longer matters, but a real Windows PC has not been tried.
- In the Linux screenshot of the vertical book, the Japanese comma and full
  stop sit at the start of the next cell instead of the top right of their
  own (from step 3).

## 5. Add the paged view and Find across the book

Step 4, second part.

- Branch: `book/paged-find`, head `b1a8bfb`
- Base: `book/features`
- Commits:
  - `3945539` tests only. CI run 49595361498 fails on both systems:
    `tests/core/FindTests.cpp:16:10: fatal error: core/Find.h: No such file or directory`
    on Linux and
    `FindTests.cpp(16,10): error C1083: Cannot open include file: 'core/Find.h': No such file or directory`
    on Windows. (`08dc6f7`, run 49594530179, was a first try at this commit
    that took some code with it by mistake; it was replaced before any
    other commit was built on it.)
  - `8a76b84` the paged view and Find. CI run 49596691646: Windows failed
    `leanbook-reader-unit` (the Find cases were checked out with CR LF),
    `scenario-paged-columns` and `scenario-find`.
  - `5e5a730` more tests (below), the CR LF fix with `.gitattributes`, and
    more probe fields. Its run, 49599738908, was cancelled by the next push.
  - `dcc8831` the page is measured again when the sheet changes size. CI run
    49602040910: `scenario-paged-columns` fixed; Windows `scenario-find`
    still failed with the chapter frame 547 px tall.
  - `46ab40d` the probe reports the frame's and the chapter's heights. CI
    run 49604199374 green. (`444819b` was the same commit with two step 5
    files in it by mistake; amended before any other commit was built on
    it.)
  - `71b4bb6` the frame is measured again 100, 300 and 1,000 ms after a
    chapter loads, and the Find test repeats the case. CI run 49606820702:
    Windows `scenario-find` failed; the probe had run before the later
    measurements.
  - `b1a8bfb` the Find test waits for the view to settle (`wait:1500`).
- CI: run 49608468547 at `b1a8bfb`. Windows x64: 38 of 38 tests passed.
  Linux x86-64: 42 of 42. Core under sanitizers and fuzzing: 4 of 4, then
  libFuzzer: `Done 40006 runs in 121 second(s)`, no crash. Core on macOS (no
  host): 4 of 4.

### What changed and why

**The paged view** (`docs/SPEC.md` section 7). The chapter's own document
is laid out in CSS columns as tall as the page, and its frame shows one
page at a time by scrolling that document. Two columns show for horizontal
text when each column can be at least 280 px wide. Pages run left to
right, right to left when the chapter is right to left, and downwards in
vertical text, which has one column. The next page after a chapter's last
is the next chapter's first, and the previous page before a chapter's
first is the last page of the chapter before. Keys, the wheel (one page per
movement), the page buttons and a click in the page's margin turn pages. A
view moved by a selection or another scroll settles on the nearest page.
The place is the same as in
the scrolling view, so a change of view, text size or window keeps it.

WebKit lays out no columns for `column-count: 1` alone, so `column-width`
is set too.

**Find** (`docs/SPEC.md` section 10). The core reads every chapter of the
spine in order, as the reader receives it, and keeps only the matches: at
most 500, with 40 characters of context on each side. Upper and lower case
match in Latin, Greek and Cyrillic, curly quotes match straight ones, and a
run of white space matches one space. The reader lists the results under
each chapter's name; choosing one opens its chapter and finds match number
N again by the same rules (`assets/find.js`). Both sides pass the cases in
`tests/fixtures/find-cases.txt`. The match is selected, highlighted with the
CSS Highlight API, and held a third of the way down the view.

**The frame height on Windows.** In the Windows Find test the chapter frame
was once 547 px tall when its chapter was 2,545 px. The reader now measures
the frame again after a chapter loads, and the test waits for the view to
settle. The cause was not found.

### Tests

- `leanbook-find`: 72 checks of the core's folding, matching, limits and
  context; the shared cases file.
- `leanbook-reader-unit`: `find.test.mjs`, the same cases in the reader.
- Both systems: `scenario-paged`, `scenario-paged-keys` (ends on page 3
  after three wheel movements), `scenario-paged-snap`,
  `scenario-paged-chapters`, `scenario-paged-columns`,
  `scenario-paged-vertical`, `scenario-paged-rtl`, `scenario-find` (opens
  the thousand-page book a second time; result 30), `scenario-find-paged`,
  `scenario-find-none`.
- `leanbook-inspect --find` for a timing of the core alone.

### Mutation results

Run in a Linux container, not on CI. After each was reverted the whole
suite passed, 42 of 42.

Commands:

- c1: `cmake --build build && ctest --test-dir build -R 'leanbook-find$' --output-on-failure --timeout 120`
- c2: `cmake --build build && ctest --test-dir build -R 'leanbook-reader-unit' --output-on-failure --timeout 120`
- c3: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-paged($|-chapters|-keys)' --output-on-failure --timeout 180`
- c4: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-paged($|-keys)' --output-on-failure --timeout 180`
- c5: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-paged-chapters' --output-on-failure --timeout 180`
- c6: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-paged-(rtl|vertical)' --output-on-failure --timeout 180`
- c7: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-find$' --output-on-failure --timeout 180`
- c8: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-find' --output-on-failure --timeout 180`
- c9: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-paged-keys' --output-on-failure --timeout 180`
- c10: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-paged-snap' --output-on-failure --timeout 180`

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| B1 | `src/core/Find.cpp` | Greek capitals no longer match small letters in the core | c1 | `FAIL  folding ΑΒΓ ΣΩ αβγ σω gives [ΑΒΓ ΣΩ]` |
| B2 | `src/core/Find.cpp` | style elements in the body are searched | c1 | `FAIL  seven matches: four, none, two, one; got 8` |
| B3 | `src/core/Find.cpp` | matches overlap | c1 | `FAIL  matches do not overlap` |
| B4 | `src/core/Find.cpp` | one result past the limit is kept | c1 | `FAIL  the result limit stops the search and says so` |
| B5 | `src/core/Find.cpp` | a query over 1,000 bytes is searched | c1 | `FAIL  more than 1,000 bytes are refused` |
| B6 | `assets/find.js` | the reader no longer folds curly single quotes | c2 | `not ok 1 - queries fold exactly as the core folds them` |
| B7 | `assets/reader.js` | the column width is left out, as at first | c3 | `FAIL launch 1: chapter is 3, expected 1` |
| B8 | `assets/reader.js` | a horizontal page turn does not move the chapter's view | c4 | `FAIL launch 1: view moved 0px, expected page 2 x 624px` |
| B9 | `assets/reader.js` | the page before a chapter's first is the previous chapter's first | c5 | `FAIL launch 1: page 0 of 30, expected the last` |
| B10 | `assets/reader.js` | Left and Right ignore the book's direction | c6 | `FAIL launch 1: page is 0, expected 1` |
| B11 | `assets/reader.js` | the view does not move to the result | c7 | `FAIL launch 3: the match is not in view` |
| B12 | `src/linux/LinuxApp.cpp` | the host ignores find requests | c8 | `FAIL launch 1: findShown is 0, expected 1` |
| B13 | `assets/reader.js` | one wheel movement can turn more than one page | c9 | `FAIL launch 1: page is 5, expected 3` |
| B14 | `assets/reader.js` | a page moved by a selection is snapped back | c10 | `FAIL launch 1: page is 0, expected 2` |

Survivors: none now. At `8a76b84` B8, B11, B13 and B14 survived: no test
checked that a horizontal page turn moved the view, that the result was in
view, that one wheel movement turned one page, or that a selection's
scroll snapped back. `5e5a730` adds those checks; B8, B11 and B14 then
failed, and B13 failed once the three-movement wheel step was put at the
end of the test, where Home no longer reset the page. B11 was run again at
`b1a8bfb`, after its line changed, and failed as shown.

### Measurements

CI run 49608468547 at `b1a8bfb`.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 65 ms (64 to 70) | 612 ms (587 to 634) | 88.7 MiB (87.8 to 90.3) |
| Windows | LeanBook | nothing (empty window) | 61 ms (58 to 85) | 525 ms (513 to 536) | 83.1 MiB (82.4 to 85.8) |
| Windows | LeanBook | small.epub | 67 ms (59 to 82) | 589 ms (562 to 617) | 86.0 MiB (85.5 to 88.9) |
| Windows | LeanBook | thousand-pages.epub | 66 ms (59 to 74) | 562 ms (520 to 590) | 88.2 MiB (86.9 to 89.4) |
| Windows | LeanBook | image-heavy.epub | 63 ms (57 to 71) | 699 ms (659 to 710) | 94.4 MiB (91.8 to 96.9) |
| Linux | LeanDoc 0.6.1 | small.docx | 156 ms (154 to 164) | 566 ms (556 to 606) | 245.9 MiB (243.5 to 248.3) |
| Linux | LeanBook | nothing (empty window) | 147 ms (143 to 151) | 458 ms (440 to 464) | 212.6 MiB (208.5 to 214.8) |
| Linux | LeanBook | small.epub | 147 ms (146 to 164) | 539 ms (531 to 551) | 230.3 MiB (230.2 to 231.4) |
| Linux | LeanBook | thousand-pages.epub | 149 ms (146 to 150) | 569 ms (551 to 574) | 233.1 MiB (228.7 to 236.7) |
| Linux | LeanBook | image-heavy.epub | 146 ms (144 to 147) | 636 ms (625 to 643) | 263.0 MiB (262.7 to 266.9) |

Windows ZIP: 568,903 bytes, against LeanDoc 0.6.1's 1,194,992.

Against LeanDoc with a small document, LeanBook with the small book:

- Windows: first page 23 ms sooner and the tree 2.7 MiB lower. Miss: the
  window became visible 2 ms later (67 against 65 ms), with overlapping
  ranges (59 to 82 against 64 to 70).
- Linux: the window 9 ms sooner, the first page 27 ms sooner and the tree
  15.6 MiB lower.

Find in the core (`leanbook-inspect --find`, in the Linux container): a
full scan of the thousand-page book took 35 to 50 ms. In CI the probe timed
the search in `scenario-find` at 31 ms on Linux; it stops at 500 results.

### Screenshots

In the artifacts of run 49608468547: the three books of step 4a in Light
and Dark, plus `paged` (the thousand-page book, "A Thousand Quiet Pages" by
Ilse Marrow, in two columns) and `find` (the small book, "The Lantern
Keeper" by Mara Quill, with result 2 chosen). These are the step 4
screenshots in the final report.

### New strings

All in English. New keys: `view.*` (8 keys), `page.previous`, `page.next`,
`page.position`, `find.*` (11 keys), `shortcut.group.pages`,
`shortcut.nextPage`, `shortcut.previousPage`, `shortcut.lineDown`,
`shortcut.lineUp`, `shortcut.pageRight`, `shortcut.pageLeft`,
`shortcut.chapterStart`, `shortcut.chapterEnd`, `shortcut.group.find`,
`shortcut.find`, `shortcut.nextResult`, `shortcut.previousResult`.

### Known gaps

- Vertical text in the paged view has one column, and its pages run
  downwards.
- The Windows frame height (above) is worked round, not explained.
- Footnotes are followed as links; they do not open in a pop-up.

## 6. Add Simplified Chinese and Japanese, F6 and screen reader names

Step 5.

- Branch: `book/languages`, head `1ef04c3`
- Base: `book/paged-find`
- Commits:
  - `e5d742b` tests only. CI run 49610505375 fails on both systems:
    `tests/hosts/HostLogicTests.cpp:7:10: fatal error: core/HostText.h: No such file or directory`
    on Linux and
    `HostLogicTests.cpp(7,10): error C1083: Cannot open include file: 'core/HostText.h': No such file or directory`
    on Windows.
  - `1ef04c3` the languages, the keyboard and the names.
- CI: run 49612420286 at `1ef04c3`. Windows x64: 45 of 45 tests passed.
  Linux x86-64: 48 of 48. Core under sanitizers and fuzzing: 4 of 4, then
  libFuzzer: `Done 52926 runs in 121 second(s)`, no crash. Core on macOS (no
  host): 4 of 4.

### What changed and why

(`docs/SPEC.md` section 11.)

- **One string table.** `assets/text.js` holds every string in English,
  Simplified Chinese and Japanese: 145 keys in each, with the same
  placeholders. The hosts' own strings (the Open dialog, the file type name
  and the messages shown when the reader cannot start) are the `host.*`
  keys of the same table. `scripts/host-text.mjs` writes them into the
  hosts at build time (`src/core/HostText.h`), so there is no second table.
- **Choosing a language.** Settings offer System, English, 简体中文 and
  日本語. A change applies in place: open books stay open where they are,
  and the results of Find are listed again in the new language. The hosts
  no longer reload the page for it.
- **Keyboard.** F6 and Shift+F6 move between the toolbar, the tabs, the
  contents (or the results of Find) and the book. The contents and the
  results are one Tab stop each; the arrow keys, Home and End move through
  them.
- **Screen readers.** Every control has a name. The chapter frame is named
  by the chapter's title. Text from a book (its title, author, contents and
  the context of results) carries the book's language. A page turn and a
  change of text size are announced, and buttons state their keys
  (`aria-keyshortcuts`).
- **Windows high contrast.** Under forced colours the controls keep
  visible borders; the current chapter, result and tab are underlined
  rather than shown by colour alone; results use the system's highlight
  colours. The Windows test turns forced colours on through the DevTools
  protocol (`Emulation.setEmulatedMedia`) when
  `LEANBOOK_TEST_FORCED_COLORS=1`. WebKitGTK has no forced colours mode.

### Tests

- `leanbook-reader-unit`: every language has every key with the same
  placeholders; Chinese and Japanese strings are translated apart from
  names; every key a string names is a listed shortcut, in every language
  (full-width brackets included).
- `leanbook-host-logic`: the host strings in each language.
- Both systems: `scenario-language-zh`, `scenario-language-ja`,
  `scenario-language-switch`, `scenario-keyboard`, `scenario-announce`,
  `scenario-names`; Windows also `scenario-high-contrast`.

### Mutation results

Run in a Linux container, not on CI. After each was reverted the whole
suite passed, 48 of 48.

Commands:

- c1: `cmake --build build && ctest --test-dir build -R 'leanbook-reader-unit' --output-on-failure --timeout 120`
- c2: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-language-switch' --output-on-failure --timeout 180`
- c3: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-keyboard' --output-on-failure --timeout 180`
- c4: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-names' --output-on-failure --timeout 180`
- c5: `cmake --build build && ctest --test-dir build -R 'leanbook-host-logic' --output-on-failure --timeout 120`
- c6: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-announce' --output-on-failure --timeout 180`
- c7: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-(announce|language-zh)' --output-on-failure --timeout 180`
- c8: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'scenario-language-zh' --output-on-failure --timeout 180`

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| C1 | `assets/text.js` | a Japanese string is missing | c1 | `not ok 10 - every language has every key, with the same placeholders` |
| C2 | `assets/text.js` | a Chinese string is left in English | c1 | `not ok 11 - Chinese and Japanese strings are translated, apart from names` |
| C3 | `assets/reader.js` | a language change leaves the results of Find in the old language | c2 | `FAIL launch 1: findSummary is '36 results in 4 chapters', without ['件']` |
| C4 | `assets/reader.js` | choosing a language in Settings changes nothing until a restart | c2 | `FAIL launch 1: the smoke probe failed` |
| C5 | `assets/reader.js` | Shift+F6 moves forward | c3 | `FAIL launch 1: focusPath is 'themeButton>div:Letters from the Orchard>a:Letter 1>a:Letter 2>docScroller>themeButton>docScroller', expected 'themeButton>div:Letters from the Orchard>a:Letter 1>a:Letter 2>docScroller>a:Letter 2>docScroller'` |
| C6 | `assets/reader.js` | the contents are not one Tab stop | c3 | `FAIL launch 1: focusPath is 'themeButton>div:Letters from the Orchard>findInput>findInput>docScroller>findInput>docScroller', expected 'themeButton>div:Letters from the Orchard>a:Letter 1>a:Letter 2>docScroller>a:Letter 2>docScroller'` |
| C7 | `assets/reader.js` | Down does not move through the contents | c3 | `FAIL launch 1: focusPath is 'themeButton>div:Letters from the Orchard>a:Letter 1>a:Letter 1>docScroller>a:Letter 1>docScroller', expected 'themeButton>div:Letters from the Orchard>a:Letter 1>a:Letter 2>docScroller>a:Letter 2>docScroller'` |
| C8 | `assets/reader.html` | the settings Close button has no name at all | c4 | `FAIL launch 1: unnamed controls: ['<button id="settingsClose" class="panel-button" type="button" aria-keyshortcuts=']` |
| C9 | `src/core/HostText.h` | the hosts' strings are always English | c5 | `FAIL  the Open dialog's title is in each language` |
| C10 | `assets/reader.js` | a page turn is not announced | c6 | `FAIL launch 1: announced is '', without ['Page 2 of ']` |
| C11 | `assets/reader.js` | the frame keeps the name Chapter | c7 | `FAIL launch 1: frameName is 'Chapter', expected '第 1 节'` |
| C12 | `assets/reader.js` | the contents do not carry the book's language | c8 | `FAIL launch 1: contentsLang is '', expected 'en'` |

Survivors: none. The first C8 (the settings button without
`aria-label`) survived because the button keeps its `title`, which also
names it, so it was an equivalent mutation; C8 now takes every name away
from the settings Close button and fails as shown. The first two forms of
C9 did not compile (an unused parameter under `-Werror`); the form above
keeps the parameter in use and fails the test.

### Measurements

CI run 49612420286 at `1ef04c3`.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 68 ms (60 to 84) | 618 ms (569 to 720) | 89.3 MiB (87.7 to 91.9) |
| Windows | LeanBook | nothing (empty window) | 65 ms (57 to 124) | 570 ms (452 to 755) | 82.9 MiB (82.8 to 86.3) |
| Windows | LeanBook | small.epub | 101 ms (52 to 126) | 767 ms (508 to 825) | 86.2 MiB (85.9 to 89.1) |
| Windows | LeanBook | thousand-pages.epub | 86 ms (56 to 118) | 749 ms (480 to 943) | 88.6 MiB (88.0 to 91.6) |
| Windows | LeanBook | image-heavy.epub | 59 ms (54 to 66) | 580 ms (550 to 607) | 94.0 MiB (91.8 to 130.3) |
| Linux | LeanDoc 0.6.1 | small.docx | 148 ms (142 to 152) | 551 ms (541 to 560) | 241.5 MiB (240.5 to 243.0) |
| Linux | LeanBook | nothing (empty window) | 146 ms (143 to 148) | 452 ms (442 to 460) | 220.2 MiB (218.2 to 221.2) |
| Linux | LeanBook | small.epub | 146 ms (143 to 147) | 542 ms (536 to 548) | 230.5 MiB (224.8 to 235.0) |
| Linux | LeanBook | thousand-pages.epub | 148 ms (142 to 158) | 578 ms (532 to 583) | 235.9 MiB (232.8 to 239.2) |
| Linux | LeanBook | image-heavy.epub | 146 ms (142 to 151) | 622 ms (563 to 648) | 266.8 MiB (262.6 to 270.3) |

Windows ZIP: 579,010 bytes, against LeanDoc 0.6.1's 1,194,992.

Against LeanDoc with a small document, LeanBook with the small book:

- Linux: the window 2 ms sooner, the first page 9 ms sooner and the tree
  11.0 MiB lower.
- Windows: the tree 3.1 MiB lower. Misses: the window became visible 33 ms
  later (101 against 68 ms) and the first page 149 ms later (767 against
  618 ms). The LeanBook ranges in this run are wide (window 52 to 126 ms,
  first page 508 to 825 ms; the empty window ranged 452 to 755 ms). The
  next run with this reader, on the packaging branch (run 49643386663), gave
  71 ms and 569 ms against LeanDoc's 80 ms and 647 ms. I have not found a
  cause in the code, so the miss stands for this run.

### New strings

Every string is new in Chinese and Japanese; this is the whole table,
read from `assets/text.js` at `1ef04c3`. No string changed after this
branch. New English keys on this branch: `settings.language`,
`language.system`, `language.en`, `language.zh-CN`, `language.ja`,
`shortcut.nextRegion`, `shortcut.previousRegion`, and the `host.*` keys.

| Key | English | 简体中文 | 日本語 |
| --- | --- | --- | --- |
| `app.currentBook` | Current book | 当前图书 | 現在の本 |
| `app.tagline` | EPUB book reader | EPUB 电子书阅读器 | EPUB 電子書籍リーダー |
| `toolbar.label` | Reader controls | 阅读器控件 | リーダーの操作 |
| `theme.system` | System | 跟随系统 | システム |
| `theme.light` | Light | 浅色 | ライト |
| `theme.dark` | Dark | 深色 | ダーク |
| `theme.dim` | Dim | 暗淡 | ほの暗い |
| `theme.dusk` | Dusk | 黄昏 | 夕暮れ |
| `theme.systemShown` | System ({theme}) | 跟随系统（{theme}） | システム（{theme}） |
| `theme.buttonLabel` | Theme: {name}. Activate to change theme. | 主题：{name}。激活以更换主题。 | テーマ：{name}。実行するとテーマを切り替えます。 |
| `theme.buttonTitle` | Theme: {name} (Ctrl+Shift+T) | 主题：{name}（Ctrl+Shift+T） | テーマ：{name}（Ctrl+Shift+T） |
| `settings.buttonLabel` | Settings and keyboard shortcuts | 设置和键盘快捷键 | 設定とキーボードショートカット |
| `settings.buttonTitle` | Settings and shortcuts (Ctrl+/) | 设置和快捷键（Ctrl+/） | 設定とショートカット（Ctrl+/） |
| `settings.title` | Settings | 设置 | 設定 |
| `settings.close` | Close settings | 关闭设置 | 設定を閉じる |
| `settings.closeTitle` | Close (Esc) | 关闭（Esc） | 閉じる（Esc） |
| `settings.theme` | Theme | 主题 | テーマ |
| `settings.shortcuts` | Keyboard shortcuts | 键盘快捷键 | キーボードショートカット |
| `settings.version` | LeanBook {version} | LeanBook {version} | LeanBook {version} |
| `open.button` | Open | 打开 | 開く |
| `open.title` | Open a book (Ctrl+O) | 打开图书（Ctrl+O） | 本を開く（Ctrl+O） |
| `empty.title` | Read EPUB books without a library or an account. | 无需书库或账户，即可阅读 EPUB 图书。 | ライブラリもアカウントも不要で EPUB の本を読めます。 |
| `empty.message` | Open an .epub file to read it here. LeanBook does not run scripts in a book or fetch anything the book points to. | 打开 .epub 文件即可在此阅读。LeanBook 不会运行书中的脚本，也不会获取书中指向的任何内容。 | .epub ファイルを開くと、ここで読めます。LeanBook は本の中のスクリプトを実行せず、本が指し示すものを取得しません。 |
| `empty.openButton` | Open a book | 打开图书 | 本を開く |
| `contents.label` | Contents | 目录 | 目次 |
| `contents.title` | Contents | 目录 | 目次 |
| `contents.hide` | Hide contents | 隐藏目录 | 目次を隠す |
| `contents.show` | Show contents | 显示目录 | 目次を表示 |
| `contents.untitled` | Section {number} | 第 {number} 节 | セクション {number} |
| `book.label` | Book | 图书 | 本 |
| `chapter.frameTitle` | Chapter | 章节 | 章 |
| `chapter.navLabel` | Chapters | 章节 | 章 |
| `chapter.previous` | Previous chapter | 上一章 | 前の章 |
| `chapter.next` | Next chapter | 下一章 | 次の章 |
| `chapter.position` | Section {current} of {total} | 第 {current} 节，共 {total} 节 | セクション {current} / {total} |
| `chapter.numbered` | Section {number} | 第 {number} 节 | セクション {number} |
| `chapter.broken` | LeanBook could not read all of {name} and shows the part it could read. File: | LeanBook 无法读取 {name} 的全部内容，现显示能读取的部分。文件： | LeanBook は {name} をすべて読み取れなかったため、読み取れた部分を表示しています。ファイル： |
| `chapter.missing` | LeanBook cannot show {name}. The book does not contain it in a form LeanBook can show. File: | LeanBook 无法显示 {name}。书中没有 LeanBook 能够显示的该部分。文件： | LeanBook は {name} を表示できません。この本には LeanBook が表示できる形で含まれていません。ファイル： |
| `notice.fixedLayout` | This book has fixed pages. LeanBook shows them as flowing text, so they may look different from the printed layout. | 此书为固定版式。LeanBook 将其显示为流式文字，因此可能与印刷版式不同。 | この本は固定レイアウトです。LeanBook はリフローする文章として表示するため、印刷時のレイアウトと異なることがあります。 |
| `notice.contentsTruncated` | This book's contents list is very long. LeanBook shows the first 20,000 entries. | 此书的目录非常长。LeanBook 只显示前 20,000 个条目。 | この本の目次は非常に長いため、LeanBook は最初の 20,000 項目だけを表示します。 |
| `error.title` | This book cannot be opened. | 无法打开此书。 | この本を開けません。 |
| `error.drm` | It is protected by DRM. LeanBook does not open protected books. | 此书受 DRM 保护。LeanBook 不打开受保护的图书。 | DRM で保護されています。LeanBook は保護された本を開きません。 |
| `error.not-a-book` | This file is not an EPUB book. | 此文件不是 EPUB 图书。 | このファイルは EPUB の本ではありません。 |
| `error.compression-ratio` | Its files are compressed far more than a book's would be, as in a ZIP bomb, so LeanBook does not unpack them. | 其中文件的压缩程度远超普通图书，类似 ZIP 炸弹，因此 LeanBook 不会解压。 | 中のファイルが本ではありえないほど圧縮されており（ZIP 爆弾のように）、LeanBook は展開しません。 |
| `error.book-too-large` | It would expand past the 4 GiB LeanBook allows for one book. | 解压后将超过 LeanBook 允许单本图书使用的 4 GiB。 | 展開すると、LeanBook が 1 冊に認める 4 GiB を超えます。 |
| `error.too-large` | The file is larger than the 2 GiB LeanBook allows. | 文件大于 LeanBook 允许的 2 GiB。 | ファイルが LeanBook の上限 2 GiB を超えています。 |
| `error.too-many-entries` | It contains more files than the 20,000 LeanBook allows. | 其中包含的文件超过 LeanBook 允许的 20,000 个。 | LeanBook の上限 20,000 個を超えるファイルが含まれています。 |
| `error.read-failed` | LeanBook could not read the file. | LeanBook 无法读取此文件。 | LeanBook はファイルを読み取れませんでした。 |
| `error.empty-spine` | It has no chapters to show. | 其中没有可显示的章节。 | 表示できる章がありません。 |
| `error.damaged` | The file is damaged or is not a valid EPUB book. | 文件已损坏，或不是有效的 EPUB 图书。 | ファイルが壊れているか、有効な EPUB の本ではありません。 |
| `error.openAnother` | Open another book | 打开其他图书 | 別の本を開く |
| `shortcut.open` | Open a book | 打开图书 | 本を開く |
| `shortcut.nextChapter` | Next chapter | 下一章 | 次の章 |
| `shortcut.previousChapter` | Previous chapter | 上一章 | 前の章 |
| `shortcut.back` | Back after following a link | 跟随链接后返回 | リンク先から戻る |
| `shortcut.group.reading` | Reading | 阅读 | 読書 |
| `shortcut.theme` | Change the theme | 更换主题 | テーマを切り替える |
| `shortcut.settings` | Settings and shortcuts | 设置和快捷键 | 設定とショートカット |
| `shortcut.closePanel` | Close the settings panel | 关闭设置面板 | 設定パネルを閉じる |
| `shortcut.group.general` | General | 常规 | 全般 |
| `shortcut.group.tabs` | Tabs | 标签页 | タブ |
| `shortcut.group.text` | Text | 文字 | 文字 |
| `shortcut.nextTab` | Next tab | 下一个标签页 | 次のタブ |
| `shortcut.previousTab` | Previous tab | 上一个标签页 | 前のタブ |
| `shortcut.closeTab` | Close the tab | 关闭标签页 | タブを閉じる |
| `shortcut.tabByPosition` | Go to a tab by position | 按位置转到标签页 | 位置を指定してタブに移動 |
| `shortcut.lastTab` | Go to the last tab | 转到最后一个标签页 | 最後のタブに移動 |
| `shortcut.largerText` | Larger text | 放大文字 | 文字を大きく |
| `shortcut.smallerText` | Smaller text | 缩小文字 | 文字を小さく |
| `shortcut.resetText` | Text size back to 100% | 文字大小恢复为 100% | 文字サイズを 100% に戻す |
| `tabs.label` | Open books | 已打开的图书 | 開いている本 |
| `tabs.closeTitle` | Close (Ctrl+W) | 关闭（Ctrl+W） | 閉じる（Ctrl+W） |
| `text.label` | Text | 文字 | 文字 |
| `text.size` | Text size | 文字大小 | 文字サイズ |
| `text.smaller` | Smaller text | 缩小文字 | 文字を小さく |
| `text.smallerTitle` | Smaller text (Ctrl+-) | 缩小文字（Ctrl+-） | 文字を小さく（Ctrl+-） |
| `text.larger` | Larger text | 放大文字 | 文字を大きく |
| `text.largerTitle` | Larger text (Ctrl++) | 放大文字（Ctrl++） | 文字を大きく（Ctrl++） |
| `text.reset` | Reset | 重置 | リセット |
| `text.resetTitle` | 100% (Ctrl+0) | 100%（Ctrl+0） | 100%（Ctrl+0） |
| `text.sizeNow` | Text size {percent}% | 文字大小 {percent}% | 文字サイズ {percent}% |
| `text.lineSpacing` | Line spacing | 行距 | 行間 |
| `text.bookSpacing` | The book's own | 图书自带 | 本の設定 |
| `text.pageWidth` | Page width | 版面宽度 | ページ幅 |
| `text.narrow` | Narrow | 窄 | 狭い |
| `text.medium` | Medium | 中 | 標準 |
| `text.wide` | Wide | 宽 | 広い |
| `text.full` | Full | 全宽 | 全幅 |
| `text.font` | Font | 字体 | フォント |
| `text.bookFont` | The book's | 图书自带 | 本の設定 |
| `text.serif` | Serif | 衬线体 | セリフ体 |
| `text.sans` | Sans-serif | 无衬线体 | サンセリフ体 |
| `places.label` | Reading positions | 阅读位置 | 読書位置 |
| `places.note` | LeanBook remembers where you stopped in each book, on this computer only. It keeps no text from the books. | LeanBook 会记住你在每本书中读到的位置，只保存在这台电脑上，不保存书中的任何文字。 | LeanBook は本ごとに読みかけの位置を記憶します。保存先はこのコンピューターだけで、本の文章は保存しません。 |
| `places.clear` | Forget all reading positions | 清除所有阅读位置 | すべての読書位置を消去 |
| `places.cleared` | LeanBook forgot all reading positions. | LeanBook 已清除所有阅读位置。 | LeanBook はすべての読書位置を消去しました。 |
| `error.notOpened` | {name} could not be opened. | 无法打开 {name}。 | {name} を開けませんでした。 |
| `view.label` | View | 视图 | 表示 |
| `view.layout` | Layout | 布局 | レイアウト |
| `view.scroll` | Scrolling | 滚动 | スクロール |
| `view.paged` | Pages | 分页 | ページ |
| `view.columns` | Columns | 栏数 | 段組み |
| `view.oneColumn` | One | 一栏 | 1 段 |
| `view.twoColumns` | Two | 两栏 | 2 段 |
| `view.columnsNote` | Two columns show in the paged view when the window is wide enough. Vertical text has one. | 窗口足够宽时，分页视图显示两栏。竖排文字只有一栏。 | ウィンドウが十分に広いとき、ページ表示は 2 段になります。縦書きは 1 段です。 |
| `page.previous` | Previous page | 上一页 | 前のページ |
| `page.next` | Next page | 下一页 | 次のページ |
| `page.position` | Page {page} of {pages} | 第 {page} 页，共 {pages} 页 | {page} / {pages} ページ |
| `find.label` | Find in book | 在书中查找 | 本の中を検索 |
| `find.title` | Find in book (Ctrl+F) | 在书中查找（Ctrl+F） | 本の中を検索（Ctrl+F） |
| `find.searching` | Finding… | 正在查找… | 検索中… |
| `find.none` | Nothing found. | 没有找到。 | 見つかりませんでした。 |
| `find.oneResult` | 1 result | 1 个结果 | 1 件 |
| `find.results` | {count} results | {count} 个结果 | {count} 件 |
| `find.oneChapter` | in 1 chapter | 位于 1 个章节 | 1 章 |
| `find.chapters` | in {count} chapters | 位于 {count} 个章节 | {count} 章 |
| `find.summary` | {results} {chapters} | {results}，{chapters} | {chapters}で {results} |
| `find.truncated` | Only the first {count} results are listed. | 只列出前 {count} 个结果。 | 最初の {count} 件だけを表示しています。 |
| `find.notShown` | That result is no longer in the chapter. | 该结果已不在此章节中。 | その結果はこの章にもうありません。 |
| `shortcut.group.pages` | Pages and scrolling | 翻页和滚动 | ページとスクロール |
| `shortcut.nextPage` | Next page, or down a screen | 下一页，或向下滚动一屏 | 次のページ、または 1 画面下へ |
| `shortcut.previousPage` | Previous page, or up a screen | 上一页，或向上滚动一屏 | 前のページ、または 1 画面上へ |
| `shortcut.lineDown` | Next page, or down a line | 下一页，或向下滚动一行 | 次のページ、または 1 行下へ |
| `shortcut.lineUp` | Previous page, or up a line | 上一页，或向上滚动一行 | 前のページ、または 1 行上へ |
| `shortcut.pageRight` | The page to the right | 右侧的页面 | 右のページ |
| `shortcut.pageLeft` | The page to the left | 左侧的页面 | 左のページ |
| `shortcut.chapterStart` | Start of the chapter | 章节开头 | 章の先頭 |
| `shortcut.chapterEnd` | End of the chapter | 章节末尾 | 章の末尾 |
| `shortcut.group.find` | Find | 查找 | 検索 |
| `shortcut.find` | Find in book | 在书中查找 | 本の中を検索 |
| `shortcut.nextResult` | Next result | 下一个结果 | 次の結果 |
| `shortcut.previousResult` | Previous result | 上一个结果 | 前の結果 |
| `settings.language` | Language | 语言 | 言語 |
| `language.system` | System | 跟随系统 | システム |
| `language.en` | English | English | English |
| `language.zh-CN` | 简体中文 | 简体中文 | 简体中文 |
| `language.ja` | 日本語 | 日本語 | 日本語 |
| `shortcut.nextRegion` | Next part of the window | 下一个窗口区域 | 次の領域 |
| `shortcut.previousRegion` | Previous part of the window | 上一个窗口区域 | 前の領域 |
| `host.openTitle` | Open a book | 打开图书 | 本を開く |
| `host.epubFilter` | EPUB books | EPUB 图书 | EPUB の本 |
| `host.notBook` | LeanBook opens .epub files. | LeanBook 只打开 .epub 文件。 | LeanBook が開くのは .epub ファイルです。 |
| `host.guardTitle` | LeanBook could not start its request guard. | LeanBook 无法启动其请求防护。 | LeanBook はリクエストガードを起動できませんでした。 |
| `host.guardDetail` | Without it LeanBook shows no book. Installing LeanBook again puts it back. | 没有它，LeanBook 不会显示任何图书。重新安装 LeanBook 即可恢复。 | これがないと LeanBook は本を表示しません。LeanBook を再インストールすると元に戻ります。 |
| `host.webviewMissing` | LeanBook needs the Microsoft Edge WebView2 Runtime, and it could not start. | LeanBook 需要 Microsoft Edge WebView2 Runtime，但它无法启动。 | LeanBook には Microsoft Edge WebView2 Runtime が必要ですが、起動できませんでした。 |

### Known gaps

- WebKitGTK has no forced colours mode, so high contrast is Windows only,
  and on Windows it was tested by emulation, not under a real high
  contrast theme.
- No screen reader has been used with LeanBook yet.
- The Chinese and Japanese strings have not been read by a native speaker.
- LeanBook ships no Chinese or Japanese font and uses the system's. A
  Linux system without one shows boxes for those books (seen in step 3).

## 7. Package LeanBook: Windows ZIP and installer, Store MSIX, .deb and AppImage

Step 6.

- Branch: `book/packaging`, head `921df6d`
- Base: `book/languages`
- Commits:
  - `29dc80a` tests only. CI run 49614824464 fails on both systems at
    `leanbook-release-policy`:
    `Error: ENOENT: no such file or directory, open '.../packaging/linux/io.github.abooodbah.leanbook.metainfo.xml.in'`
    (`tests/policy/check-release.mjs:32`).
  - `d9ad9ab` the packages. CI run 49640804539 green on its first push:
    Windows 46 of 46, Linux 49 of 49 and the 8 package-time tests.
  - `0282af2` the .deb and the AppImage in clean containers, as LeanDoc
    tests them.
  - `0cd8cbb` progress notes. CI run 49643386663 green, with all four
    container jobs.
  - `921df6d` the AppImage's override of the assets folder removed. W5
    (below) showed that the line did nothing: the program already finds the
    assets beside itself before `/usr/share/leanbook/assets`.
- CI: run 49698992621 at `921df6d`. Windows x64: 46 of 46 tests passed.
  Linux x86-64: 49 of 49, then the 8 tests the package script runs. Core
  under sanitizers and fuzzing: 4 of 4, then libFuzzer:
  `Done 54163 runs in 121 second(s)`, no crash. Core on macOS (no host): 4
  of 4. The .deb in a clean Ubuntu 24.04, and the AppImage in clean Ubuntu
  24.04, Fedora 45 and Arch Linux: all passed. The release job was skipped,
  as on every branch.

### What changed and why

(`docs/SPEC.md` section 12.) Copied from LeanDoc 0.6.1's workflows and
scripts, renamed, and cut down to what LeanBook needs.

- **Windows ZIP** (`LeanBook-v0.1.0-windows-x64.zip`): `cmake --install`
  makes the layout; `scripts/package-release.ps1` adds `INSTALL.txt` and
  the installer and writes a reproducible ZIP (sorted entries, one fixed
  time stamp) with its `.sha256`. The signing option was removed.
- **Installer**: `installer\install.ps1` installs for the current user in
  `%LOCALAPPDATA%\Programs\LeanBook` with no administrator rights, offers
  LeanBook for `.epub` in Open With and Default Apps through the
  `LeanBook.Book` ProgID, whose command is `"LeanBook.exe" -- "%1"`, and
  takes the default only when no other app owns `.epub`. It never writes
  UserChoice. `uninstall.ps1` removes all of it.
- **Microsoft Store MSIX**: made from the ZIP without the installer, with
  the `.epub` association and a `leanbook.exe` command alias. CI signs a
  test copy with a throwaway certificate, installs it, starts it from the
  Start menu, the alias and the file type, and removes it. The identity
  values are placeholders until the Partner Center values are set as
  repository variables. `store-msix.yml` runs only for a version tag or by
  hand, makes its own sample book, and uploads nothing to the Store. The
  30 logo images were drawn again from LeanBook's mark.
- **Debian package**: CPack, with GTK 4 and WebKitGTK 6.0 found by
  `dpkg-shlibdeps`; the program, the request guard in
  `/usr/lib/leanbook/web-process-extension/`, the assets, a desktop file
  for `application/epub+zip`, AppStream metadata and icons.
- **AppImage**: LeanBook only, using the system's GTK 4 and WebKitGTK 6.0.
  `AppRun` checks for them and for glibc 2.38 or newer, and names the
  packages to install, on standard error and in a desktop dialog. The
  AppImage tool and the type2 runtime (20251108) are downloaded from pinned
  addresses and checked against pinned SHA-256 digests.
- **Release**: only a pushed version tag runs the release job. It checks
  every file and its checksum, attests their build provenance
  (`actions/attest-build-provenance`, pinned by commit) and creates a draft
  GitHub Release with `docs/releases/vX.md` as its text. Nothing publishes
  from a branch or a merge, and nothing deploys a site.
- **Notices**: the AppImage runtime is listed with its licence (MIT), and
  what it links statically: musl, libfuse (LGPL-2.1), squashfuse, zstd and
  zlib.

### Tests

- `leanbook-release-policy` (`tests/policy/check-release.mjs`): one version
  in `package.json`, the AppStream file and the installer; one `.epub`
  association with the same command in every package; every licence file
  credited and the AppImage runtime's digest in the notices; the release
  job runs for a tag only, attests a pinned action and makes a draft; no
  workflow deploys a site or submits to a store.
- `tests/hosts/Test-WindowsPackage.ps1`: the ZIP's files, a book opened
  from the extracted ZIP, `install.ps1 -ValidateOnly`, the install, the
  Open With and Default Apps entries and the open command, a book opened
  the way Explorer starts it, and an uninstall that leaves the registry
  and the files as they were.
- `store/msix/Test-StorePackage.ps1`: install; the Start menu entry starts
  LeanBook; the alias and the file type each open the sample book, found
  by its title in the window; then removal.
- `tests/hosts/Test-DebianPackage.sh`: name, architecture, the discovered
  GTK and WebKitGTK dependencies, every file, nothing outside `/usr`, the
  checksum, `desktop-file-validate` and `appstreamcli validate`.
- `tests/hosts/Test-LinuxPackages.sh`: on the runner, install the .deb,
  open a book, check that the installed guard stops every request, remove
  it and check nothing is left; then open the book with the AppImage.
- `tests/hosts/Test-DebLifecycle.sh` (clean Ubuntu 24.04) and
  `tests/hosts/Test-AppImageLifecycle.sh` (clean Ubuntu 24.04, Fedora 45
  and Arch Linux): the AppImage first without GTK and WebKitGTK, then with
  an old glibc reported, then with the libraries through its FUSE mount
  and extracted, then beside another version's `reader.html`, then five
  timed first pages.

### Mutation results

P and L were run in a Linux container, not on CI; after each was reverted
the release policy printed `Release policy: no problems` and
`scripts/package-linux.sh` passed. W ran on CI, on the scratch branch
`book/scratch-mutations-6`, one mutation per run, W1 to W4 on top of
`d9ad9ab` and W5 to W7 on top of the commit named.

Commands: policy is `node tests/policy/check-release.mjs`; linux is
`bash scripts/package-linux.sh` (build, tests, CPack and
`Test-DebianPackage.sh`).

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| P1 | `installer/install.ps1` | `$Extensions = @('.epub')` → `$Extensions = @('.epub', '.zip')` | policy | `installer/install.ps1 does not handle exactly .epub` |
| P2 | `packaging/linux/io.github.abooodbah.leanbook.desktop` | `MimeType=application/epub+zip;` → `MimeType=application/epub+zip;application/zip;` | policy | `the desktop file does not offer exactly application/epub+zip` |
| P3 | `packaging/linux/io.github.abooodbah.leanbook.metainfo.xml.in` | `<release version="0.1.0"` → `<release version="0.1.1"` | policy | `the newest AppStream release is 0.1.1, not 0.1.0` |
| P4 | `installer/install.ps1` | the open command without ` -- ` before the path | policy | `install.ps1 does not open a book with a double dash and the path` |
| P5 | `store/msix/AppxManifest.template.xml` | `Parameters="-- &quot;%1&quot;"` → `Parameters="&quot;%1&quot;"` | policy | `the MSIX opens a book without the double dash` |
| P6 | `store/msix/AppxManifest.template.xml` | a second file type, `.zip`, added after `.epub` | policy | `the MSIX manifest does not associate exactly .epub` |
| P7 | `.github/workflows/build.yml` | `--draft \` removed | policy | `build.yml makes a release that is not a draft` |
| P8 | `.github/workflows/build.yml` | `if: startsWith(github.ref, 'refs/tags/v') && github.event_name == '...` → `if: github.event_name == 'push'` | policy | `the release job does not run for a pushed version tag only` |
| P9 | `.github/workflows/build.yml` | `actions/attest-build-provenance@4d101475d8b20a2381f78447822ac1eab65...` → `actions/attest-build-provenance@v3` | policy | `the release job does not attest a pinned build` |
| P10 | `scripts/package-appimage.sh` | `runtime_sha256="2` → `runtime_sha256="3` | policy | `THIRD_PARTY_NOTICES.md does not give the pinned AppImage runtime digest` |
| P11 | `.github/workflows/store-msix.yml` | `pages: write` added to its permissions | policy | `store-msix.yml deploys a site` |
| L1 | `cmake/Packaging.cmake` | the desktop file's install rule removed | linux | `Debian package is missing ./usr/share/applications/io.github.abooodbah.leanbook.desktop` |
| L2 | `cmake/Hosts.cmake` | the request guard's install rule removed | linux | `Debian package is missing ./usr/lib/leanbook/web-process-extension/libleanbook-request-guard.so` |
| L3 | `cmake/Packaging.cmake` | `set(CPACK_DEBIAN_PACKAGE_SHLIBDEPS ON)` → `set(CPACK_DEBIAN_PACKAGE_SHLIBDEPS OFF)` | linux | `GTK 4 runtime dependency was not discovered:` |

| # | File | Mutation | CI run | First failing line |
| --- | --- | --- | --- | --- |
| W1 | `installer/uninstall.ps1` | the line that removes LeanBook's Open With value removed | 49642775472, Windows | `Test-WindowsPackage.ps1:127`: `Uninstalling left changes: ... HKCU\Software\Classes\.epub\OpenWithProgids` |
| W2 | `installer/install.ps1` | the Default Apps file association not written | 49648789769, Windows | `Test-WindowsPackage.ps1:114`: `Cannot find path 'HKCU:\Software\LeanBook\Capabilities\FileAssociations' because it does not exist.` |
| W3 | `cmake/Packaging.cmake` | the inspection tool left out of the install | 49652512053, Windows | `package-release.ps1:54`: `Required release payload file is missing: D:\a\leanbook\leanbook\dist\tools\leanbook-inspect.exe` |
| W4 | `store/msix/AppxManifest.template.xml` | the alias renamed `leanbook-mutated.exe` | 49654079572, Windows | `Test-StorePackage.ps1:165`: `The alias C:\Users\runneradmin\AppData\Local\Microsoft\WindowsApps\leanbook.exe was not created.` |
| W5 | `packaging/appimage/AppRun` | `export LEANBOOK_ASSETS_DIR` removed (on `0cd8cbb`) | 49655675408, all jobs | survived: every job passed |
| W6 | `packaging/appimage/AppRun` | the check for the system libraries removed (on `0cd8cbb`) | 49657517362, the three AppImage containers | `Test-AppImageLifecycle.sh`: `The message does not give: sudo dnf install gtk4 webkitgtk6.0` (Fedora; the same for the apt and pacman hints) |
| W7 | `src/linux/LinuxApp.cpp` | the program no longer looks for assets in `../share/leanbook/assets` beside itself (on `921df6d`) | 49698999865, Linux | `Test-LinuxPackages.sh`: `The AppImage did not show the book: LeanBook Linux smoke: FAIL: timed out before the reader showed its page` |

Survivors: W5. It was an equivalent mutation. `AppRun` set
`LEANBOOK_ASSETS_DIR` to the AppImage's own assets, with a comment saying
the program would otherwise read `/usr/share/leanbook/assets` first. That
was wrong: `FindAssetRoot` in `src/linux/LinuxApp.cpp` tries the assets
beside the program before `/usr/share`, so the AppImage finds its own copy
either way, and the container test with another version's `reader.html` in
`/usr/share` passed without the line. `921df6d` removes the line and the
wrong comment. W7 mutates the lookup that does the work instead.

### Measurements

CI run 49643386663 at `0cd8cbb`. The only later change on this branch is
the AppImage's start script.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 80 ms (75 to 85) | 647 ms (599 to 655) | 87.7 MiB (87.5 to 90.3) |
| Windows | LeanBook | nothing (empty window) | 72 ms (59 to 98) | 530 ms (510 to 569) | 84.6 MiB (83.6 to 86.5) |
| Windows | LeanBook | small.epub | 71 ms (70 to 79) | 569 ms (556 to 599) | 86.6 MiB (85.8 to 91.6) |
| Windows | LeanBook | thousand-pages.epub | 69 ms (59 to 75) | 579 ms (568 to 610) | 90.8 MiB (89.1 to 91.6) |
| Windows | LeanBook | image-heavy.epub | 70 ms (70 to 75) | 740 ms (717 to 742) | 94.5 MiB (92.1 to 97.0) |
| Linux | LeanDoc 0.6.1 | small.docx | 135 ms (134 to 187) | 512 ms (475 to 560) | 239.0 MiB (237.8 to 243.8) |
| Linux | LeanBook | nothing (empty window) | 146 ms (138 to 159) | 435 ms (434 to 459) | 220.2 MiB (215.6 to 220.5) |
| Linux | LeanBook | small.epub | 133 ms (130 to 147) | 519 ms (499 to 560) | 229.3 MiB (226.2 to 233.6) |
| Linux | LeanBook | thousand-pages.epub | 150 ms (144 to 152) | 592 ms (582 to 609) | 233.4 MiB (231.6 to 236.1) |
| Linux | LeanBook | image-heavy.epub | 145 ms (142 to 148) | 667 ms (614 to 670) | 267.1 MiB (261.4 to 271.4) |

Windows ZIP: 865,322 bytes, against LeanDoc 0.6.1's 1,194,992. It now holds
the installer, `INSTALL.txt` and `tools\leanbook-inspect.exe` (553,984
bytes before compression) as well as the program (`LeanBook.exe` 711,680
bytes, `WebView2Loader.dll` 164,192). The .deb is 476,840 bytes and the
AppImage 1,419,768 bytes.

Against LeanDoc with a small document, LeanBook with the small book:

- Windows: the window 9 ms sooner, the first page 78 ms sooner and the tree
  1.1 MiB lower at the median.
- Linux: the window 2 ms sooner and the tree 9.7 MiB lower. Miss: the first
  page took 519 ms against 512 ms, 7 ms later at the median, with
  overlapping ranges (499 to 560 against 475 to 560).

The AppImage's first page in the clean containers (`rendered`, from the
start of the program; five runs after the libraries were installed, in
run 49643386663): Ubuntu 24.04 622 ms (601 to 670), Fedora 45 513 ms (475
to 533), Arch Linux 925 ms (916 to 948).

What costs most in the ZIP: `LeanBook.exe` and the inspection tool. The
tool is there for people who want to see what the core reads from a book;
leaving it out would save its share of the ZIP.

### Known gaps

- The Windows programs are not signed.
- The MSIX identity values are placeholders until the Partner Center
  values are set as repository variables; nothing was submitted.
- The AppImage runtime links libfuse statically, which is LGPL-2.1, as
  LeanDoc's does. Whether that is acceptable is your call.
- The AppStream file carries one release, 0.1.0, dated 2026-12-15, marked
  as a development release. It needs the real date when 0.1.0 is tagged.
- The installer and the MSIX were tested on the Windows runner only, not
  on a PC, and opening a book from Explorer was tested by running the
  registered command, not by a double click.

## 8. Write the README, changelog, 0.1.0 release notes and a draft site

Step 7.

- Branch: `book/docs`, head `be1a1de`
- Base: `book/packaging`
- Commits (rebased onto `921df6d` after it was pushed; the earlier runs
  name the commits as they were):
  - `e0a7f6a` tests only (was `a8e94fc`). CI run 49655742431 fails on both
    systems at `leanbook-docs-policy`: `CHANGELOG.md is missing`.
  - `f0f9784` the docs (was `cb42a59`). CI run 49656931762: Linux and the
    four container jobs passed; Windows failed `leanbook-docs-policy`, with
    `docs/releases/v0.1.0.md does not start with "# LeanBook v0.1.0"`
    first: the Windows checkout gives the Markdown files CR LF line ends.
  - `f02dc97` the docs check reads files with plain line ends. Checked
    first on a copy of the tree with CR LF line ends: the old check found
    33 problems there, the new one none.
  - `be1a1de` progress notes: all seven steps done.
- CI: run 49701000710 at `be1a1de`. Windows x64: 47 of 47 tests passed.
  Linux x86-64: 50 of 50, then the 9 tests the package script runs. Core
  under sanitizers and fuzzing: 4 of 4, then libFuzzer:
  `Done 54418 runs in 121 second(s)`, no crash. Core on macOS (no host): 4
  of 4. The four container jobs passed. The release job was skipped. The
  measurements below are from run 49698995087 at `f02dc97`; `be1a1de`
  changes only `PROGRESS.md`.

### What changed and why

- **README**: what LeanBook opens and does not do, reading, the key table,
  languages and accessibility, safety and privacy with the privacy policy,
  installing, checking a download, uninstalling, the measured footprint,
  building from source, a project map and the licence. The Linux build
  commands were run in a fresh build folder; they built, and 8 of 9 tests
  passed before the docs existed (the 9th was the docs check).
- **`CHANGELOG.md`**: one entry, 0.1.0, not released yet.
- **`docs/releases/v0.1.0.md`**: the draft release notes, which the release
  job uses as the text of the draft release. The release files, what was
  tested, the known gaps, installing, signing and privacy.
- **`site/`**: a draft page with the Lean family look. It runs no script,
  loads nothing from another host, and carries `noindex` and a
  `robots.txt` that keeps search engines out. Its pictures are CI captures
  of generated books from run 49643386663. Nothing in the repository
  publishes it: `check-release.mjs` refuses a workflow that deploys a site,
  and `check-docs.mjs` refuses a `CNAME` or `.nojekyll`. GitHub Pages is
  not set up for the repository (the API reports `has_pages: false`).
- **Numbers**: every measured number in these files (with ms, MiB or
  bytes) is in `docs/measurements.json`, which
  `scripts/docs-measurements.mjs` writes from the files of CI run
  49643386663. They give LeanBook's own results only: the README ships in
  every package, and no shipped file names LeanDoc. The comparison is here.
- `installer/README.md` named a `scripts\build.ps1` that LeanBook does not
  have; it now names the `cmake --install` command.

### Tests

`leanbook-docs-policy` (`tests/policy/check-docs.mjs`, adapted from
LeanDoc's `site/validate.mjs`): the files exist and agree with
`package.json`; they name only the release files the release job makes;
every measured number is in `docs/measurements.json`; the README's keys are
exactly the reader's shortcut table; the site's structure, alt text and real
picture sizes, nothing loaded from another host, `noindex`, every asset
used and its source listed; no `CNAME`; no em or en dashes, none of the
banned words, and headings in sentence case.

The site was also looked at in Chromium at 1280 and 390 px wide, light and
dark: no sideways scrolling, the fonts load, and no request leaves the
page.

### Mutation results

Run in a Linux container, not on CI. Command for each:
`node tests/policy/check-docs.mjs`. After each was reverted:
`Docs policy: no problems`.

| # | File | Mutation | First failing line |
| --- | --- | --- | --- |
| E1 | `README.md` | the Windows small book's first page changed from 569 ms to 571 ms | `README.md gives 571 ms, which docs/measurements.json does not hold` |
| E2 | `README.md` | `\| Ctrl+9 \| Go to the last tab \|` removed | `README.md does not list the shortcut Ctrl+9` |
| E3 | `README.md` | a row `Ctrl+P, Print` added to the key table | `README.md lists Ctrl+P, which is not in the reader's shortcut table` |
| E4 | `CHANGELOG.md` | `## [0.1.0] - not released yet` → `## [0.1.1] - not released yet` | `the newest CHANGELOG.md entry is 0.1.1, not 0.1.0` |
| E5 | `docs/releases/v0.1.0.md` | the AppImage checksum's file name replaced by `its checksum` | `docs/releases/v0.1.0.md does not name LeanBook-v0.1.0-linux-x86_64.AppImage.sha256` |
| E6 | `README.md` | `windows-x64.zip` changed to `windows-arm64.zip` in the first Windows file name | `README.md names LeanBook-v0.1.0-windows-arm64.zip, which the release job does not make` |
| E7 | `site/index.html` | `<meta name="robots" content="noindex, nofollow">` removed | `the draft site is not marked noindex` |
| E8 | `site/index.html` | a script from another host added before `</body>` | `site/index.html has a script` |
| E9 | `site/index.html` | `<img src="assets/leanbook-paged-windows.png" width="1028"` → `<img src="assets/leanbook-paged-windows.png" width="1024"` | `assets/leanbook-paged-windows.png is 1028x749, the page says 1024x749` |
| E10 | `site/index.html` | `alt="LeanBook on Windows in the paged view` → `title="LeanBook on Windows in the paged view` | `assets/leanbook-paged-windows.png has no alt text` |
| E11 | `README.md` | an em dash (U+2014) after the first `LeanBook` | `README.md has an em dash` |
| E12 | `README.md` | `## Build from source` → `## Build From Source` | `README.md: the heading "Build From Source" is not in sentence case ("From")` |
| E13 | `CHANGELOG.md` | `The first version: a read-only EPUB reader` → `The first version: a blazing read-only EPUB reader` | `CHANGELOG.md uses "blazing"` |
| E14 | `site/README.md` | the line that says where `leanbook-arabic-linux.png` came from removed | `site/README.md does not say where assets/leanbook-arabic-linux.png came from` |
| E15 | `site/CNAME` | a file `site/CNAME` added | `site/CNAME would set up a published site` |
| E16 | `docs/measurements.json` | `"run": 49643386663,` removed | `docs/measurements.json does not name the CI run it was taken from` |
| E17 | `site/index.html` | a style sheet from another host added | `site/index.html loads https://fonts.example.com/plex.css from another host` |

Survivors: none.

### Measurements

CI run 49698995087 at `f02dc97`. This branch changes no code, so these numbers show how much one runner differs from another: LeanDoc took 887 ms to its first page on Windows here and 647 ms in the packaging branch's run.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 103 ms (90 to 117) | 887 ms (846 to 930) | 92.8 MiB (90.7 to 125.8) |
| Windows | LeanBook | nothing (empty window) | 87 ms (84 to 102) | 713 ms (661 to 757) | 86.3 MiB (85.9 to 88.8) |
| Windows | LeanBook | small.epub | 93 ms (87 to 128) | 789 ms (729 to 824) | 92.4 MiB (89.2 to 149.7) |
| Windows | LeanBook | thousand-pages.epub | 88 ms (83 to 106) | 825 ms (769 to 866) | 91.2 MiB (89.4 to 92.7) |
| Windows | LeanBook | image-heavy.epub | 84 ms (83 to 97) | 941 ms (920 to 962) | 99.9 MiB (96.6 to 105.1) |
| Linux | LeanDoc 0.6.1 | small.docx | 149 ms (146 to 152) | 551 ms (537 to 557) | 243.6 MiB (243.2 to 247.9) |
| Linux | LeanBook | nothing (empty window) | 152 ms (146 to 153) | 456 ms (443 to 463) | 219.4 MiB (215.3 to 220.2) |
| Linux | LeanBook | small.epub | 149 ms (145 to 153) | 537 ms (530 to 554) | 233.2 MiB (225.1 to 234.8) |
| Linux | LeanBook | thousand-pages.epub | 147 ms (143 to 152) | 566 ms (561 to 577) | 236.4 MiB (232.9 to 237.4) |
| Linux | LeanBook | image-heavy.epub | 148 ms (144 to 152) | 634 ms (545 to 647) | 271.8 MiB (263.5 to 274.2) |

Windows ZIP: 870,202 bytes, against LeanDoc 0.6.1's 1,194,992. It is 4,881
bytes larger than at the packaging head (865,321 bytes in run 49698992621)
because it holds the new README.

Against LeanDoc with a small document, LeanBook with the small book:

- Windows: the window 10 ms sooner, the first page 98 ms sooner and the
  tree 0.4 MiB lower at the median. One LeanBook run peaked at 149.7 MiB;
  the other four stayed between 89.2 and 92.4 MiB. One LeanDoc run peaked at
  125.8 MiB. I have not found why.
- Linux: the window at the same time (149 ms), the first page 14 ms sooner
  and the tree 10.4 MiB lower.

### Known gaps

- The README's sizes are from commit `0cd8cbb`, before the README was
  written; the packages hold the README, so the released files will be a
  little larger. The README says so.
- The site has not been published or looked at on a real phone.
- The release notes are a draft until 0.1.0 is tagged and you publish the
  draft release.
