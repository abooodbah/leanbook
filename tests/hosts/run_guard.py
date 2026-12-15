#!/usr/bin/env python3
"""Checks the Linux request guard (src/linux/RequestGuard.cpp, docs/SPEC.md
section 3).

    run_guard.py --exe PATH --module PATH --case CASE [--wrapper CMD ...]

present, missing and broken copy the program into a new folder laid out as
an install (bin/leanbook beside lib/leanbook/web-process-extension/), so the
guard the program loads is the one this test puts there and no other:

  present  the real guard: the smoke test passes.
  missing  no guard, although the build tree has one: the window refuses to
           start the reader, and says the guard is missing.
  broken   a file in the guard's place that is not a library: the window
           waits for the guard, then refuses, and says it did not start.

wiring runs the program as built with --guard-test=PORT: a page with no
policy asks for a style sheet, a picture, a script and a fetch on a local
port. The guard must stop each one and name it in a LEANBOOK_BLOCKED line,
and the local listener must receive no connection.
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_book import Listener  # noqa: E402

GUARD_FOLDER = Path("lib") / "leanbook" / "web-process-extension"
MODULE_NAME = "libleanbook-request-guard.so"


def install_copy(exe: Path, module: Path, case: str) -> Path:
    root = Path(tempfile.mkdtemp(prefix="leanbook-guard-", dir=os.environ.get("LEANBOOK_TEST_TMP")))
    (root / "bin").mkdir()
    program = root / "bin" / "leanbook"
    shutil.copy2(exe, program)
    folder = root / GUARD_FOLDER
    folder.mkdir(parents=True)
    if case == "present":
        shutil.copy2(module, folder / MODULE_NAME)
    elif case == "broken":
        (folder / MODULE_NAME).write_bytes(b"this is not a shared library\n")
    return program


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--exe", required=True)
    parser.add_argument("--module", required=True)
    parser.add_argument("--case", required=True, choices=["present", "missing", "broken", "wiring"])
    parser.add_argument("--timeout", type=int, default=90)
    parser.add_argument("--wrapper", nargs=argparse.REMAINDER, default=[])
    args = parser.parse_args()

    failures: list[str] = []
    listener = None
    if args.case == "wiring":
        listener = Listener()
        command = list(args.wrapper) + [args.exe, f"--guard-test={listener.port}"]
    else:
        program = install_copy(Path(args.exe), Path(args.module), args.case)
        command = list(args.wrapper) + [str(program), "--smoke-test"]
    try:
        run = subprocess.run(command, capture_output=True, timeout=args.timeout)
    finally:
        if listener:
            listener.stop()
    output = run.stdout.decode("utf-8", "replace") + "\n" + run.stderr.decode("utf-8", "replace")

    if args.case == "present":
        if run.returncode != 0 or "LeanBook Linux smoke: PASS" not in output:
            failures.append(f"the smoke test did not pass with the guard in place (exit {run.returncode})")
    elif args.case in ("missing", "broken"):
        reason = "the request guard is missing" if args.case == "missing" else "the request guard did not start"
        if run.returncode == 0:
            failures.append("the program exited 0 without its guard")
        if f"LeanBook could not start its request guard: {reason}" not in output:
            failures.append(f"no line saying {reason!r}")
        if "LeanBook Linux smoke: PASS" in output:
            failures.append("the smoke test passed without the guard")
    else:
        blocked = [line.strip() for line in output.splitlines() if line.startswith("LEANBOOK_BLOCKED")]
        base = f"http://127.0.0.1:{listener.port}/"
        for name in ("guard.css", "guard.png", "guard.js", "guard-fetch"):
            if f"LEANBOOK_BLOCKED {base}{name}" not in blocked:
                failures.append(f"the guard did not stop {base}{name}; blocked lines were {blocked!r}")
        if "LEANBOOK_GUARD_TEST done ready=1" not in output:
            failures.append("the guard test did not finish with the guard running")
        if listener.connections:
            failures.append(f"the local listener received {listener.connections} connection(s)")

    print(f"case: {args.case}; exit {run.returncode}")
    for failure in failures:
        print("FAIL " + failure)
    if failures:
        print(output[-4000:], file=sys.stderr)
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
