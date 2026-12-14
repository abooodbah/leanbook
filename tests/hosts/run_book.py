#!/usr/bin/env python3
"""Opens one book from tests/fixtures/make_books.py in the real LeanBook
window with --smoke-test and checks what the reader page reports.

    run_book.py --exe PATH --book NAME [--expect STATE] [--require KEY=VALUE ...]
                [--hostile] [--wrapper CMD ...]

--expect is the reader's state: book, error or empty. Each --require names a
field of the smoke probe (src/core/SmokeProbe.h) and its value.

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


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--exe", required=True)
    parser.add_argument("--book", required=True)
    parser.add_argument("--expect", default="book")
    parser.add_argument("--require", action="append", default=[])
    parser.add_argument("--hostile", action="store_true")
    parser.add_argument("--timeout", type=int, default=90)
    parser.add_argument("--wrapper", nargs=argparse.REMAINDER, default=[],
                        help="a command to run the app under, such as xvfb-run -a")
    args = parser.parse_args()

    listener = Listener() if args.hostile else None
    work = Path(tempfile.mkdtemp(prefix="leanbook-book-", dir=os.environ.get("LEANBOOK_TEST_TMP")))
    make = [sys.executable, str(MAKE_BOOKS), str(work), "--only", args.book]
    if listener:
        make += ["--hostile-port", str(listener.port)]
    subprocess.run(make, check=True)
    book = work / f"{args.book}.epub"

    env = dict(os.environ)
    env["LEANBOOK_SMOKE_EXPECT"] = args.expect
    command = list(args.wrapper) + [args.exe, "--smoke-test", str(book)]
    try:
        run = subprocess.run(command, env=env, capture_output=True, timeout=args.timeout)
    finally:
        if listener:
            listener.stop()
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

    print(f"book: {args.book}; probe: {json.dumps(probe, ensure_ascii=False)}")
    if listener:
        print(f"listener connections: {listener.connections}")
    for failure in failures:
        print("FAIL " + failure)
    if failures:
        print(stderr[-4000:], file=sys.stderr)
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
