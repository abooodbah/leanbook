# LeanBook progress

The plan has seven steps, each on its own `book/` branch based on the one
before. The decisions are in `docs/SPEC.md`; where files came from is in
`docs/ORIGIN.md`.

## Done

- Step 1, scaffold (`book/scaffold`): CMake, CI on Windows and Linux, notices,
  the origin record, the spec, an empty window on both systems with the
  request rules in place, and the measurements against LeanDoc 0.6.1.
- Step 2, EPUB core (`book/core`): ZIP reading in place with the limits,
  the package, spine, contents (nav, NCX or spine), metadata, cover, paths,
  encodings, HTML entities, DRM detection and font de-obfuscation, with no
  interface code. Tests: built-in books in `tests/core/CoreTests.cpp`
  (with truncated and edited copies), books from
  `tests/fixtures/make_books.py` opened through `leanbook-inspect`, a
  libFuzzer run under AddressSanitizer and UBSan in CI, and a build of the
  core alone on macOS.
- Step 3, reading a book (`book/reading`): the core rewrites chapters,
  style sheets and SVG from allow lists and serves pictures and fonts; both
  hosts open books named on the command line or handed to a running window,
  and from the Open button and Ctrl+O, serve their parts under `book/` with
  the chapter policy, and open web links in the browser on a click; the
  reader shows one chapter at a time in a frame, with the contents, next and
  previous chapter, links, footnote links, Back, right-to-left and vertical
  books, broken and missing chapters, and readable dark themes. The hostile
  book runs on both hosts with a local listener that must receive nothing.
  CI is green on Windows and Linux, with screenshots of three generated
  books on both. Accepted after review.

- Step 4a, reader features (`book/features`): a new book starts at its
  first linear chapter and each chapter change carries its cause; tabs, drag
  and drop, the remembered place (kept per book key, held through text,
  width and view changes), text size, line spacing, page width, font, the
  five themes and a Settings button that clears the places.
- The Linux request guard (option A): a web process extension loaded from
  `../lib/leanbook/web-process-extension` beside the program, fixed at build
  time. It passed the timing gate (0 of 20 runs slow) and replaced the
  content filter; a test fails when it is missing or does not load.
- Step 4b, paged view and Find (`book/paged-find`): one or two columns,
  pages by key, wheel, buttons and margin clicks across chapters, right to
  left and vertical books; Find across the whole book in the core, results
  under each chapter's name, the match selected and held in view.
- Step 5, languages and accessibility (`book/languages`): Simplified
  Chinese and Japanese for every string, the hosts' own strings from the
  same table, a language change in place, F6 regions, one Tab stop for the
  contents and the results, names on every control, page turns announced,
  and Windows high contrast (tested by emulation in CI).

- Step 6, packaging (`book/packaging`): the Windows ZIP with the installer
  scripts, the Store MSIX made and installed with a test certificate, the
  .deb and the AppImage, checksums, and a release job that only runs for a
  pushed version tag, attests the files and makes a draft. The .deb is
  installed in a clean Ubuntu 24.04 container and the AppImage runs in
  clean Ubuntu 24.04, Fedora 45 and Arch Linux containers.

- Step 7, docs (`book/docs`): the README, `CHANGELOG.md`, draft release
  notes in `docs/releases/v0.1.0.md`, a draft site in `site/` that nothing
  publishes, and `docs/measurements.json`, written by
  `scripts/docs-measurements.mjs` from CI run 49643386663.
- The PR text for all eight branches is in `pr-bodies.md` on
  `ci/pr-bodies`, with the mutation results and the CI measurements.

## In progress

- Nothing. All seven steps are done and wait for review.

## Waiting

- The owner's review of the eight branches, and the decisions under Open
  questions.
- The owner to delete two scratch branches this session cannot delete:
  `book/scratch-linux-guard` and `book/scratch-mutations-6`.

## Open questions

- The AppImage runtime (type2-runtime) links libfuse statically, which is
  LGPL-2.1. LeanDoc ships the same runtime. It is listed in
  `THIRD_PARTY_NOTICES.md`; whether that is acceptable is the owner's call.
- On the Windows runner, the chapter frame in the Find test was once 547 px
  tall when the chapter was 2,545 px. The reader now measures the frame
  again 100, 300 and 1,000 ms after a chapter loads. The cause was not
  found.
- `tests/hosts/run_book.py` never removes its work folder, so each local
  run of a book test leaves its generated books in the build folder. CI
  runners are thrown away, so only local runs are affected.
- The vertical test book opened at its third chapter once on a real PC.
  The chapter lines now name the cause of every chapter change; no code
  path picks a chapter by itself.

## Remaining

- Tests on a real PC and by a person: a screen reader, touch, a real high
  contrast theme, opening a book from Explorer and from a Linux file
  manager.

## Decisions made

- The base is LeanDoc 0.6.1, with LeanSlides 0.2.0's WebView2 start retry.
- Chapters are shown in sandboxed frames where no book script runs, from
  one app origin; every other request is refused by the host
  (`docs/SPEC.md` 3 and 4).
- Linux blocks every non-app request with the request guard and a closed
  proxy (a WebKit content filter until step 4); Windows answers every
  request itself.
- The place in a book is keyed by the package identifier and package
  document, not the file path, so it follows a moved file (`docs/SPEC.md` 7).
- Every interface string lives in one table (`assets/text.js`) in English,
  Simplified Chinese and Japanese; the hosts' strings are generated from it.
- Ctrl+O is not listed as a shortcut until books open (step 3), so the
  settings panel lists no key that does nothing.
- The core reads a book from its file in place through a byte source, so a
  large book is never loaded into memory whole.
- A book is checked as a whole when it opens (entries, names, total size,
  every ratio, DRM), so it fails before any chapter is shown, not halfway.
- When a book has no nav and no NCX, the contents list the spine without
  titles and the reader numbers them; the core does not read every chapter
  to find a title.
- The chapter frame's sandbox is `allow-same-origin allow-scripts`, not
  `allow-same-origin` alone as first planned: WebKitGTK does not run the
  reader's own listeners in a frame without scripts. Book scripts still do
  not run: the allow list removes them and the chapter's policy is
  `script-src 'none'`, which every smoke test checks (`docs/SPEC.md` 4).
- Only the current chapter is loaded. The frame is as tall as its chapter
  and the reader scrolls it; a vertical chapter is as tall as the view and
  scrolls sideways from the right.
- A CSS URL that names no part of the book becomes the keyword `none`, not
  `url("")`: Chromium records `url("")` as a resource, which the smoke test
  counts as one from outside the app (`docs/SPEC.md` 4).
- A new chapter opens at its start and stays there until the reader first
  scrolls, types, clicks or touches; layout that moves it before then is
  undone. A vertical chapter is fitted to the view's height, so it never
  scrolls up and down.
- CI lets CMake pick the runner's Visual Studio and builds with the static C
  runtime, as LeanDoc does, so `LeanBook.exe` needs no Visual C++
  redistributable.
- The Linux CI job installs `fonts-noto-cjk` for the screenshots and tests.
  LeanBook ships no Chinese or Japanese font and uses the system's.
- Linux stops every request a book makes with a web process extension
  loaded from a path fixed at build time, not with a content filter. It
  fails closed: without it LeanBook shows no book.
- A vertical chapter's scroller runs right to left, so the start of the
  chapter is scroll offset 0 on both engines.
- Paged view uses CSS columns on the chapter's own document and scrolls
  that document a page at a time. Vertical text pages downwards in one
  column.
- Find runs in the core over every chapter as the reader would see it; the
  reader finds match number N again with the same rules, and both sides
  pass the cases in `tests/fixtures/find-cases.txt`.
- The packages are made and tested on every push; only a pushed version
  tag makes a release, and only as a draft. Nothing deploys a site.
- The AppImage carries LeanBook only and uses the system's GTK 4 and
  WebKitGTK 6.0, as LeanDoc's does; it needs glibc 2.38 or newer.
- The README and the site give LeanBook's own measurements only, from
  `docs/measurements.json`; the README ships in every package, and no
  shipped file names the app LeanBook was copied from.
