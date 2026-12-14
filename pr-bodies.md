# LeanBook pull requests

Three branches, each based on the one before. Open them in this order. None
of them has run on GitHub Actions yet: the repository `abooodbah/leanbook`
did not exist when they were made, so every figure below comes from a Linux
container, not a CI runner, and the Windows code has not been compiled with
MSVC. Each body says what still needs CI.

| Order | Branch | Base | Title |
| --- | --- | --- | --- |
| 1 | `book/scaffold` | `main` | Scaffold LeanBook: an empty window on Windows and Linux |
| 2 | `book/core` | `book/scaffold` | Add the EPUB core: ZIP in place, package, spine, contents and limits |
| 3 | `book/reading` | `book/core` | Read books: chapters from allow lists, served by both hosts |

## 1. Scaffold LeanBook: an empty window on Windows and Linux

- Branch: `book/scaffold`
- Base: `main`
- Commits: `c14cc09` tests only (fails at configure: there is no `CMakeLists.txt` yet, so no host or test builds), `13b5c9e` the scaffold.

### What changed and why

LeanBook starts from LeanDoc 0.6.1 and takes `WebViewStart.h` from
LeanSlides 0.2.0, as the brief asks. Only what an empty reader needs was
copied, and every name was changed: namespace `leanbook`, `LeanBook.exe` and
`leanbook`, `Software\LeanBook` and `leanbook/settings.ini`, window class
`LeanBook.Reader.Window`, mutex `Local\LeanBook.Reader.*`, and a new icon.
`docs/ORIGIN.md` lists each file, where it came from and what changed.

- CMake for both systems; CI on pushes to `main` and `book/**`, pull
  requests and by hand.
- Windows host: Win32 and WebView2. Every request goes through
  `WebResourceRequested` with a filter of `*`; anything outside
  `https://app.leanbook.invalid/` gets 403 without touching the network.
- Linux host: GTK 4 and WebKitGTK 6.0 on the `leanbook://app/` scheme. A
  WebKit content filter blocks every URL that is not `leanbook:`, `data:`,
  `blob:` or `about:`, and the network session's proxy points at a closed
  local port as a second barrier. The reader page loads only after the
  filter is compiled.
- The reader page with LeanDoc's top bar, settings panel, five themes and
  shortcut list. Its strings live in one table (`assets/text.js`).
- `docs/SPEC.md` records chapter isolation, the place format, the limits,
  the request rules and the test hooks. `PROGRESS.md`,
  `THIRD_PARTY_NOTICES.md` (IBM Plex 5.3.0 under the OFL, the WebView2 SDK)
  and a short README.
- `tests/policy/check-names.mjs` fails the build if any file outside the
  origin record, the spec, the progress notes and the measurements names
  the old app, or carries an attribution line.

### Tests

- `leanbook-host-logic`: request rules, asset paths, JSON, hooks, settings,
  external links, the WebView2 start retry.
- `leanbook-name-policy`, `leanbook-reader-unit` (strings and shortcut table).
- `leanbook-{windows,linux}-empty-window`: the real window starts, the page
  shows the empty state in the right language, and no request leaves the
  origin. `-missing-reader` must fail when the assets are missing.

Local Linux result: 5 of 5 passed.

### Mutation results

Logic command: `cmake --build build && ctest --test-dir build -R 'leanbook-(host-logic|name-policy|reader-unit)' --output-on-failure --timeout 120`.
Window command: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'leanbook-linux-empty-window' --output-on-failure --timeout 120`.
After each was reverted: `100% tests passed, 0 tests failed out of 5`. Run on Linux only.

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
not compile (`unused variable 'byte'`); the form above compiles and fails the
test.

### Measurements

Not yet from a CI runner: the repository did not exist, so the workflow has
never run. The workflow measures the empty window five times after a
warm-up, next to LeanDoc 0.6.1 with a small Word file on the same runner,
and records the Windows ZIP size against LeanDoc's 1,194,992 bytes.

In this Linux container (Xvfb, not a CI runner; 5 runs after a warm-up;
median with the range in brackets):

| App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- |
| LeanDoc 0.6.1, built from its tag | small.docx | 183 ms (171 to 196) | 434 ms (409 to 465) | 244.7 MiB (242.3 to 247.5) |
| LeanBook at `book/scaffold` | nothing (empty window) | 195 ms (172 to 234) | 373 ms (334 to 410) | 210.5 MiB (210.2 to 213.9) |

LeanDoc was built here from tag `v0.6.1` because its release files could not
be fetched from this container; the workflow uses the released package.

### Known gaps

- The Windows host has never been compiled with MSVC or run. A MinGW syntax
  check passes apart from the WRL classes MinGW lacks.
- No Windows ZIP size yet.
- English only; no Chinese or Japanese strings yet (step 5).

## 2. Add the EPUB core: ZIP in place, package, spine, contents and limits

- Branch: `book/core`
- Base: `book/scaffold`
- Commits: `35dff8d` tests only (fails to build: `tests/core/CoreTests.cpp:13:10: fatal error: core/Entities.h: No such file or directory`), `14fd637` the core, `80965d2` generated books, fuzzing and a macOS build of the core.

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
  archive only; a path that climbs out is refused; a name that differs only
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
  generated books. Locally: 10,589 runs in 31 seconds, no crash.
- CI job `core-macos`: the core and its tests built alone on macOS, to show
  it needs no Windows or Linux code. Not yet run.

Local Linux result: 7 of 7 passed (with the scaffold's tests).

### Mutation results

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
made the test run loop; ctest stopped it at `***Timeout 120.05 sec`. M8 was
first written without `std::string(...)` and did not compile.

### Measurements

The hosts do not use the core yet, so the window is the scaffold's.
In this Linux container (Xvfb, not a CI runner; 5 runs after a warm-up;
median with the range in brackets):

| App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- |
| LeanDoc 0.6.1, built from its tag | small.docx | 183 ms (171 to 196) | 434 ms (409 to 465) | 244.7 MiB (242.3 to 247.5) |
| LeanBook at `book/core` | nothing (empty window) | 168 ms (159 to 210) | 347 ms (315 to 375) | 209.7 MiB (208.4 to 210.9) |

No Windows ZIP size yet; it needs the workflow.

### Known gaps

- Not yet run on CI, so the fuzz job, the macOS job and MSVC have not been
  tried.
- A spine item that is neither XHTML nor SVG and has no fallback is reported
  as a problem; the reader names it in step 3.
- Contents built from the spine have no titles; the reader numbers them
  instead of reading every chapter for a heading.

## 3. Read books: chapters from allow lists, served by both hosts

- Branch: `book/reading`
- Base: `book/core`
- Commits: `be2b06a` tests only (fails to build: `tests/core/ServeTests.cpp:15:10: fatal error: core/Library.h: No such file or directory`), `c209f27` reading, `3721a7b` CI measurements of three books and screenshots, `3321f70` a test for handlers on MathML and SVG elements (see R1).

### What changed and why

- Core (`src/core/Serve.*`, `Css.*`): each chapter is parsed and written
  again from an XHTML, SVG and MathML allow list. Scripts, event handlers,
  forms and their controls, frames, objects, embeds, applets, `base`,
  `meta` and templates are removed; an element outside the list keeps its
  text (an object's or a video's fallback). Every URL in a chapter, a style
  attribute, a `<style>` element or a style sheet is resolved inside the
  book: it becomes that part's URL under `/book/<tab>/<generation>/`, or it
  is removed (`url("")` in CSS). Web links stay links, marked for the
  browser. Pictures and fonts are served as stored, obfuscated fonts
  restored; scripts, audio, video and the package files are never served.
- A chapter that is not well-formed is shown as far as it could be read and
  marked; the reader names it above the chapter. A spine item that is
  missing or not content is named the same way, and the rest of the book
  reads.
- `src/core/Library.*`: the open books of a window, shared by both hosts.
  Only the active tab's parts are served; another tab, an older generation
  or a closed book gets 404.
- Both hosts: books named on the command line or handed to a running window
  open; Open and Ctrl+O show the system's file dialog. Book parts are served
  with `script-src 'none'` and the rest of the policy in `docs/SPEC.md`. A
  web link opens in the browser only when it is clicked, after
  `NormalizeExternalLink`. On Windows the book file is opened so that it can
  still be moved or renamed while it is open, and the request filter covers
  frames and workers as well as the page.
- Reader: one chapter at a time in a frame, sized to the chapter so the
  reader scrolls; the contents with the current chapter highlighted;
  next and previous chapter by button and by Alt+Page Down and Alt+Page Up;
  links between chapters and footnote links; Back (Alt+Left or the mouse's
  back button); right-to-left books (the chapter buttons turn round) and
  vertical Japanese (the chapter is as tall as the view and scrolls from the
  right); the book's language on chapters that state none; dark themes that
  set text, link and border colours and clear backgrounds, leaving pictures
  as they are; a notice for fixed-layout books.
- Test hooks: `--screenshot=FILE`, and `LEANBOOK_TEST_THEME` in test runs.

One decision changed from the scaffold's spec, and the spec now says so:
the chapter frame's sandbox is `allow-same-origin allow-scripts`, not
`allow-same-origin` alone. WebKitGTK does not run the reader's own event
listeners in a frame sandboxed without scripts (checked here: a click
dispatched in the chapter reached 0 listeners), so links and keys in a
chapter would do nothing on Linux. Chromium runs them either way. The book
still runs nothing: the allow list removes every script and handler, and
the chapter's policy is `script-src 'none'`. Each smoke test now adds a
script to the chapter and fails if it runs (mutation R9 below shows that
check depends on the policy).

### Tests

- `leanbook-serve`: 92 checks on the allow lists, links, pictures, styles,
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
  click in the chapter.
- The hostile book points every remote reference (scripts, images,
  `srcset`, fonts, `@import`, a background, a refresh, `base`, a form, an
  iframe, an object, an embed, a video, SVG) at a local TCP listener run by
  the test. The test fails if the listener receives any connection, if any
  request is refused or blocked, or if clicking the book's web link does not
  reach the host as exactly one `LEANBOOK_EXTERNAL` line.

Local Linux result: 18 of 18 passed. Hostile book: 0 connections, 0 refused
requests, the web link reached the host once.

Not run here: the ten Windows book tests and the Windows screenshots, which
need the workflow.

### Mutation results

Core command: `cmake --build build --target leanbook_serve_tests leanbook_core_tests leanbook-inspect && ctest --test-dir build -R 'leanbook-(serve|core)' --output-on-failure --timeout 120`.
Window command: `cmake --build build && dbus-run-session -- ctest --test-dir build -R 'leanbook-linux-book' --output-on-failure --timeout 120`.
After each was reverted: `100% tests passed, 0 tests failed out of 18`. Run on Linux only.

| # | File | Mutation | Command | First failing line |
| --- | --- | --- | --- | --- |
| R1 | `src/core/Serve.cpp` | the event-handler rule turned off | core | survived at `c209f27`; after `3321f70`: `FAIL  MathML and SVG elements lose their event handlers and keep their other attributes` |
| R2 | `src/core/Serve.cpp` | `script` taken off the list removed with its content | core | `FAIL  scripts are removed with their text` |
| R3 | `src/core/Css.cpp` | every CSS URL left as the book wrote it | core | `FAIL  style attributes keep their rules but lose remote URLs, however escaped` |
| R4 | `src/core/Serve.cpp` | every `data:` URL, and every plain path, kept as a picture source | core | `FAIL  a picture named in other letter case and encoding is found` |
| R5 | `src/core/Serve.cpp` | links of any scheme kept | core | `FAIL  scripts are removed with their text` (the `javascript:` link survives) |
| R6 | `src/core/Serve.cpp` | the type a reference needs is ignored | core | `FAIL  a script is never a picture` |
| R7 | `src/core/Serve.cpp` | broken chapters not marked | core | `FAIL  a broken chapter is marked as broken` |
| R8 | `src/core/Library.cpp` | tabs that are not active are served | core | `FAIL  an inactive tab is not served` |
| R9 | `src/linux/LinuxApp.cpp` | book parts sent without their Content Security Policy | window | `leanbook-linux-book-small`: `FAIL the smoke probe failed`; the probe read `"frameScript":1` |
| R10 | `src/core/HostRules.h` | the chapter frame's navigation refused | window | `leanbook-linux-book-small`: `FAIL no smoke result line` (no chapter loaded; the smoke test timed out) |
| R11 | `assets/reader.js` | a clicked web link never sent to the host | window | `leanbook-linux-book-hostile`: `FAIL web link lines were [], expected ['LEANBOOK_EXTERNAL http://127.0.0.1:56599/page.html']` |
| R12 | `assets/reader.html` | `allow-scripts` removed from the chapter frame | window | `leanbook-linux-book-small`: `FAIL the smoke probe failed`; the probe read `"heard":0` |

Survivor R1: the HTML and SVG allow lists drop handlers anyway, but MathML
keeps most attributes, and no test had a handler on a MathML element.
`3321f70` adds that test (and a MathML handler to the hostile book); R1 then
fails as shown. R3 and R6 were first written in forms that did not compile
(an unused parameter); the forms above compile and fail the tests.

### Measurements

In this Linux container (Xvfb, not a CI runner; 5 runs after a warm-up;
median with the range in brackets). "First page" is the first chapter
loaded and sized in its frame.

| App | Opened | Window visible | First page | Peak private memory of the tree |
| --- | --- | --- | --- | --- |
| LeanDoc 0.6.1, built from its tag | small.docx | 183 ms (171 to 196) | 434 ms (409 to 465) | 244.7 MiB (242.3 to 247.5) |
| LeanBook | nothing (empty window) | 188 ms (167 to 207) | 353 ms (336 to 380) | 212.3 MiB (211.2 to 214.9) |
| LeanBook | small.epub (334 KB) | 177 ms (168 to 238) | 418 ms (408 to 488) | 222.3 MiB (219.0 to 224.7) |
| LeanBook | thousand-pages.epub (about 300,000 words) | 174 ms (166 to 195) | 422 ms (394 to 487) | 225.7 MiB (225.2 to 228.3) |
| LeanBook | image-heavy.epub (about 30 MB, 24 pictures) | 199 ms (166 to 231) | 506 ms (457 to 567) | 257.9 MiB (252.5 to 260.6) |

Against LeanDoc with a small document, the small book is not worse here:
the first page came 16 ms sooner at the median and the tree peaked 22 MiB
lower. The image-heavy book costs most: its first chapter holds six
1000 by 680 pictures, decoded in the web process. These are container
figures; the workflow measures the same on both systems, and the Windows ZIP
size, once it runs.

### Screenshots

Linux, from `tests/perf/screenshots.py` in this container: `epub2-ncx`
("Letters from the Orchard"), `arabic-rtl` and `japanese-vertical`, each in
Light and Dark. The workflow saves the same six on each system as the
`windows` and `linux` artifacts.

### New strings

All in English; no Chinese or Japanese strings yet (step 5). New keys:
`contents.*`, `book.label`, `chapter.*`, `notice.fixedLayout`,
`notice.contentsTruncated`, `error.*`, `shortcut.open`,
`shortcut.nextChapter`, `shortcut.previousChapter`, `shortcut.back`,
`shortcut.group.reading`. `open.title` now names Ctrl+O, which works.

### Known gaps

- Windows: not compiled with MSVC or run; no Windows screenshots or figures.
- One chapter at a time: no continuous scrolling into the next chapter yet,
  no paged view, no remembered place, no text options, no find, no tabs and
  no drag and drop (step 4).
- Footnotes are followed as links; they do not open in a pop-up.
- In the dark themes, a picture drawn in black on a transparent background
  can be hard to see, because pictures are not changed.
- A book font is used when the book's CSS names it; the choice between book
  and reader fonts comes with the text options.
