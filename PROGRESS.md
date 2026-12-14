# LeanBook progress

The plan has seven steps, each on its own `book/` branch based on the one
before. The decisions are in `docs/SPEC.md`; where files came from is in
`docs/ORIGIN.md`.

## Done

- Step 1, scaffold (`book/scaffold`): CMake, CI on Windows and Linux, notices,
  the origin record, the spec, an empty window on both systems with the
  request rules in place, and the measurements against LeanDoc 0.6.1.

## In progress

- Step 2, EPUB core (`book/core`).

## Remaining

- Step 3, reading a book (`book/reading`); then stop and report with
  screenshots.
- Step 4, reader features.
- Step 5, languages and accessibility.
- Step 6, packaging.
- Step 7, docs.

## Decisions made

- The base is LeanDoc 0.6.1, with LeanSlides 0.2.0's WebView2 start retry.
- Chapters are shown in sandboxed frames without scripts, from one app
  origin; every other request is refused by the host (`docs/SPEC.md` 3 and 4).
- Linux blocks every non-app request with a WebKit content filter and a
  closed proxy; Windows answers every request itself.
- The place in a book is keyed by the package identifier and package
  document, not the file path, so it follows a moved file (`docs/SPEC.md` 7).
- The interface is English only until step 5; its strings live in one table
  (`assets/text.js`).
- Ctrl+O is not listed as a shortcut until books open (step 3), so the
  settings panel lists no key that does nothing.
