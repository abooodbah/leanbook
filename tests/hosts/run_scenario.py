#!/usr/bin/env python3
"""Runs one reader scenario in the real LeanBook window (step 4 features).

    run_scenario.py --exe PATH --scenario NAME [--wrapper CMD ...]

A scenario is a list of launches that share one new profile, so a place
saved in one launch is there in the next. Each launch opens books from
tests/fixtures/make_books.py with --smoke-test, can pass steps for the
reader to take (LEANBOOK_TEST_ACTIONS) and a file to drop on the window
(LEANBOOK_TEST_DROP), and then checks fields of the smoke probe
(src/core/SmokeProbe.h) and the exact LEANBOOK_CHAPTER lines.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_book import MAKE_BOOKS, SMOKE_LINE, read_probe  # noqa: E402


def launch(books, actions="", drop="", require=None, lines=None, checks=None, env=None, write=None, files=None):
    """write holds files of the profile to write before the launch, and files
    what each must be after it: its exact text, or None for no such file."""
    return {"books": books, "actions": actions, "drop": drop, "require": require or {},
            "lines": lines, "checks": checks or [], "env": env or {}, "write": write or {}, "files": files or {}}


def same_place_as(index):
    """The place must be the one launch `index` ended at."""
    def check(probe, results):
        wanted = results[index].get("place")
        return None if probe.get("place") == wanted and wanted else f"place is {probe.get('place')!r}, expected {wanted!r}"
    return check


def place_kept(probe, results):
    """The place after the steps is the one marked before them."""
    marked, place = probe.get("markedPlace"), probe.get("place")
    return None if marked and place == marked and not place.endswith(";;0") else f"place is {place!r}, marked {marked!r}"


def split_place(place):
    parts = str(place).split(";")
    return (parts[1], parts[2], int(parts[3])) if len(parts) == 4 else ("", "", -1)


def mark_shown(characters):
    """The marked character is in view, and the first one in view, read from
    the page itself, is at most this many characters before it: another text
    size breaks the lines elsewhere. None leaves the distance out, for a
    page that starts in an earlier paragraph."""
    def check(probe, results):
        spine, path, offset = split_place(probe.get("place"))
        wanted_spine, wanted_path, wanted = split_place(probe.get("markedPlace"))
        if not wanted_path or probe.get("hold"):
            return f"nothing to compare: marked {probe.get('markedPlace')!r}, hold {probe.get('hold')!r}"
        near = spine == wanted_spine and (characters is None or (path == wanted_path and 0 <= wanted - offset <= characters))
        return None if near and probe.get("markInView") == 1 else \
            f"place is {probe.get('place')!r}, marked {probe.get('markedPlace')!r}, in view {probe.get('markInView')}"
    return check


def one_height(probe, results):
    """The page of a vertical chapter was given one height all the time."""
    heights = set(re.findall(r"x(\d+px)@", probe.get("sizeLog", "")))
    return None if len(heights) == 1 else f"the page had the heights {sorted(heights)}: {probe.get('sizeLog')!r}"


def bookmark_names(*names):
    def check(probe, results):
        shown = probe.get("bookmarkNames")
        return None if shown == list(names) else f"bookmarks are named {shown!r}, expected {list(names)!r}"
    return check


def text_scaled(factor):
    def check(probe, results):
        before, after = probe.get("markedParagraphPx", 0), probe.get("paragraphPx", 0)
        if before and abs(after - before * factor) <= 0.6:
            return None
        return f"paragraph is {after}px, expected {factor} x {before}px"
    return check


def line_height(ratio):
    def check(probe, results):
        size, height = probe.get("paragraphPx", 0), str(probe.get("paragraphLine", ""))
        try:
            value = float(height.rstrip("px"))
        except ValueError:
            return f"line height is {height!r}"
        return None if size and abs(value - size * ratio) <= 1 else f"line height is {height}, expected {ratio} x {size}px"
    return check


def page_shown(probe, results):
    """The chapter's own view has moved exactly to the page the reader names."""
    page, step, moved = probe.get("page", -1), probe.get("pageStep", 0), probe.get("frameScroll", -1)
    if page < 0 or not step:
        return f"no page shown: page {page}, step {step}"
    return None if abs(moved - page * step) <= 1 else f"view moved {moved}px, expected page {page} x {step}px"


def last_page(probe, results):
    pages, page = probe.get("pages", 0), probe.get("page", -1)
    return None if pages > 1 and page == pages - 1 else f"page {page} of {pages}, expected the last"


def pages_at_least(count):
    def check(probe, results):
        return None if probe.get("pages", 0) >= count else f"{probe.get('pages')} pages, expected at least {count}"
    return check


def two_columns(probe, results):
    """Two columns of text side by side on the page, so the chapter takes
    fewer pages than in one column."""
    one, two, shown = probe.get("markedPages", 0), probe.get("pages", 0), probe.get("pageColumns", 0)
    if shown != 2:
        return f"{shown} columns of text on the page"
    return None if 0 < two < one else f"{two} pages in two columns, {one} in one"


def found_in_view(word):
    def check(probe, results):
        problems = []
        if probe.get("findSelection", "").lower() != word:
            problems.append(f"selection is {probe.get('findSelection')!r}")
        if probe.get("findInView") != 1:
            problems.append("the match is not in view")
        if probe.get("chapter") != probe.get("findSpine"):
            problems.append(f"chapter {probe.get('chapter')}, result in {probe.get('findSpine')}")
        return "; ".join(problems) or None
    return check


def says(field, *parts):
    """A text field of the probe contains every part."""
    def check(probe, results):
        text = str(probe.get(field, ""))
        missing = [part for part in parts if part not in text]
        return None if not missing else f"{field} is {text!r}, without {missing!r}"
    return check


def well_named(probe, results):
    """Every control has a name, and no string is in another language."""
    problems = []
    if probe.get("controls", 0) < 10:
        problems.append(f"only {probe.get('controls')} controls found")
    if probe.get("unnamed") != 0:
        problems.append(f"unnamed controls: {probe.get('unnamedList')}")
    if probe.get("untranslated") != 0:
        problems.append(f"strings in another language: {probe.get('untranslatedList')}")
    return "; ".join(problems) or None


SCENARIOS = {
    # Several books as tabs; each tab keeps its place; closing the shown tab
    # shows its neighbour.
    "tabs": [launch(
        ["small", "epub2-ncx"], actions="tab:0;chapter:2;tab:1;tab:0;closeTab",
        require={"tabs": 1, "activeTab": 0, "chapter": 0, "frameTitle": "Letter 1"},
        # The first book was never shown before the second opened, so going
        # back to it opens it at its start.
        lines=["0 open", "0 open", "0 open", "2 contents", "0 tab", "2 tab", "0 tab"])],
    # The same book from another file is not opened twice.
    "same-book": [launch(
        ["small", "small@copy"], require={"tabs": 1, "activeTab": 0, "chapter": 0},
        lines=["0 open"])],
    # A place is remembered and found again, even from a renamed copy of the
    # file, and in the same spot of its chapter.
    "place": [
        launch(["small"], actions="chapter:2;scroll:0.5;mark", require={"chapter": 2},
               lines=["0 open", "2 contents"], checks=[place_kept]),
        launch(["small@moved"], require={"chapter": 2}, lines=["2 place"], checks=[same_place_as(0)]),
    ],
    # Forgetting all places: the next launch starts at the beginning.
    "clear-places": [
        launch(["small"], actions="chapter:2;scroll:0.5;clearPlaces", require={"chapter": 2},
               lines=["0 open", "2 contents"]),
        launch(["small"], require={"chapter": 0, "atStart": 1}, lines=["0 open"]),
    ],
    # Bookmarks: one is added, named by its chapter and how far into it, and
    # gone to from another chapter; "release" ends the hold, so the place is
    # read from the page. Back returns to where the reader was. The next
    # launch, even from a renamed copy of the file, still has it.
    "bookmarks": [
        launch(["small"], actions="chapter:2;scroll:0.5;mark;bookmark;chapter:1;goBookmark:0;release",
               require={"chapter": 2, "bookmarks": 1, "bookmarksShown": 1, "status": "Bookmark added."},
               lines=["0 open", "2 contents", "1 contents", "2 bookmark"], checks=[mark_shown(0)]),
        launch(["small@moved"], actions="chapter:0;goBookmark:0;back",
               require={"chapter": 0, "bookmarks": 1},
               lines=["2 place", "0 contents", "2 bookmark", "0 back"]),
        # The same place is not added twice, and going to one in the chapter
        # already shown moves within it.
        launch(["small"], actions="goBookmark:0;bookmark;scroll:0;goBookmark:0",
               require={"bookmarks": 1, "status": "This place already has a bookmark."},
               lines=["0 place", "2 bookmark", "2 bookmark"], checks=[same_place_as(0)]),
    ],
    # Within one chapter: Back after going to a bookmark, and the chapter's
    # own entry in the contents, both leave the bookmark's place.
    "bookmarks-back": [
        launch(["small"], actions="chapter:1;scroll:0.3;bookmark;scroll:0.7;mark;goBookmark:0;back",
               require={"chapter": 1, "hold": ""}, checks=[place_kept]),
        launch(["small"], actions="goBookmark:0;chapter:1", require={"chapter": 1, "atStart": 1, "place": "v1;1;;0"}),
    ],
    "bookmarks-text-size": [launch(
        ["small"], actions="chapter:1;scroll:0.4;mark;bookmark;textSize:150;pageWidth:narrow;scroll:0;goBookmark:0;release",
        require={"chapter": 1, "bookmarks": 1}, checks=[mark_shown(200)])],
    "bookmarks-paged": [launch(
        ["thousand-pages"],
        actions="view:paged;chapter:1;page:3;mark;bookmark;page:0;textSize:135;goBookmark:0;release",
        require={"chapter": 1, "bookmarks": 1, "view": "paged"}, checks=[mark_shown(None), page_shown])],
    "bookmarks-vertical": [launch(
        ["japanese-vertical"], actions="textSize:150;chapter:1;scroll:0.4;mark;bookmark;chapter:0;goBookmark:0;release",
        require={"chapter": 1, "bookmarks": 1}, checks=[mark_shown(0)])],
    # Going there again and again, with time for the page to settle after the
    # reader's first touch, does not move the place.
    "bookmarks-vertical-again": [launch(
        ["japanese-vertical"], actions="textSize:150;chapter:1;scroll:0.4;wait:1200;mark;bookmark;" +
        "chapter:0;goBookmark:0;release;wait:1500;" * 4 + "release",
        require={"chapter": 1, "bookmarks": 1}, checks=[mark_shown(0), one_height])],
    # The page of a vertical chapter gets narrower again with its text.
    "vertical-width": [
        launch(["japanese-vertical"], actions="wait:1200"),
        launch(["japanese-vertical"], actions="textSize:200;textSize:100;wait:1200",
               checks=[lambda probe, results: None if abs(probe["frameWidth"] - results[0]["frameWidth"]) <= 60
                       else f"the page is {probe['frameWidth']} px wide, and was {results[0]['frameWidth']} px"])],
    "bookmarks-vertical-paged": [launch(
        ["japanese-vertical"], actions="view:paged;page:1;mark;bookmark;page:0;goBookmark:0;release",
        require={"page": 1, "bookmarks": 1}, checks=[mark_shown(0), page_shown])],
    "bookmarks-rtl": [
        launch(["arabic-rtl"], actions="view:paged;page:1;mark;bookmark;page:0;goBookmark:0;release",
               require={"page": 1, "bookmarks": 1}, checks=[mark_shown(0), page_shown]),
        launch(["arabic-rtl"], actions="chapter:1;goBookmark:0", require={"chapter": 0, "bookmarks": 1},
               checks=[same_place_as(0)]),
    ],
    # Two are listed in the order of the book, not the order they were added;
    # one is removed, and stays removed.
    "bookmarks-remove": [
        launch(["small"], actions="chapter:3;bookmark;chapter:1;bookmark;removeBookmark:0",
               require={"bookmarks": 1, "status": "Bookmark removed."}),
        launch(["small"], actions="showBookmarks", require={"bookmarks": 1},
               checks=[lambda probe, results: None if probe.get("bookmarkNames") == results[0].get("bookmarkNames")
                       else "another bookmark was removed"]),
        launch(["small"], actions="goBookmark:0", require={"chapter": 3}),
    ],
    # Forgetting all reading positions keeps bookmarks. Removing every
    # bookmark takes a second press.
    "bookmarks-clear": [
        launch(["small"], actions="chapter:2;bookmark;clearPlaces;clickClearBookmarks", require={"bookmarks": 1}),
        launch(["small"], actions="openSettings;clickClearBookmarks;clickClearBookmarks",
               require={"bookmarks": 0, "status": "LeanBook removed all bookmarks."}, files={"bookmarks.txt": ""}),
        launch(["small"], require={"bookmarks": 0}),
    ],
    # A damaged file: what can be read is used, and before LeanBook writes
    # the file again it keeps the old one beside it.
    "bookmarks-damaged": [
        launch(["small"], write={"bookmarks.txt": "0123456789abcdef\tv1;1;;0\t0\t5\nnot a bookmark\n"},
               files={"bookmarks.txt": "0123456789abcdef\tv1;1;;0\t0\t5\nnot a bookmark\n", "bookmarks-damaged.txt": None}),
        launch(["small"], actions="bookmark", require={"bookmarks": 1},
               files={"bookmarks-damaged.txt": "0123456789abcdef\tv1;1;;0\t0\t5\nnot a bookmark\n"}),
        launch(["small"], actions="clickClearBookmarks;clickClearBookmarks", require={"bookmarks": 0},
               files={"bookmarks.txt": "", "bookmarks-damaged.txt": None}),
    ],
    # Text options change the chapter and keep the place.
    "text-options": [launch(
        ["small"], actions="chapter:1;scroll:0.4;mark;textSize:150;lineSpacing:1.8;font:sans;pageWidth:narrow",
        require={"chapter": 1, "textSize": "150", "lineSpacing": "1.8", "font": "sans", "widthChoice": "narrow",
                 "paragraphFont": "IBM Plex Sans"},
        lines=["0 open", "1 contents"], checks=[place_kept, text_scaled(1.5), line_height(1.8)])],
    # A dropped book opens as a tab; a dropped file that is not a book does
    # not, and the reader says why.
    "drop": [launch(
        ["small"], actions="wait:1500", drop="epub2-ncx",
        require={"tabs": 2, "activeTab": 1, "chapter": 0, "frameTitle": "Letter 1"},
        lines=["0 open", "0 open"])],
    # The paged view: keys, the wheel, buttons and the margins turn pages;
    # the place is kept through a text size change and the next launch.
    "paged": [
        launch(["thousand-pages"], actions="view:paged;chapter:1;nextPage;nextPage;mark;textSize:150",
               require={"view": "paged", "chapter": 1, "columnsShown": 1}, lines=["0 open", "1 contents"],
               checks=[place_kept, page_shown, pages_at_least(8)]),
        # A test run reads no saved settings, so the view and size are set
        # again; the place comes back from the places file.
        launch(["thousand-pages"], actions="view:paged;textSize:150",
               require={"view": "paged", "chapter": 1, "textSize": "150"}, lines=["1 place"],
               checks=[same_place_as(0), page_shown]),
    ],
    "paged-keys": [launch(
        ["thousand-pages"],
        actions="view:paged;key:PageDown;key:Space;key:ArrowRight;key:PageUp;wheel:1;click:nextPage;"
                "click:left;key:ArrowDown;key:Shift+Space;key:End;key:Home;key:ArrowLeft;wheel:-3;"
                "key:PageDown;key:PageDown;wheel:3",
        # 1, 2, 3, 2, 3, 4, 3, 4, 3, last, 0, still 0 (Left and the wheel on
        # the first page of the first chapter), 1, 2, and 3: one movement of
        # three notches turns one page.
        require={"view": "paged", "chapter": 0, "page": 3}, lines=["0 open"], checks=[page_shown])],
    # A view moved by something other than a page turn settles on a page.
    "paged-snap": [launch(
        ["thousand-pages"], actions="view:paged;nudge:2.4",
        require={"page": 2}, lines=["0 open"], checks=[page_shown])],
    # Past either end of a chapter: the next chapter's first page, and back
    # to the last page of the one before.
    "paged-chapters": [launch(
        ["thousand-pages"], actions="view:paged;page:end;nextPage;key:PageUp",
        require={"chapter": 0}, lines=["0 open", "1 next", "0 previous"], checks=[last_page, page_shown])],
    "paged-columns": [launch(
        ["thousand-pages"], actions="view:paged;mark;columns:2",
        require={"columns": "2", "columnsShown": 2}, lines=["0 open"], checks=[two_columns, page_shown])],
    # Vertical text pages from right to left, one column.
    "paged-vertical": [launch(
        ["japanese-vertical"], actions="view:paged;columns:2;key:ArrowLeft",
        require={"columnsShown": 1, "page": 1}, lines=["0 open"], checks=[page_shown])],
    "paged-rtl": [launch(
        ["arabic-rtl"], actions="view:paged;key:ArrowLeft",
        require={"page": 1}, lines=["0 open"], checks=[page_shown])],
    # Find: every chapter is searched, the results are named by chapter, and
    # the chosen one is selected and shown, in both views.
    "find": [
        # From the cover, which once left the next chapter's frame at the
        # cover's height on the Windows runner; checked once the view has
        # settled, as a reader sees it.
        launch(["small"], actions="find:LANTERN;findResult:3;wait:1500",
               require={"findShown": 1, "status": ""}, checks=[found_in_view("lantern")]),
        launch(["small"], actions="find:LANTERN;findResult:5;wait:1500",
               require={"findShown": 1, "status": ""}, checks=[found_in_view("lantern")]),
        # A result far down a long chapter is brought into view.
        launch(["thousand-pages"], actions="find:harbour;findResult:30",
               require={"findShown": 1, "view": "scroll"}, checks=[found_in_view("harbour")]),
    ],
    "find-paged": [launch(
        ["thousand-pages"], actions="view:paged;find:harbour;findResult:40;findNext",
        require={"findShown": 1, "findResults": 500}, checks=[found_in_view("harbour"), page_shown])],
    # A query with no match reads every chapter of the 1,000-page book; the
    # probe's findMs is how long that took, from the reader's request.
    "find-none": [launch(
        ["thousand-pages"], actions="find:no such words here", require={"findResults": 0, "findChapters": 0},
        lines=["0 open"])],
    # Languages: the whole interface in Simplified Chinese, Japanese and Russian,
    # and a change of language in Settings with a book open, which stays
    # open at its chapter.
    "language-zh": [launch(
        ["small"], env={"LEANBOOK_TEST_LANGUAGE": "zh-CN"}, actions="find:lantern;openSettings",
        # The cover has no title in the contents, so the frame is named by
        # its number, in Chinese; the contents keep the book's language.
        require={"lang": "zh-CN", "tabs": 1, "frameName": "第 1 节", "contentsLang": "en"},
        checks=[well_named, says("findSummary", "个结果", "个章节"), says("position", "第 1 节")])],
    "language-ja": [launch(
        ["small"], env={"LEANBOOK_TEST_LANGUAGE": "ja"}, actions="view:paged;find:lantern;openSettings",
        require={"lang": "ja", "tabs": 1},
        checks=[well_named, says("findSummary", "件", "章で"), says("position", "ページ")])],
    "language-ru": [launch(
        ["small"], env={"LEANBOOK_TEST_LANGUAGE": "ru"}, actions="find:lantern;openSettings",
        require={"lang": "ru", "tabs": 1, "frameName": "Раздел 1", "contentsLang": "en"},
        checks=[well_named, says("findSummary", "Результатов", "глав"), says("position", "Раздел 1")])],
    "language-switch": [launch(
        ["small"], actions="chapter:1;find:lantern;openSettings;language:ja",
        require={"lang": "ja", "tabs": 1, "chapter": 1},
        lines=["0 open", "1 contents"], checks=[well_named, says("findSummary", "件"), says("position", "セクション 2")])],
    # Keyboard only: F6 and Shift+F6 move between the toolbar, the tabs, the
    # contents and the book; the arrows move through the contents.
    "keyboard": [launch(
        ["small", "epub2-ncx"],
        actions="press:F6;noteFocus;press:F6;noteFocus;press:F6;noteFocus;press:ArrowDown;noteFocus;"
                "press:F6;noteFocus;press:Shift+F6;noteFocus;press:Shift+F6;press:Shift+F6;press:Shift+F6;noteFocus",
        require={"tabs": 2, "focusPath": "themeButton>div:Letters from the Orchard>a:Letter 1>a:Letter 2>"
                                         "docScroller>a:Letter 2>docScroller"},
        lines=["0 open", "0 open"])],
    # A page turn is announced to screen readers.
    "announce": [launch(
        ["thousand-pages"], actions="view:paged;key:PageDown",
        require={"page": 1, "frameName": "Chapter 1"}, checks=[says("announced", "Page 2 of ")])],
    # Every control has a name, with two tabs, the paged view, results of
    # Find and the settings open.
    "names": [launch(
        ["small", "epub2-ncx"], actions="view:paged;find:letter;openSettings",
        require={"tabs": 2}, checks=[well_named]),
        launch(["small"], actions="chapter:1;bookmark;openSettings",
               require={"bookmarks": 1, "bookmarksShown": 1}, checks=[well_named, bookmark_names("Chapter 1: 0% into the chapter")])],
    # Windows high contrast, emulated on the runner: the page sees forced
    # colours, and the current chapter is underlined. Windows only.
    "high-contrast": [launch(
        ["small"], env={"LEANBOOK_TEST_FORCED_COLORS": "1"}, actions="chapter:1",
        require={"forcedColors": 1, "contrastStyled": 1}, checks=[well_named])],
    "drop-not-book": [launch(
        ["small"], actions="wait:800", drop="notes.txt",
        require={"tabs": 1, "status": "LeanBook opens .epub files."}, lines=["0 open"])],
}


def book_path(work: Path, name: str) -> Path:
    """name is a generated book, name@alias a copy of it under another file
    name, or a plain file name for a file that is not a book."""
    base, _, alias = name.partition("@")
    if "." in base:
        path = work / base
        path.write_text("Not a book.\n", encoding="utf-8")
        return path
    source = work / "books" / f"{base}.epub"
    if not source.exists():
        subprocess.run([sys.executable, str(MAKE_BOOKS), str(work / "books"), "--only", base], check=True)
    if not alias:
        return source
    copy = work / alias / f"{alias}-{base}.epub"
    copy.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, copy)
    return copy


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--exe", required=True)
    parser.add_argument("--scenario", required=True, choices=sorted(SCENARIOS))
    parser.add_argument("--timeout", type=int, default=90)
    parser.add_argument("--wrapper", nargs=argparse.REMAINDER, default=[])
    args = parser.parse_args()

    work = Path(tempfile.mkdtemp(prefix="leanbook-scenario-", dir=os.environ.get("LEANBOOK_TEST_TMP")))
    profile = work / "profile"
    env = dict(os.environ)
    for name in ("XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "LEANBOOK_TEST_DATA_DIR"):
        (profile / name.lower()).mkdir(parents=True)
        env[name] = str(profile / name.lower())
    env["LEANBOOK_SMOKE_EXPECT"] = "book"

    results: list[dict] = []
    failed = False
    for number, step in enumerate(SCENARIOS[args.scenario], start=1):
        books = [str(book_path(work, name)) for name in step["books"]]
        env.pop("LEANBOOK_TEST_ACTIONS", None)
        env.pop("LEANBOOK_TEST_DROP", None)
        if step["actions"]:
            env["LEANBOOK_TEST_ACTIONS"] = step["actions"]
        if step["drop"]:
            env["LEANBOOK_TEST_DROP"] = str(book_path(work, step["drop"]))
        for name in ("LEANBOOK_TEST_LANGUAGE", "LEANBOOK_TEST_FORCED_COLORS"):
            env.pop(name, None)
        env.update(step["env"])
        data = Path(env["LEANBOOK_TEST_DATA_DIR"])
        for name, text in step["write"].items():
            (data / name).write_bytes(text.encode("utf-8"))
        run = subprocess.run(list(args.wrapper) + [args.exe, "--smoke-test", *books], env=env,
                             capture_output=True, timeout=args.timeout)
        stdout = run.stdout.decode("utf-8", "replace")
        stderr = run.stderr.decode("utf-8", "replace")
        failures: list[str] = []
        match = SMOKE_LINE.search(stderr + "\n" + stdout)
        probe = read_probe(match.group(2)) if match else {}
        if not match:
            failures.append("no smoke result line")
        elif match.group(1) != "PASS":
            failures.append("the smoke probe failed")
        if run.returncode != 0:
            failures.append(f"exit status {run.returncode}")
        for key, value in step["require"].items():
            if probe.get(key) != value:
                failures.append(f"{key} is {probe.get(key)!r}, expected {value!r}")
        chapters = [line.strip()[len("LEANBOOK_CHAPTER "):] for line in stdout.splitlines()
                    if line.startswith("LEANBOOK_CHAPTER")]
        if step["lines"] is not None and chapters != step["lines"]:
            failures.append(f"chapter lines were {chapters!r}, expected {step['lines']!r}")
        for check in step["checks"]:
            problem = check(probe, results)
            if problem:
                failures.append(problem)
        for name, wanted in step["files"].items():
            found = (data / name).read_bytes().decode("utf-8", "replace") if (data / name).exists() else None
            if found != wanted:
                failures.append(f"{name} holds {found!r}, expected {wanted!r}")
        blocked = [line for line in stdout.splitlines() if line.startswith("LEANBOOK_BLOCKED")]
        if blocked:
            failures.append("blocked requests: " + "; ".join(blocked[:5]))
        results.append(probe)
        print(f"launch {number}: probe: {json.dumps(probe, ensure_ascii=False)}")
        for failure in failures:
            print(f"FAIL launch {number}: {failure}")
        if failures:
            print(stderr[-4000:], file=sys.stderr)
            failed = True
    if failed:
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
