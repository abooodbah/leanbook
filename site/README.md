# LeanBook site

LeanBook's web page for GitHub Pages: `index.html`, the pages in `for-it/`
and `open-epub-on-windows/`, `styles.css` and the files in `assets/`. There
is no build step and no script except the JSON-LD blocks.
`.github/workflows/pages.yml` checks and deploys it when `site/` changes on
`main`.

## Preview

```sh
python3 -m http.server 8080 --directory site
```

Then open `http://localhost:8080/`. Serve it over HTTP: the fonts do not
load from a `file:` URL.

## Checks

```sh
node site/validate.mjs
node tests/policy/check-docs.mjs
```

`validate.mjs` checks titles, canonical links, social previews, structured
data, the sitemap, `robots.txt`, the manifest, local links and the For IT
facts. `check-docs.mjs` runs on every build and checks that nothing loads
from another host, that every picture has alt text and its real size, that
every file in `assets/` is used, the version and release file names, that
every measured number is in `docs/measurements.json`, and the writing rules.
Neither replaces a look in a browser at desktop and phone widths.

When a page changes, set its `lastmod` in `sitemap.xml`.

## Pictures

Every capture is one that CI took of a generated book
(`tests/fixtures/make_books.py`) with `tests/perf/screenshots.py`, in run
49643386663. The titles and authors are invented.

- `assets/leanbook-paged-windows.png`: the Windows `paged-light.png`, the
  generated book `thousand-pages.epub`.
- `assets/leanbook-find-windows-dark.png`: the Windows `find-dark.png`, the
  generated book `small.epub`.
- `assets/leanbook-arabic-linux.png`: the Linux `arabic-rtl-light.png`, the
  generated book `arabic-rtl.epub`.
- `assets/leanbook-video.jpg`: the thumbnail of the YouTube video, which
  shows LeanBook with an invented book. It links to the video.
- `assets/social-preview.png`: a 1280x640 capture of
  `brand/social-preview.html`, which shows the first capture above.
- `assets/microsoft-store-badge.svg`: the badge the other Lean sites use,
  served from this site.
- `assets/leanbook-icon.svg` is a copy of `brand/leanbook-mark.svg`, and the
  two PNG icons are copies of the files in `brand/`.
- `assets/fonts/` holds IBM Plex WOFF2 files copied from the pinned
  `@fontsource` packages (OFL-1.1, see `THIRD_PARTY_NOTICES.md`).
