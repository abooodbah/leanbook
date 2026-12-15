# LeanBook pull requests

Four branches, each based on the one before, all on `main` at `c4b5ef6`.
Open them in this order. Each has green CI on GitHub Actions at the head
named below. The fourth, step 4, is still in progress. Every figure in the measurement tables is from a GitHub CI
runner (`windows-2025-vs2026` and `ubuntu-24.04` images), not from a real
PC. The mutation runs were made in a Linux container, not on CI; each table
says so.

| Order | Branch | Base | Title |
| --- | --- | --- | --- |
| 1 | `book/scaffold` | `main` | Scaffold LeanBook: an empty window on Windows and Linux |
| 2 | `book/core` | `book/scaffold` | Add the EPUB core: ZIP in place, package, spine, contents and limits |
| 3 | `book/reading` | `book/core` | Read books: chapters from allow lists, served by both hosts |
| 4 | `book/features` | `book/reading` | Reader features (in progress, not ready to open) |

How the figures were taken: five runs after one warm-up launch, on the same
runner as LeanDoc 0.6.1 (its released Windows ZIP, and a Linux build from
its `v0.6.1` tag), with a small Word file made by
`tests/perf/make_small_docx.py`. "Window visible" is launch to the window on
screen. "First page" is launch to the first rendered page: the empty state
for an empty window, the first chapter loaded and sized for a book. Memory
is the peak private memory of the whole process tree, sampled every 100 ms.
Each cell is the median with the range in brackets.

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

## 4. Reader features (in progress, not ready to open)

- Branch: `book/features`, head `65dbe76`
- Base: `book/reading`
- Title when it is ready: to be set when step 4 is done.
- Commits so far:
  - `afb187a` tests only. It fails in CI (run 49530281256) on both systems:
    `HostLogicTests.cpp(143,15): error C2039: 'ChapterLine': is not a member of 'leanbook::host_rules'`
    on Windows and `HostLogicTests.cpp:143:15: error: ‘ChapterLine’ is not a member of ‘hr’`
    on Linux.
  - `a3ec461` each chapter change carries its cause.
  - `47b0fb5` the fresh-profile test checks that the new profile was used.
  - `65dbe76` progress notes.
- CI: run 49532291885 at `65dbe76`. Windows x64: 20 of 20 tests passed.
  Linux x86-64: 20 of 20. Core under sanitizers and fuzzing: 3 of 3, then
  libFuzzer: `Done 77235 runs in 121 second(s)`, peak RSS 251 MB, no crash.
  Core on macOS (no host): 3 of 3.

### What changed and why

On a real PC the vertical test book once opened at its third chapter, on
a first launch with a new profile, and it could not be reproduced. I read
every path in the reader that picks a chapter. A book opens at its first
linear spine item (chapter 1 in that book); after that only Next,
Previous, the contents, a link in the book and Back change the chapter,
and each of those needs a click or a key. The Windows host never asks the
reader for a chapter, and its browser keys are off. I found no path that
picks another chapter without input.

So the start is now checked, and a chapter change can be traced:

- Each chapter change carries its cause: `open`, `next`, `previous`,
  `contents`, `link` or `back`. In a test run, or with `--trace-timing`,
  the host prints it as `LEANBOOK_CHAPTER <index> <cause>`. Only these six
  causes are printed, so the page cannot add other text to the output.
  Running `LeanBook.exe --trace-timing book.epub > trace.txt` on a PC shows
  what chose each chapter.
- The reader marks the chapter it shows, and the smoke probe reads it.
- Every book test requires exactly one chapter line, `<first> open`, for
  the first linear chapter, and the probe must find that chapter shown. A
  book that does not open must print none.
- A new generated book, `cover-first` ("The Glass Ferry" by Lio Marsh),
  puts a cover outside the reading order (`linear="no"`) before three
  chapters. It must open at its second spine item.
- A new test opens the vertical book three times, each on a new profile:
  new settings, cache and WebView2 folders. On Windows a test run may name
  its own data folder (`LEANBOOK_TEST_DATA_DIR`); on Linux the `XDG_*_HOME`
  variables do it. The test checks that each new profile was used.

### Tests

- `leanbook-host-logic`: the chapter line format and its six causes.
- `leanbook-core-books`: 85 checks (6 more: the new book and its linear
  flags).
- `leanbook-{windows,linux}-book-*`: twelve per system (two more:
  `cover-first` and `fresh-profile`), each with the chapter checks above.

### Mutation results

Run in a Linux container, not on CI, at `a3ec461`. Window command:
`cmake --build build && dbus-run-session -- ctest --test-dir build -R 'leanbook-linux-book-(small|cover-first|fresh-profile)' --output-on-failure --timeout 120`.
Logic command: `cmake --build build --target leanbook_host_logic_tests && ctest --test-dir build -R 'leanbook-host-logic' --output-on-failure --timeout 120`.
After each was reverted: `100% tests passed, 0 tests failed out of 20`.

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| F1 | `assets/reader.js` | a new book opens at its last spine item | window | `leanbook-linux-book-small`: `FAIL chapter lines were ['LEANBOOK_CHAPTER 4 open'], expected ['LEANBOOK_CHAPTER 0 open']` |
| F2 | `assets/reader.js` | the loop that skips non-linear items replaced by `while (false)` | window | `leanbook-linux-book-cover-first`: `FAIL chapter lines were ['LEANBOOK_CHAPTER 0 open'], expected ['LEANBOOK_CHAPTER 1 open']` |
| F3 | `assets/reader.js` | Next run twice right after a book opens (the chapter-3 symptom) | window | `leanbook-linux-book-small`: `FAIL chapter lines were ['LEANBOOK_CHAPTER 0 open', 'LEANBOOK_CHAPTER 1 next', 'LEANBOOK_CHAPTER 2 next'], expected ['LEANBOOK_CHAPTER 0 open']` |
| F4 | `src/core/HostRules.h` | `ChapterLine` prints any cause that is not empty | logic | `FAIL  any other cause is not printed` |
| F5 | `assets/reader.js` | the reader no longer marks the chapter it shows | window | `leanbook-linux-book-small`: `FAIL chapter is -1, expected 0` |

Survivors: none. Not run: a mutation of the Windows data-folder hook; the
Windows fresh-profile test is the check for it.

### Measurements

CI run 49532291885 at `65dbe76`, on the CI runners named at the top. Step 4
has changed little yet, so these mostly show how much runners differ: the
same LeanDoc took 468 ms to its first page here and 821 ms in the reading
branch's run.

| System | App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- | --- |
| Windows | LeanDoc 0.6.1 | small.docx | 56 ms (48 to 67) | 468 ms (447 to 487) | 87.5 MiB (87.3 to 90.1) |
| Windows | LeanBook | nothing (empty window) | 47 ms (45 to 69) | 400 ms (390 to 429) | 82.4 MiB (82.0 to 85.0) |
| Windows | LeanBook | small.epub | 57 ms (48 to 70) | 449 ms (440 to 458) | 85.6 MiB (85.2 to 121.7) |
| Windows | LeanBook | thousand-pages.epub | 53 ms (45 to 63) | 428 ms (405 to 442) | 87.2 MiB (86.6 to 87.8) |
| Windows | LeanBook | image-heavy.epub | 53 ms (45 to 56) | 514 ms (493 to 541) | 93.8 MiB (90.9 to 95.9) |
| Linux | LeanDoc 0.6.1 | small.docx | 148 ms (146 to 154) | 546 ms (538 to 557) | 246.1 MiB (241.8 to 248.0) |
| Linux | LeanBook | nothing (empty window) | 152 ms (144 to 153) | 874 ms (429 to 877) | 212.7 MiB (211.1 to 213.8) |
| Linux | LeanBook | small.epub | 145 ms (144 to 147) | 933 ms (505 to 962) | 219.9 MiB (217.4 to 223.3) |
| Linux | LeanBook | thousand-pages.epub | 149 ms (144 to 154) | 957 ms (540 to 963) | 225.7 MiB (223.2 to 227.2) |
| Linux | LeanBook | image-heavy.epub | 147 ms (142 to 149) | 584 ms (572 to 1003) | 256.3 MiB (250.9 to 257.4) |

Windows ZIP: 489,555 bytes, against LeanDoc 0.6.1's 1,194,992.

Against LeanDoc with a small document, LeanBook with the small book:

- Windows: first page 19 ms sooner and the tree 1.9 MiB lower at the
  median. Miss: the window became visible 1 ms later (57 against 56 ms),
  with overlapping ranges. One run of the small book peaked at 121.7 MiB;
  the other four stayed between 85.2 and 86.6 MiB. I have not found why.
- Linux: window visible 3 ms sooner and the tree 26.2 MiB lower. Miss: the
  first page took 933 ms at the median against 546 ms. Three of five runs
  were slow (933, 957, 962 ms); the other two (505, 536 ms) beat every
  LeanDoc run. The cause is the request filter (see the reading branch).

### Known gaps

- The third-chapter launch is not explained. If it happens again with
  `--trace-timing`, the chapter lines name what chose the chapter.
- The rest of step 4: tabs, drag and drop, the remembered place and the
  button that clears it, the paged view, text options and Find.
- The slow Linux first pages (see the reading branch); a fix waits for an
  answer.
