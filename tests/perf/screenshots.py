#!/usr/bin/env python3
"""Screenshots of generated books in LeanBook, in the Light and Dark themes.

    screenshots.py --exe PATH --out DIR [--books NAME ...] [--wrapper CMD ...]

Each book comes from tests/fixtures/make_books.py, with invented titles and
authors. The app opens it with --screenshot=FILE, which saves a PNG of the
web view once the first page shows and then closes the window. Settings are
not read in a test run; LEANBOOK_TEST_THEME picks the theme.

--views adds views of the reader after steps it takes first
(LEANBOOK_TEST_ACTIONS, as in tests/hosts/run_scenario.py) and with test
settings: the paged view in two columns, a result of Find, bookmarks, the interface
in Simplified Chinese and in Japanese, and Windows high contrast (emulated;
Windows only).
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAKE_BOOKS = HERE.parent / "fixtures" / "make_books.py"
DEFAULT_BOOKS = ["epub2-ncx", "arabic-rtl", "japanese-vertical"]
VIEWS = {
    "paged": ("thousand-pages", "view:paged;columns:2;nextPage", {}),
    "find": ("small", "find:lantern;findResult:2", {}),
    "chinese": ("chinese", "find:\u706f", {"LEANBOOK_TEST_LANGUAGE": "zh-CN"}),
    "japanese": ("japanese-vertical", "openSettings", {"LEANBOOK_TEST_LANGUAGE": "ja"}),
    "bookmarks": ("small", "chapter:1;scroll:0.4;bookmark;chapter:2;bookmark;scroll:0.6;bookmark;goBookmark:0", {}),
    "bookmarks-empty": ("small", "chapter:1;showBookmarks", {}),
    "bookmarks-russian": ("arabic-rtl", "chapter:1;scroll:0.5;bookmark", {"LEANBOOK_TEST_LANGUAGE": "ru"}),
    "contents": ("small", "chapter:1", {}),
    "contrast": ("small", "chapter:1;find:lantern", {"LEANBOOK_TEST_FORCED_COLORS": "1"}),
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--exe", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--books", nargs="+", default=DEFAULT_BOOKS)
    parser.add_argument("--themes", nargs="+", default=["light", "dark"])
    parser.add_argument("--views", nargs="*", default=[], choices=sorted(VIEWS))
    parser.add_argument("--wrapper", nargs=argparse.REMAINDER, default=[])
    args = parser.parse_args()

    books = args.out / "books"
    shots = [(name, name, "", {}) for name in args.books] + [(view, *VIEWS[view]) for view in args.views]
    needed = sorted({book for _, book, _, _ in shots})
    subprocess.run([sys.executable, str(MAKE_BOOKS), str(books), "--only", *needed], check=True)
    failures = 0
    for label, name, actions, settings in shots:
        for theme in args.themes:
            target = (args.out / f"{label}-{theme}.png").resolve()
            env = dict(os.environ, LEANBOOK_TEST_THEME=theme, **settings)
            env.pop("LEANBOOK_TEST_ACTIONS", None)
            if actions:
                env["LEANBOOK_TEST_ACTIONS"] = actions
            command = list(args.wrapper) + [args.exe, f"--screenshot={target}", str((books / f"{name}.epub").resolve())]
            run = subprocess.run(command, env=env, capture_output=True, timeout=120)
            saved = run.returncode == 0 and target.is_file() and target.stat().st_size > 0
            print(f"{'saved' if saved else 'FAILED'} {target.name}")
            if not saved:
                failures += 1
                print((run.stdout + run.stderr).decode("utf-8", "replace")[-2000:], file=sys.stderr)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
