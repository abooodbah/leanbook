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

## In progress

- Step 4, reader features (`book/features`). Done so far: a newly opened
  book starts at its first linear chapter, and nothing else picks a
  chapter while it opens. Each chapter change carries its cause (open,
  next, previous, contents, link, back), which a test run or
  `--trace-timing` prints as `LEANBOOK_CHAPTER`. Every book test checks
  it, a generated book with a non-linear cover checks the first linear
  chapter, and a test opens the vertical book three times on new profiles.
- Not yet: drag and drop, tabs, the remembered place, paged view, text
  options and find; the file type registration that lets a file manager
  start LeanBook with a book (step 6).

## Waiting

- An answer on the Linux start-up fix (below) before step 4 goes on.

## Open questions

- On a real PC the vertical test book once opened at its third chapter,
  on a first launch with a new profile, and could not be reproduced. No
  code path picks a chapter by itself: only opening a book, Next,
  Previous, the contents, a link and Back do, and only opening runs
  without input. The chapter lines now say which one did it.
- On the Linux runner, some LeanBook runs reach the first page about 0.4 s
  later than the others. Two measurement-only CI runs on a scratch branch
  found the cause: the request filter. Without it, 0 of 40 runs were slow;
  with it, 9 of 20 and 4 of 20. The closed proxy makes no difference (9 of
  20 slow without it). Adding the filter before the web view exists (4 of
  20) or loading it compiled from its store (3 of 20) does not help. A fix
  is proposed and waits for an answer.
- On the Windows runner, something moved a new vertical chapter back to the
  far left after the reader had placed it at its start. The reader now
  holds a new chapter at its start (below), but the cause was not found.

## Remaining

- Step 4, reader features.
- Step 5, languages and accessibility.
- Step 6, packaging.
- Step 7, docs.

## Decisions made

- The base is LeanDoc 0.6.1, with LeanSlides 0.2.0's WebView2 start retry.
- Chapters are shown in sandboxed frames where no book script runs, from
  one app origin; every other request is refused by the host
  (`docs/SPEC.md` 3 and 4).
- Linux blocks every non-app request with a WebKit content filter and a
  closed proxy; Windows answers every request itself.
- The place in a book is keyed by the package identifier and package
  document, not the file path, so it follows a moved file (`docs/SPEC.md` 7).
- The interface is English only until step 5; its strings live in one table
  (`assets/text.js`).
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
