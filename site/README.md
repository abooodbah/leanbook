# LeanBook site (draft)

A draft of LeanBook's web page: `index.html`, `styles.css` and the files in
`assets/`. There is no build step and no script.

It is not published. Nothing in this repository deploys it: no workflow
publishes a site (`tests/policy/check-release.mjs` checks this), and the
page and `robots.txt` ask search engines to leave it out. Publishing it is
the owner's decision.

## Preview

```sh
python3 -m http.server 8080 --directory site
```

Then open `http://localhost:8080/`. Serve it over HTTP: the fonts do not
load from a `file:` URL.

## Checks

`tests/policy/check-docs.mjs` runs on every build. For the site it checks
the page structure, that nothing loads from another host, that every
picture has alt text and its real size, that every file in `assets/` is
used, the version and the release file names, that every measured number
is in `docs/measurements.json`, and the writing rules. It does not replace
a look in a browser at desktop and phone widths.

## Pictures

Every picture is a capture that CI took of a generated book
(`tests/fixtures/make_books.py`) with `tests/perf/screenshots.py`, in run
49643386663. The titles and authors are invented.

- `assets/leanbook-paged-windows.png`: the Windows `paged-light.png`, the
  generated book `thousand-pages.epub`.
- `assets/leanbook-find-windows-dark.png`: the Windows `find-dark.png`, the
  generated book `small.epub`.
- `assets/leanbook-arabic-linux.png`: the Linux `arabic-rtl-light.png`, the
  generated book `arabic-rtl.epub`.
- `assets/leanbook-icon.svg` is a copy of `brand/leanbook-mark.svg`.
- `assets/fonts/` holds IBM Plex WOFF2 files copied from the pinned
  `@fontsource` packages (OFL-1.1, see `THIRD_PARTY_NOTICES.md`).
