# LeanBook specification

This file records the decisions LeanBook is built on. Code and tests follow
it. When a decision changes, this file changes in the same pull request.

## 1. What LeanBook is

A read-only reader for EPUB 2 and EPUB 3 books without DRM, for Windows
(Win32 and WebView2) and Linux (GTK 4 and WebKitGTK 6.0). It is the fifth Lean
app and looks and behaves like LeanDoc, LeanMark, LeanRows and LeanSlides.

Out of scope in 0.1: `.mobi`, `.azw3`, `.fb2`, PDF, audio and video playback,
scripted content, exact fixed-layout pages, library management, editing and
accounts.

## 2. Parts

- **Core** (`src/core`): portable C++17 with no Windows, Linux or interface
  code. It reads the book file, never writes it, and never unpacks anything to
  disk. It answers three questions: what is this book (the report), what are
  the bytes of this part (served on demand), and where was I (places).
- **Hosts** (`src/windows`, `src/linux`): one window with tabs. A host opens
  the file, asks the core for the report, serves the reader page and the
  book's parts from one origin, and refuses every other request.
- **Reader** (`assets`): one page shared by both hosts. The app's controls
  (toolbar, tabs, contents, find, settings) live in the top document. Each
  chapter is shown in its own frame.

## 3. Origins and requests

| | Windows | Linux |
| --- | --- | --- |
| App origin | `https://app.leanbook.invalid/` | `leanbook://app/` |
| Reader page | `/reader.html?lang=<en, zh-CN, ja or ru>` | the same |
| Reader assets | `/<name>` from the installed `assets` folder | the same |
| Book parts | `/book/<tab>/<generation>/<archive path>` | the same |

- The archive path in a URL is percent-encoded UTF-8, one segment per path
  segment. The host decodes it and asks the core for that part. The core
  resolves it inside the archive only (section 6).
- `<tab>` and `<generation>` are decimal numbers. A request for a tab that is
  not the active one, or for an older generation, gets 404, so a closed or
  reloaded book can never be read through an old URL.
- Every response carries `X-Content-Type-Options: nosniff` and
  `Cache-Control: no-store`.
- **Windows** registers a WebResourceRequested filter for every URL (`*`)
  and every source (page, frames and workers), answers the app origin
  itself, and answers anything else with 403 without contacting the network.
  Navigation away from the reader page is cancelled; new windows, downloads
  and permission requests are refused.
- **Linux** registers the `leanbook` scheme and loads a request guard into
  every WebKit web process: a web process extension that stops each request
  a page makes unless it is for `leanbook://app/`, a blob of that origin,
  `data:` or `about:`, before the request is sent, and tells the window about
  each one it stops. The guard is `libleanbook-request-guard.so` in
  `lib/leanbook/web-process-extension/`, found at a path the build fixes
  relative to the program (`../lib/leanbook/web-process-extension` from
  `bin/leanbook`), never from the environment or a search path; that folder
  holds nothing else. The window serves no request until a web process has
  said that the guard runs in it. If the guard file is missing the window
  refuses at once; if the guard has not said it runs within 15 seconds the
  window refuses everything it held. Either way it says so, and no page
  loads. The network session's proxy points at a closed local port as a
  second barrier. Navigation away from the reader page, new windows,
  downloads and permission requests are refused. WebSockets do not pass the
  guard; both page policies refuse them (`connect-src 'none'`) and the proxy
  is closed. (Until step 4 a WebKit content filter did this job; it made
  some starts about 0.4 s slower, measured in the step 4 pull request text.)
- The only navigations allowed are the reader page, `about:blank`, and a
  chapter under `book/` in the chapter frame.
- A web link in a book opens in the user's browser only when it is clicked:
  the reader asks the host, and the host opens it only after
  `NormalizeExternalLink` (http, https with a host, or mailto) accepts it.
- Both hosts count refused requests. With a test hook they print each one as
  `LEANBOOK_BLOCKED <url>`.

## 4. Chapter isolation

Built in step 3 (`src/core/Serve.*`, `assets/reader.js`).

- A chapter is shown in an `<iframe>` whose `sandbox` attribute is
  `allow-same-origin allow-scripts` and nothing else: no forms, pop-ups,
  modal dialogs, top navigation or downloads. The reader's own page reaches
  the frame's document to lay it out, follow its links, search it and track
  the place.
- `allow-scripts` is there for the reader's own listeners, not the book's
  scripts. WebKitGTK does not run event listeners that the reader page adds
  to a frame sandboxed without it, so links and keys in a chapter would do
  nothing on Linux (checked in step 3; Chromium runs them either way). The
  book still runs nothing: the core removes every script and handler, and
  every chapter is served with `script-src 'none'`. The smoke probe adds a
  script to each chapter it opens and fails if that script runs
  (`src/core/SmokeProbe.h`).
- Book parts are served with this Content Security Policy header:
  `default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
  font-src 'self'; script-src 'none'; object-src 'none'; frame-src 'none';
  form-action 'none'; base-uri 'none'; media-src 'none'; connect-src 'none'`.
- The core rewrites every chapter before it is served: elements and
  attributes from an allow list only, so scripts, event handlers, forms,
  embedded frames, objects and plug-ins never reach the page. An element
  outside the list keeps its text (an object's or video's fallback) unless it
  is one that only runs, loads or collects something, which goes with its
  content. Links inside the book point to the book part URL and are marked
  `data-leanbook-link="internal"`; web links keep their address and are
  marked `external`; any other scheme loses its `href`.
- Every URL in a chapter, a style attribute, a `<style>` element or a style
  sheet is resolved inside the book (section 6). One that names a part of a
  suitable type (a picture for `img`, a style sheet for `@import`) becomes
  that part's URL; anything else, remote URLs included, is removed from
  HTML and becomes the keyword `none` in CSS, so the reader never asks for
  it. (`url("")` is not enough: Chromium records it as a resource.) `data:`
  pictures stay.
- Served types: chapters as `application/xhtml+xml`, style sheets as
  `text/css`, SVG pictures rewritten from the SVG allow list, PNG, JPEG, GIF,
  WebP and BMP pictures, and OpenType, TrueType, WOFF and WOFF2 fonts. Nothing
  else is served: no scripts, audio, video, package or container files.
- A chapter that is not well-formed is shown as far as it could be read,
  with `data-leanbook-broken` on its root, and the reader names it above the
  chapter. A spine item the book lacks is named the same way. The rest of the
  book reads normally.
- In the dark themes the reader sets the chapter's text, link and border
  colours and clears its backgrounds, with `!important`, so text stays
  readable. Pictures are left as they are.
- A book's styles apply inside its frame only. They cannot restyle or cover
  the reader's controls, which are in another document.

## 5. Limits

Every limit fails fast with a named error and one plain sentence. A part that
breaks a limit is never shown in part.

| Limit | Value | Error code |
| --- | --- | --- |
| Book file size | 2 GiB | `too-large` |
| ZIP entries | 20,000 | `too-many-entries` |
| One part, uncompressed | 64 MiB | `part-too-large` |
| All parts together, uncompressed (from the central directory) | 4 GiB | `book-too-large` |
| Compression ratio of a part over 1 MiB | 100 to 1 | `compression-ratio` |
| XML element depth | 256 | `xml-too-deep` |
| Spine items | 10,000 | `spine-too-long` |
| Contents entries | 20,000, at most 16 levels deep | entries past the limit are dropped and reported |
| Entry name length | 512 bytes | `unsafe-entry-name` |

The total is checked from the central directory before anything is
inflated, so a ZIP bomb fails when the book is opened, not when its part is
read. The ratio of every entry is checked at the same time. Each part is
inflated into a buffer of exactly its declared size; a stream that tries to
write more fails, and so does a part whose CRC does not match.

### Errors, problems and notices

The core reports three kinds of finding. Each has a stable code; the reader
turns codes into words from its string table.

- **Errors** stop the book from opening. `too-large`, `read-failed`,
  `not-a-book` (not a ZIP), `corrupt-zip`, `too-many-entries`,
  `unsafe-entry-name`, `duplicate-entry` (two entries with the same name),
  `book-too-large`, `compression-ratio`, `missing-container`,
  `missing-package`, `xml-malformed` and `xml-too-deep` (in the container or
  package document), `empty-spine`, `spine-too-long`, and `drm`.
  Reading one part can fail with `missing-part`, `part-too-large`,
  `compression-ratio`, `encrypted-entry` or `corrupt-zip`; the rest of the
  book still opens.
- **Problems** name one spine item that cannot be shown, so the reader can
  say which chapter: `missing-part`, `not-content` (not XHTML or SVG, and no
  fallback that is) and `ambiguous-part` (section 6).
- **Notices** let the book open with a note: `fixed-layout`,
  `obfuscated-fonts` (restored, see Fonts below), `contents-from-spine` (no nav and
  no NCX; the entries have no titles and the reader numbers them) and
  `contents-truncated`.

### DRM

A book is protected when `META-INF/encryption.xml` names any algorithm
other than the two font obfuscation methods, or when it has
`META-INF/license.lcpl` (Readium LCP) or `META-INF/sinf.xml` (Apple). The
core then stops with `drm` and reads nothing else. It never tries to decrypt.

### Fonts

Fonts obfuscated with the IDPF method (`http://www.idpf.org/2008/embedding`,
the SHA-1 of the unique identifier with white space removed, over the first
1,040 bytes) or the Adobe method (`http://ns.adobe.com/pdf/enc#RC`, the 16
bytes of the `urn:uuid` identifier, over the first 1,024 bytes) are restored
when the part is read. The book itself is not changed.

## 6. Paths inside a book

- Paths are resolved relative to the part that names them. Surrounding white
  space is trimmed, the fragment is kept apart, and a query is dropped. An
  empty path names the part itself; a path that starts with `/` starts at the
  archive root.
- Each segment is percent-decoded on its own. A segment that decodes to
  contain `/`, `\` or a NUL is refused, so an encoded slash cannot add a
  segment.
- `.` and `..` segments are resolved. A path that climbs above the archive
  root is refused, and so is a path that ends in a folder.
- A path that names no entry exactly is looked up again without regard to
  ASCII letter case. If two entries match without regard to case, the exact
  match wins; with no exact match the part is refused as ambiguous.
- Absolute URLs (`http:`, `https:`, `mailto:` and others) and
  network-path references (`//host/...`) never name a part.
- Entry names in the archive are checked when the book opens: no leading
  `/`, no backslash, no NUL, no `..` segment, no drive letter such as `C:`
  at the start of a segment, and at most 512 bytes. A book with such a name
  fails with `unsafe-entry-name`.

## 7. The place in a book

- **Book key.** The place belongs to the book, not the file name or folder,
  so it follows a moved or renamed file. The key is the FNV-1a 64-bit hash of
  the package's unique identifier, a newline, and the bytes of the package
  document. A changed package document is a different book.
- **Place.** `v1;<spine index>;<element path>;<character offset>`, where the
  element path is the child-element indexes from the chapter's `body` down to
  the element that holds the first visible text, joined by `/`, and the
  offset counts characters inside that element. It does not depend on text
  size, window width or paged or scrolling view.
- **Store.** One small text file per user, a line per book with the key, the
  place and the time it was saved; at most 1,000 books, the oldest dropped
  first. No text from the book is stored. Settings has a button that clears
  the file. A line that breaks these rules is dropped when the file is read
  (`src/core/Places.*`).
  - Windows: `%LOCALAPPDATA%\LeanBook\places.txt`
  - Linux: `$XDG_STATE_HOME/leanbook/places.txt` (`~/.local/state` by default)
  - A test run keeps places only in `LEANBOOK_TEST_DATA_DIR`, and none
    without it.
- **Bookmarks.** A person adds a bookmark at the place shown, sees a book's
  bookmarks in a list beside the book, goes to one, and removes one. A
  bookmark is a place, as above, and how far through the chapter's text it
  is, in thousandths. It is named by the chapter's title in the open book's
  contents and that share, as in "Chapter 2, 39% into the chapter", so
  nothing of the book's text is stored. A page number is not used, since it
  changes with the text size and the window.
- **Bookmark store.** `bookmarks.txt` beside `places.txt`, a line per
  bookmark with the book's key, the place, the share and the time it was
  added (`src/core/Bookmarks.*`). At most 200 bookmarks in a book, 5,000 in
  all and 1 MiB in the file. At a limit the new bookmark is refused with a
  message; an old one is never dropped to make room. The same place is not
  added twice.
  - Every change is written at once and the reader shows what the host
    answers. A change that could not be saved is undone, with a message.
  - A line that breaks the rules is left out when the file is read. Before
    the host then writes the file, it keeps the old one as
    `bookmarks-damaged.txt`. A file that is there but cannot be read is not
    written over.
  - Clearing the reading positions keeps bookmarks. Settings has a second
    button that removes the bookmarks of every book, and the kept copy of a
    damaged file, after a second press within 8 seconds.
  - Going to a bookmark holds its place as when a book opens, and Back
    returns to where the reader was.
- **Saving and finding it.** The reader saves the place 0.4 seconds after
  the view stops moving, when a chapter loads, and when it leaves a book or
  a tab. When a book opens, the host sends the place saved for its key, and
  the reader opens that chapter there. The first character in view is
  found again after a change of text size, line spacing, font, page width
  or window size: the view is held on the place until the reader scrolls,
  types, clicks or touches.
- **Tabs.** Each opened book is a tab. A book whose key is already open is
  not opened twice: its tab comes forward. Only the shown tab's chapter is
  loaded, and the host serves only that tab's parts. A dropped `.epub` file
  opens as a tab; any other dropped file is refused with a message.
- **Paged view.** The chapter is laid out in CSS columns as tall as the
  page, and its frame shows one page at a time by scrolling its own
  document. Pages run left to right, right to left when the chapter's root
  is right to left, and downwards in vertical text. Two columns show only
  for horizontal text, and only when each column can be at least 280 px
  wide. The next page after a chapter's last is the next chapter's first;
  the previous page before a chapter's first is the last page of the one
  before. Keys, the wheel (one page per movement), the page buttons and a
  click in the page's margin turn pages. The place is the same as in the
  scrolling view, so a change of view, text size or window keeps it.

## 8. Settings

- Windows: `HKEY_CURRENT_USER\Software\LeanBook`.
- Linux: `$XDG_CONFIG_HOME/leanbook/settings.ini`.
- Saved values: `Theme` (system, light, dark, dim, dusk) and `Language`
  (system, en, zh-CN, ja, ru); `TextSize` (80, 90, 100, 110, 120, 135, 150, 175,
  200 percent of the book's own size), `LineSpacing` (book, 1.4, 1.6, 1.8,
  2.0), `PageWidth` (narrow, medium, wide, full), `Font` (book, serif,
  sans), `View` (scroll, paged) and `Columns` (1, 2). A value outside these
  lists reads as the default (`src/core/ReaderSettings.h`).
- Test runs (any test hook) never read or write the user's settings.

## 9. Test hooks and measurement

| Flag | Effect |
| --- | --- |
| `--smoke-test [FILE]` | Opens its own window, waits for the reader, checks the page and exits 0 or 1. It never joins a running window and never saves settings. |
| `--trace-timing` | Prints `LEANBOOK_TIMING <event> <ms since process start> [details]` lines. |
| `--exit-after-render=MS` | Closes the window MS milliseconds after the first page is shown. |
| `--screenshot=FILE` | Saves a PNG of the web view 400 ms after the first page is shown, then closes the window. |
| `--guard-test=PORT` | Linux: loads a page with no policy whose style sheet, picture, script and fetch all point at `127.0.0.1:PORT`, prints each request the guard stops, then `LEANBOOK_GUARD_TEST done ready=1` once the guard ran, and closes the window. |

In a test run, `LEANBOOK_TEST_THEME` and `LEANBOOK_TEST_LANGUAGE` choose the
theme and the language, `LEANBOOK_TEST_FORCED_COLORS=1` makes the page see
Windows high contrast on Windows (through the DevTools protocol's
`Emulation.setEmulatedMedia`, since a runner's own setting cannot be
changed), and `LEANBOOK_SMOKE_EXPECT` (`book`, `error` or
`empty`) the state the smoke test expects. `--smoke-test` opens up to four
books as tabs. `LEANBOOK_TEST_ACTIONS` lists steps for the reader, joined
by `;` (`chapter:N`, `next`, `scroll:F`, `tab:N`, `closeTab`,
`textSize:V`, `lineSpacing:V`, `pageWidth:V`, `font:V`, `view:V`,
`columns:V`, `nextPage`, `previousPage`, `page:N` or `page:end`, `key:K`
for a key pressed in the chapter, `wheel:N` for a wheel movement of N
notches, `nudge:F` to move the chapter's view by F pages without a page
turn, `click:nextPage`, `click:previousPage`, `click:left` or
`click:right` for the page's margin, `find:Q`, `findResult:N`,
`findNext`, `openSettings`, `language:L` to choose a language in
Settings, `press:K` for a key pressed where the focus is, `noteFocus`,
`clearPlaces`, `bookmark` to add one, `showBookmarks`, `goBookmark:N`,
`removeBookmark:N`, `clickClearBookmarks`, `back`, `release` to end the
hold on a place, `wait:MS`, `mark`); the smoke check runs after
the last one. With `--screenshot`, the screenshot is taken after the
last step.
`LEANBOOK_TEST_DROP` names a file the host handles as if it were dropped on
the window once the first page shows. A web link the reader asks the
host to open is printed as `LEANBOOK_EXTERNAL <url>` instead of opened.
Each chapter the reader shows is printed as `LEANBOOK_CHAPTER <index>
<cause>`: the spine index and what chose it (`open`, `next`, `previous`,
`contents`, `link`, `back`, `tab` for a tab shown again at its place,
`place` for a remembered place, `find` for a result of Find, or `bookmark`). A newly opened book shows its first linear
spine item with the cause `open`, and nothing else. On Windows,
`LEANBOOK_TEST_DATA_DIR` names the folder that holds the WebView2 profile,
so a test can start on a new profile; on Linux the `XDG_*_HOME` variables
do the same.

Timing events: `process-start`, `window-visible`, `guard-ready` (Linux
only: a web process has said that the request guard runs in it),
`webview-ready`, `reader-ready` (the reader page reported that it runs),
and `rendered` (the
first chapter of a book has loaded in its frame and been sized; with no
book, the empty page; with a book that cannot be opened, the error page).

A dispatch of the build workflow with `compare_with` set to a commit builds
that commit twice and the branch once on one runner, and launches the three
in turns (`tests/perf/compare.py`). The two builds of one commit show how
much the runner's figures vary.

Measurements in each pull request come from CI runners and are labelled as
such: time to a visible window, time to the first readable page, peak memory
of the whole process tree, and the size of the Windows ZIP, each the median
and range of at least five runs, next to LeanDoc 0.6.1 on the same runner.

- Peak memory is the highest sum, over samples every 100 ms, of the private
  memory of every process in the app's tree: private bytes on Windows
  (the app and its WebView2 processes), and private memory (Private_Clean
  plus Private_Dirty from `/proc/<pid>/smaps_rollup`) on Linux (the app and
  its WebKit processes).
- Books for measurement are made by `tests/fixtures/make_books.py`: a small
  book (`small.epub`, three chapters and a cover), a 1,000-page book
  (`thousand-pages.epub`, about 300,000 words) and an image-heavy book
  (`image-heavy.epub`, 24 pictures of 1000 by 680 pixels, about 30 MB).

## 10. Find

- The reader sends `{"type":"find","tab":N,"query":str,"id":N}`. The host
  passes it to the core (`src/core/Find.*`), which answers
  `{"type":"findResults","id":N,"ok":bool,"truncated":bool,"chapters":N,
  "results":[{"spine":N,"ordinal":N,"before":str,"match":str,"after":str}]}`.
  The reader shows only the answer to its latest query, listed under each
  chapter's name.
- The core reads every chapter of the spine in order, one at a time, through
  the same allow list as a chapter it serves (section 4) but without writing
  the chapter, and keeps only the matches: at most
  500, with 40 characters of context on each side. A query is at most
  1,000 bytes and 200 characters once folded.
- The text searched is the chapter body's text nodes in order, leaving out
  text directly inside `style`, `script` and `title` elements. Upper case
  letters in Latin, Greek and Cyrillic match lower case, final sigma matches
  sigma, curly quotes match straight ones, and a run of white space matches
  one space. Soft hyphens, zero width spaces, word joiners and byte order
  marks are left out. Accents are not removed. Matches do not overlap.
- Choosing a result opens its chapter and finds the match again by its
  number in the chapter, by the same rules (`assets/find.js`;
  `tests/fixtures/find-cases.txt` holds cases both sides pass). The match is
  selected and highlighted, and the view is held on it, a third of the way
  down in the scrolling view.

## 11. Languages and accessibility

- **One string table.** Every string the interface shows is in
  `assets/text.js`, in English, Simplified Chinese, Japanese and Russian, and every
  table has every key with the same placeholders. The hosts' own strings
  (the Open dialog, the file type name, and the messages shown when the
  reader cannot start) are the `host.*` keys of the same table, written
  into the hosts at build time by `scripts/host-text.mjs`
  (`src/core/HostText.h`).
- **Choosing a language.** Settings offers System, English, 简体中文,
  日本語 and Русский. A change applies in place: open books stay open where they are,
  and the host saves the choice. System follows the rule in section 8.
- **Keyboard.** Every control can be reached and used with the keyboard.
  F6 and Shift+F6 move between the toolbar, the tabs, the contents (or
  the results of Find) and the book. The contents and the results are one
  Tab stop each; the arrow keys, Home and End move through them. Every key
  is listed in Settings.
- **Screen readers.** Every control has a name. The chapter frame is named
  by the chapter's title; text taken from a book (its title, author,
  contents and the context of Find results) carries the book's language.
  A page turn and a change of text size are announced, and buttons state
  their shortcuts (`aria-keyshortcuts`).
- **Windows high contrast.** Under forced colours the controls keep visible
  borders, and the current chapter, the current result and the selected tab
  are underlined rather than shown by colour alone. Find results use the
  system's highlight colours. WebKitGTK has no forced colours mode, so this
  applies to Windows only.

## 12. Packages

Each package is built and tested in CI on every push; none is published.
The file names carry the version from `package.json`, and each has a
`.sha256` file beside it.

- **Windows ZIP** (`LeanBook-vX-windows-x64.zip`): `LeanBook.exe`,
  `WebView2Loader.dll`, `assets\`, `tools\leanbook-inspect.exe`, the
  notices, `INSTALL.txt` and `installer\`. It runs where it is extracted.
  `installer\install.ps1` installs it for the current user in
  `%LOCALAPPDATA%\Programs\LeanBook` with no administrator rights, and
  offers LeanBook for `.epub` files in Open With and Default Apps through
  the `LeanBook.Book` ProgID, whose command is `"LeanBook.exe" -- "%1"`.
  It takes the default for `.epub` only when no other app owns it.
  `uninstall.ps1` removes all of it. The archive is reproducible: sorted
  entries with a fixed time stamp.
- **Microsoft Store MSIX**: made from the ZIP without the installer, with
  the same `.epub` association and a `leanbook.exe` command alias. The
  Store signs it; CI signs a test copy with a throwaway certificate to
  install and start it, and uploads nothing.
- **Debian package** (`LeanBook-vX-linux-x86_64.deb`): `/usr/bin/leanbook`,
  the request guard in `/usr/lib/leanbook/web-process-extension/`, the
  assets in `/usr/share/leanbook/assets/`, a desktop file for
  `application/epub+zip`, AppStream metadata and icons. Its dependencies
  on GTK 4 and WebKitGTK 6.0 are found by `dpkg-shlibdeps`.
- **AppImage** (`LeanBook-vX-linux-x86_64.AppImage`): the same files under
  `usr/`. GTK 4 and WebKitGTK 6.0 come from the system, as for the .deb;
  `AppRun` checks for them and names the packages to install when they are
  missing. The AppImage tool and runtime are downloaded from pinned
  addresses and checked against pinned SHA-256 digests.
- **Clean systems.** CI installs the .deb in a clean Ubuntu 24.04 container
  with apt, opens a book and purges it, and runs the AppImage in clean
  Ubuntu 24.04, Fedora 45 and Arch Linux containers: first without GTK 4
  and WebKitGTK 6.0 (it must name what to install), then with them, through
  its FUSE mount and extracted, and beside another version's assets.
- **Release.** Only a pushed version tag makes a release, and only as a
  draft: CI checks every file and its checksum, attests their build
  provenance (`actions/attest-build-provenance`), and creates a draft
  GitHub Release with `docs/releases/vX.md` as its text. A person
  publishes it. Nothing is deployed or published on a merge.

## 13. Docs

- The README, `CHANGELOG.md`, the release notes in `docs/releases/` and
  the draft site in `site/` state only what was measured or tested. Every
  measured number they give is in `docs/measurements.json`, which
  `scripts/docs-measurements.mjs` writes from the files one CI run
  uploaded; the file names that run and the commit it measured.
- They name LeanBook's own results only, because the README ships in every
  package and no shipped file names the app LeanBook was copied from. The
  comparison is in the pull request text.
- The release notes for a version are the text of its draft release
  (section 12). The README's key table is the reader's shortcut table.
- The site is a draft. It loads nothing from another host and runs no
  script, it asks search engines to leave it out, and nothing in the
  repository publishes it. Its pictures are CI captures of generated books.
- `tests/policy/check-docs.mjs` checks all of this on every build.
