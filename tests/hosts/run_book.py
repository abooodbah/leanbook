#!/usr/bin/env python3
"""Opens one book from tests/fixtures/make_books.py in the real LeanBook
window with --smoke-test and checks what the reader page reports.

    run_book.py --exe PATH --book NAME [--expect STATE] [--require KEY=VALUE ...]
                [--first-chapter N] [--launches N] [--fresh-profile]
                [--hostile] [--wrapper CMD ...]

--expect is the reader's state: book, error or empty. Each --require names a
field of the smoke probe (src/core/SmokeProbe.h) and its value.

A newly opened book starts at its first linear chapter, --first-chapter
(0 unless given), and nothing else picks a chapter while it opens: the
host must print exactly one LEANBOOK_CHAPTER line, "<index> open", and the
probe must find that chapter shown. A book that does not open prints none.
--launches opens the book that many times; with --fresh-profile each launch
has new, empty settings, cache and WebView2 folders, as on a first launch.

--hostile opens hostile.epub, whose every remote reference points at a local
TCP listener this script runs. The test fails if the listener receives any
connection, if the host refused or blocked any request (no LEANBOOK_BLOCKED
line may appear), or if clicking the book's web link did not reach the host
as exactly one LEANBOOK_EXTERNAL line. That is the check that no request
leaves the app (docs/SPEC.md section 4).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAKE_BOOKS = HERE.parent / "fixtures" / "make_books.py"
# WebView2 returns a script's result as JSON, so the Windows host prints the
# probe as a quoted JSON string; the Linux host prints the object itself.
SMOKE_LINE = re.compile(r"LeanBook (?:Linux|Windows) smoke: (PASS|FAIL): (\{.*\}|\".*\") refused=(\d+)")


def read_probe(text: str) -> dict:
    value = json.loads(text)
    if isinstance(value, str):
        value = json.loads(value)
    return value if isinstance(value, dict) else {}


class Listener:
    """Counts every TCP connection to a local port."""

    def __init__(self) -> None:
        self.server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.server.bind(("127.0.0.1", 0))
        self.server.listen(16)
        self.server.settimeout(0.2)
        self.port = self.server.getsockname()[1]
        self.connections = 0
        self.stopping = False
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.thread.start()

    def run(self) -> None:
        while not self.stopping:
            try:
                connection, _ = self.server.accept()
            except OSError:
                continue
            self.connections += 1
            connection.close()

    def stop(self) -> None:
        self.stopping = True
        self.thread.join(timeout=2)
        self.server.close()


def launch(args: argparse.Namespace, book: Path, profile: Path | None, listener: Listener | None) -> tuple[list[str], dict, str]:
    env = dict(os.environ)
    env["LEANBOOK_SMOKE_EXPECT"] = args.expect
    if profile is not None:
        for name in ("XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "LEANBOOK_TEST_DATA_DIR"):
            folder = profile / name.lower()
            folder.mkdir(parents=True)
            env[name] = str(folder)
    command = list(args.wrapper) + [args.exe, "--smoke-test", str(book)]
    run = subprocess.run(command, env=env, capture_output=True, timeout=args.timeout)
    stdout = run.stdout.decode("utf-8", "replace")
    stderr = run.stderr.decode("utf-8", "replace")

    failures: list[str] = []
    # xvfb-run sends the program's standard error to standard output.
    match = SMOKE_LINE.search(stderr + "\n" + stdout)
    if not match:
        failures.append("no smoke result line")
        probe = {}
    else:
        probe = read_probe(match.group(2))
        if match.group(1) != "PASS":
            failures.append("the smoke probe failed")
        if match.group(3) != "0":
            failures.append(f"the host refused {match.group(3)} request(s)")
    if run.returncode != 0:
        failures.append(f"exit status {run.returncode}")
    for requirement in args.require:
        key, _, value = requirement.partition("=")
        actual = probe.get(key)
        if str(actual) != value:
            failures.append(f"{key} is {actual!r}, expected {value}")
    chapters = [line.strip() for line in stdout.splitlines() if line.startswith("LEANBOOK_CHAPTER")]
    wanted_chapters = [f"LEANBOOK_CHAPTER {args.first_chapter} open"] if args.expect == "book" else []
    if chapters != wanted_chapters:
        failures.append(f"chapter lines were {chapters!r}, expected {wanted_chapters!r}")
    if args.expect == "book" and probe.get("chapter") != args.first_chapter:
        failures.append(f"chapter is {probe.get('chapter')!r}, expected {args.first_chapter}")
    if profile is not None:
        # The launch must really have used the new profile: WebView2 keeps its
        # browser data in EBWebView, and the Linux host its compiled filter
        # in the cache folder.
        used = (profile / "leanbook_test_data_dir" / "WebView2" / "EBWebView" if sys.platform == "win32"
                else profile / "xdg_cache_home" / "leanbook" / "content-filters")
        if not used.is_dir():
            failures.append(f"the new profile was not used: {used} is missing")
    blocked = [line for line in stdout.splitlines() if line.startswith("LEANBOOK_BLOCKED")]
    if blocked:
        failures.append("blocked requests: " + "; ".join(blocked[:5]))
    if listener:
        if listener.connections:
            failures.append(f"the local listener received {listener.connections} connection(s)")
        external = [line for line in stdout.splitlines() if line.startswith("LEANBOOK_EXTERNAL")]
        wanted = f"LEANBOOK_EXTERNAL http://127.0.0.1:{listener.port}/page.html"
        if external != [wanted]:
            failures.append(f"web link lines were {external!r}, expected [{wanted!r}]")
    return failures, probe, stderr


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--exe", required=True)
    parser.add_argument("--book", required=True)
    parser.add_argument("--expect", default="book")
    parser.add_argument("--require", action="append", default=[])
    parser.add_argument("--first-chapter", type=int, default=0)
    parser.add_argument("--launches", type=int, default=1)
    parser.add_argument("--fresh-profile", action="store_true")
    parser.add_argument("--hostile", action="store_true")
    parser.add_argument("--timeout", type=int, default=90)
    parser.add_argument("--wrapper", nargs=argparse.REMAINDER, default=[],
                        help="a command to run the app under, such as xvfb-run -a")
    args = parser.parse_args()

    work = Path(tempfile.mkdtemp(prefix="leanbook-book-", dir=os.environ.get("LEANBOOK_TEST_TMP")))
    failed = False
    for number in range(1, args.launches + 1):
        listener = Listener() if args.hostile else None
        make = [sys.executable, str(MAKE_BOOKS), str(work / f"books-{number}"), "--only", args.book]
        if listener:
            make += ["--hostile-port", str(listener.port)]
        subprocess.run(make, check=True)
        book = work / f"books-{number}" / f"{args.book}.epub"
        profile = work / f"profile-{number}" if args.fresh_profile else None
        try:
            failures, probe, stderr = launch(args, book, profile, listener)
        finally:
            if listener:
                listener.stop()
        label = f"launch {number}: " if args.launches > 1 else ""
        print(f"{label}book: {args.book}; probe: {json.dumps(probe, ensure_ascii=False)}")
        if listener:
            print(f"{label}listener connections: {listener.connections}")
        for failure in failures:
            print(f"FAIL {label}{failure}")
        if failures:
            print(stderr[-4000:], file=sys.stderr)
            failed = True
    if failed:
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
