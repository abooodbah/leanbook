# LeanBook: a free, read-only EPUB reader for Windows and Linux

Open an EPUB book without a library or an account. LeanBook shows one chapter
at a time and remembers where you stopped. Nothing in a book runs, and
nothing a book points to is fetched. MIT licensed, no telemetry.

[Website](https://abooodbah.github.io/leanbook/) · [Microsoft Store](https://apps.microsoft.com/detail/9NZZJ07BGFM6) · [For IT](https://abooodbah.github.io/leanbook/for-it/) · [Releases](https://github.com/abooodbah/leanbook/releases) · [Releases feed (Atom)](https://github.com/abooodbah/leanbook/releases.atom) · [All Lean apps](https://abooodbah.github.io/)

[![Latest release](https://img.shields.io/github/v/release/abooodbah/leanbook)](https://github.com/abooodbah/leanbook/releases/latest) [![Microsoft Store](https://img.shields.io/badge/Microsoft%20Store-9NZZJ07BGFM6-0078d4)](https://apps.microsoft.com/detail/9NZZJ07BGFM6) [![Chocolatey version](https://img.shields.io/chocolatey/v/leanbook)](https://community.chocolatey.org/packages/leanbook) [![MIT license](https://img.shields.io/github/license/abooodbah/leanbook)](LICENSE) [![GitHub downloads](https://img.shields.io/github/downloads/abooodbah/leanbook/total)](https://github.com/abooodbah/leanbook/releases)

<a href="https://apps.microsoft.com/detail/9NZZJ07BGFM6"><img src="docs/images/microsoft-store-badge.svg" width="201" height="55" alt="Download LeanBook from the Microsoft Store"></a>

Listed in [awesome-linux-apps](https://github.com/cuongtk8/awesome-linux-apps)

<a href="https://www.youtube.com/watch?v=hLRPqJZLXgM"><img src="site/assets/leanbook-video.jpg" width="480" alt="Watch the one-minute video: How to open an EPUB file on Windows (free)"></a>

[Watch the one-minute video: How to open an EPUB file on Windows (free)](https://www.youtube.com/watch?v=hLRPqJZLXgM)

![LeanBook on Windows showing two pages of a generated book in columns, with the chapter list beside them](site/assets/leanbook-paged-windows.png)

*The paged view on Windows. A capture from CI of a generated book; the title
and author are invented.*

LeanBook 0.3.0, which adds bookmarks, was released on 2026-12-30:
<https://github.com/abooodbah/leanbook/releases/tag/v0.3.0>. CI builds and
tests the packages below on every change.

LeanBook is one of the Lean apps: <https://abooodbah.github.io/>.

## What it opens

- EPUB 2 and EPUB 3 books without DRM (`.epub`).
- The reading order from the book's spine. The contents from the EPUB 3
  navigation document, or from `toc.ncx` in an EPUB 2 book; a book with
  neither lists its chapters by number.
- The title, author, language and cover from the book's package.
- Right-to-left books, such as Arabic and Hebrew, and vertical Japanese
  text, in the page direction the book asks for.
- Books whose fonts are obfuscated by the method the EPUB standard
  publishes. Such a book is not protected, and it opens.
- A chapter that cannot be read is named, and the rest of the book opens.

A book with DRM gets a message that it is protected and that LeanBook
cannot open it. LeanBook does not try to remove or get round DRM. A
fixed-layout book opens with a notice that its pages may not look as
designed.

## What it does not do

- It does not open `.mobi`, `.azw3`, `.fb2` or PDF files.
- It does not play audio or video, and it never runs a script from a book.
- It has no library, no editing, no account and no sync.
- It makes no network requests of its own: no update check and no
  telemetry.

## Reading

- Open a book from the file manager, with the Open button, by dropping it
  on the window, or from the command line. Several books open as tabs in
  one window.
- The contents are at the side, with the current chapter marked.
- The view scrolls by default. The paged view shows one or two columns.
  Next and previous page and chapter work by key, wheel and click.
- Bookmarks, listed beside the book by chapter and how far into it.
- The place in each book is kept, and it survives a change of text size or
  window width. It is kept for the book, not for the file, so it follows a
  book that is moved or renamed. Back returns after a link or a footnote.
- Text size, line spacing, page width, and the book's fonts or the
  reader's own.
- Five themes: System, Light, Dark, Dim and Dusk. In the dark themes a
  book's own colours are changed so its text stays readable. Pictures are
  not changed.
- Find searches the whole book and lists the results under each chapter's
  name.
- Footnotes and links inside the book work. Text can be selected and
  copied.
- Settings show every option and every key.

## Keyboard

| Key | Action |
| --- | --- |
| Ctrl+O | Open a book |
| Ctrl+Shift+T | Change the theme |
| Ctrl+/ | Settings and shortcuts |
| F6 | Next part of the window |
| Shift+F6 | Previous part of the window |
| Esc | Close the settings panel |
| Alt+Page Down | Next chapter |
| Alt+Page Up | Previous chapter |
| Alt+Left | Back after following a link |
| Ctrl+D | Bookmark this place |
| Page Down, Space | Next page, or down a screen |
| Page Up, Shift+Space | Previous page, or up a screen |
| Down | Next page, or down a line |
| Up | Previous page, or up a line |
| Right | The page to the right |
| Left | The page to the left |
| Home | Start of the chapter |
| End | End of the chapter |
| Ctrl+F | Find in book |
| F3 | Next result |
| Shift+F3 | Previous result |
| Ctrl++ | Larger text |
| Ctrl+- | Smaller text |
| Ctrl+0 | Text size back to 100% |
| Ctrl+Tab | Next tab |
| Ctrl+Shift+Tab | Previous tab |
| Ctrl+W | Close the tab |
| Ctrl+1 to Ctrl+8 | Go to a tab by position |
| Ctrl+9 | Go to the last tab |

## Languages and accessibility

- The interface is in English, Simplified Chinese, Japanese and Russian.
  Settings offer these and System, which follows the system's language. A
  change applies at once, and open books stay where they are. Cyrillic
  letters are drawn with the system font, because the bundled font holds
  Latin letters only.
- Every control can be used from the keyboard. F6 moves between the
  toolbar, the tabs, the contents and the book.
- Every control has a name for screen readers, the chapter frame is named
  by the chapter, and a page turn is announced.
- Under a Windows high contrast theme the controls keep visible borders,
  and the current chapter, result and tab are underlined.

CI checks that every control has a name, and checks the Windows build under
forced colours, which it emulates. LeanBook has not yet been tried with a
screen reader, with touch, or under a real high contrast theme.

## Safety and privacy

- Every book is treated as untrusted. A chapter is shown in a sandboxed
  frame, apart from the reader's own page, so a book's styles cannot cover
  or change LeanBook's controls. Scripts, event handlers, forms, plug-ins
  and embedded frames are removed.
- Nothing a book points to is fetched. LeanBook answers every request a
  page makes itself and refuses the rest. On Linux a small module, loaded
  from LeanBook's own folder, stops every other request in the web view.
  CI opens a hostile test book on both systems with a local listener that
  must receive nothing.
- A web link opens in your browser only when you click it.
- A book is opened read-only and is never changed or unpacked to disk.
  Limits on the number of entries, their sizes and their compression make a
  ZIP bomb fail quickly with a message.
- The reading positions and the bookmarks stay on the computer, with no text
  from the books: `places.txt` and `bookmarks.txt` in
  `%LOCALAPPDATA%\LeanBook` on Windows and in `~/.local/state/leanbook` on
  Linux. Settings have a button that forgets all reading positions, which
  leaves the bookmarks, and one that removes all bookmarks.

### Privacy policy

This program will not transfer any information to other networked systems
unless specifically requested by the user or the person installing or
operating it. LeanBook's own code makes no network requests and fetches
nothing a book points to. The page is drawn by the system's web runtime
(the Microsoft Edge WebView2 Runtime on Windows, WebKitGTK on Linux),
which may contact its vendor on its own.

## Install

Each release file has a `.sha256` file beside it and a build provenance
attestation.

### Windows

With Chocolatey, from an administrator shell:

```powershell
choco install leanbook
```

`LeanBook-v0.3.0-windows-x64.zip` holds `LeanBook.exe` and what it needs.
LeanBook needs 64-bit Windows and the Microsoft Edge WebView2 Runtime. It
runs from the folder you extract it to. To install it for the current user,
with no administrator rights, run this in the extracted folder:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\installer\install.ps1
```

It installs to `%LOCALAPPDATA%\Programs\LeanBook` and offers LeanBook for
`.epub` files in Open With and Default Apps. It makes LeanBook the default
for `.epub` only when no other app is. `installer\README.md` has the
details.

CI tests the ZIP, the installer and the uninstaller on GitHub's Windows
Server 2025 runner. A Microsoft Store package is made and installed there
with a test certificate. LeanBook is also in the Microsoft Store:
https://apps.microsoft.com/detail/9NZZJ07BGFM6.

### Linux

`LeanBook-v0.3.0-linux-x86_64.deb` is for Ubuntu 24.04 and other Debian
based systems:

```sh
sudo apt install ./LeanBook-v0.3.0-linux-x86_64.deb
```

`LeanBook-v0.3.0-linux-x86_64.AppImage` holds LeanBook only. It uses the
system's GTK 4 and WebKitGTK 6.0 and needs glibc 2.38 or newer. When the
libraries are missing it says which packages to install.

```sh
chmod +x LeanBook-v0.3.0-linux-x86_64.AppImage
./LeanBook-v0.3.0-linux-x86_64.AppImage
```

CI installs the .deb in a clean Ubuntu 24.04 container, and runs the
AppImage in clean Ubuntu 24.04, Fedora 45 and Arch Linux containers.

### Checking a download

```sh
sha256sum -c LeanBook-v0.3.0-linux-x86_64.deb.sha256
gh attestation verify LeanBook-v0.3.0-linux-x86_64.deb --repo abooodbah/leanbook
```

## Uninstall

- Windows: run `%LOCALAPPDATA%\Programs\LeanBook\uninstall.ps1` with the
  same `powershell.exe` command as the installer. It removes the program,
  the file type entries, the settings key `HKCU\Software\LeanBook` and the
  web view's data. It keeps the reading positions and the bookmarks, in
  `places.txt` and `bookmarks.txt` in `%LOCALAPPDATA%\LeanBook`; delete those
  files to remove them.
- Linux: `sudo apt remove leanbook`, or delete the AppImage. The settings
  are in `~/.config/leanbook` and the reading positions and bookmarks in
  `~/.local/state/leanbook`.

## Measured footprint

CI measured these numbers in run 52835789560, at commit `e676f94`, on
GitHub's `windows-latest` (Windows Server 2025) and `ubuntu-24.04` runners.
Each book was opened five times after one warm-up run; the table gives the
median and the range. Memory is the peak private memory of the whole
process tree, web view included. The books are made by
`tests/fixtures/make_books.py`. The numbers are in `docs/measurements.json`.

| System | Book | Window visible | First page | Memory |
| --- | --- | --- | --- | --- |
| Windows | small | 43 ms (43 to 46 ms) | 436 ms (431 to 436 ms) | 88 MiB (86.5 to 90 MiB) |
| Windows | 1,000 pages | 44 ms (43 to 46 ms) | 439 ms (433 to 449 ms) | 88.7 MiB (87.7 to 89.9 MiB) |
| Windows | many pictures | 45 ms (44 to 49 ms) | 523 ms (518 to 529 ms) | 95.5 MiB (92.3 to 96.7 MiB) |
| Linux | small | 184 ms (179 to 190 ms) | 505 ms (494 to 517 ms) | 233.7 MiB (229.3 to 235.1 MiB) |
| Linux | 1,000 pages | 179 ms (178 to 186 ms) | 548 ms (536 to 568 ms) | 237.2 MiB (232.5 to 237.9 MiB) |
| Linux | many pictures | 183 ms (177 to 190 ms) | 607 ms (600 to 637 ms) | 268.9 MiB (263.6 to 269.3 MiB) |

| Package | Size at commit `e676f94` |
| --- | --- |
| Windows ZIP | 888,610 bytes |
| Debian package | 508,060 bytes |
| AppImage | 1,448,440 bytes |

The run built the v0.3.0 tag, so these are the sizes of the released files.

## Build from source

The commands are the ones CI runs. Both builds need CMake and Node.js 22;
`npm ci` fetches the pinned IBM Plex fonts that the reader ships.

On Windows, with Visual Studio and its C++ tools, in PowerShell:

```powershell
npm ci --ignore-scripts
.\scripts\Get-WebView2Sdk.ps1
cmake -S . -B build -A x64 -DBUILD_TESTING=ON '-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded$<$<CONFIG:Debug>:Debug>'
cmake --build build --config Release --parallel
ctest --test-dir build -C Release --output-on-failure
cmake --install build --config Release --prefix dist
```

`dist\LeanBook.exe` is then ready to run, and `installer\install.ps1`
installs it from `dist\`.

On Ubuntu 24.04:

```sh
sudo apt-get install build-essential cmake ninja-build pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
npm ci --ignore-scripts
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=ON
cmake --build build --parallel
ctest --test-dir build --output-on-failure
```

`scripts/package-linux.sh` and `scripts/package-appimage.sh` make the
.deb and the AppImage.

## Project map

- `src/core/`: the EPUB core, with no interface code: the ZIP reader and its
  limits, the package, contents, paths, the rewriting of chapters and
  styles, places and Find.
- `src/windows/` and `src/linux/`: the hosts, on WebView2 and on GTK 4 with
  WebKitGTK 6.0.
- `assets/`: the reader page shared by both hosts, and the string table
  `assets/text.js` in English, Simplified Chinese, Japanese and Russian.
- `tools/inspect/`: `leanbook-inspect`, which prints what the core reads
  from a book.
- `tests/`: core, reader and host tests, the book generator, measurements
  and the policy checks.
- `installer/`, `packaging/`, `store/msix/` and `scripts/`: the packages.
- `docs/SPEC.md`: the decisions. `docs/ORIGIN.md`: where each file came
  from. `docs/releases/`: release notes. `site/`: the web page,
  deployed by `.github/workflows/pages.yml`.

## Licence

LeanBook is MIT licensed; see `LICENSE`. Third-party components and their
licences are listed in `THIRD_PARTY_NOTICES.md`.
