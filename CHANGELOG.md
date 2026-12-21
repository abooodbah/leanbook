# Changelog

All notable LeanBook changes are recorded here. The project follows semantic
versioning.

## [0.2.0] - 2026-12-21

### Added

- A Russian interface. LeanBook follows a Russian system language, and
  Settings has a Language choice for Русский. Buttons, settings, messages,
  the Open dialog and the start-up messages are in Russian. Counts in the
  search summary are written so that one form reads correctly for every
  number. Cyrillic letters are drawn with the system font, because the
  bundled font holds Latin letters only.

## [0.1.0] - 2026-12-16

The first version: a read-only EPUB reader for Windows and Linux.

### Added

- Opens EPUB 2 and EPUB 3 books without DRM: the spine, the contents from
  the navigation document or `toc.ncx`, the title, author, language and
  cover. A protected book gets a message, and a fixed-layout book a notice.
  Fonts obfuscated by the published EPUB method are read.
- Shows one chapter at a time in a sandboxed frame. Book scripts, event
  handlers, forms, plug-ins and embedded frames are removed, and nothing a
  book points to is fetched. A web link opens in the browser on a click.
- Right-to-left books and vertical Japanese text.
- Tabs, drag and drop, opening from the command line and, once installed,
  from the file manager.
- The contents with the current chapter marked; next and previous page and
  chapter by key, wheel and click; Back after a link or a footnote.
- A scrolling view and a paged view with one or two columns.
- The place in each book is remembered on the computer, keyed by the book
  so it follows a moved or renamed file. Settings can forget all places.
- Text size, line spacing, page width, book or reader fonts, and the five
  themes: System, Light, Dark, Dim and Dusk.
- Find across the whole book, with results under each chapter's name.
- English, Simplified Chinese and Japanese from one string table.
- Keyboard use throughout, F6 between the parts of the window, names on
  every control for screen readers, and Windows high contrast.
- A Windows ZIP with a per-user installer, a Microsoft Store package
  (built and tested, not submitted), a .deb and an AppImage, each with a
  `.sha256` file. A version tag makes a draft release with build
  provenance attestations.
