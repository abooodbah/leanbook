#!/usr/bin/env python3
"""Start-up time and peak memory on the Linux host, for LeanBook or LeanDoc.

Run it inside one X server, for example:

    xvfb-run -a dbus-run-session -- python3 tests/perf/measure_linux.py \
        --exe build/bin/leanbook --label leanbook --prefix LEANBOOK \
        --runs 5 --out artifacts/perf/leanbook-empty.json [BOOK]

After one warm-up launch, each run starts the app with --trace-timing and
--exit-after-render, reads its timing lines, and samples the private memory
(Private_Clean plus Private_Dirty from smaps_rollup) of the whole process
tree every 100 ms: the app and every WebKit process it started. The figures
are CI runner figures.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path


def children_map() -> dict[int, list[int]]:
    children: dict[int, list[int]] = {}
    for entry in os.listdir("/proc"):
        if not entry.isdigit():
            continue
        try:
            text = Path(f"/proc/{entry}/stat").read_text()
        except OSError:
            continue
        # The command name may hold spaces, so read after its closing parenthesis.
        fields = text[text.rfind(")") + 2:].split()
        if len(fields) > 1:
            children.setdefault(int(fields[1]), []).append(int(entry))
    return children


def tree(root: int) -> list[int]:
    children = children_map()
    found, stack = [], [root]
    while stack:
        pid = stack.pop()
        found.append(pid)
        stack.extend(children.get(pid, []))
    return found


def private_bytes(pid: int) -> int:
    try:
        text = Path(f"/proc/{pid}/smaps_rollup").read_text()
    except OSError:
        return 0
    total = 0
    for name in ("Private_Clean", "Private_Dirty"):
        match = re.search(rf"^{name}:\s+(\d+) kB", text, re.MULTILINE)
        if match:
            total += int(match.group(1)) * 1024
    return total


def one_run(args, index: int) -> dict:
    command = [args.exe, "--trace-timing", f"--exit-after-render={args.exit_after}"]
    if args.book:
        command.append(args.book)
    environment = dict(os.environ)
    environment.update(args.environment)
    process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                               env=environment, text=True)
    peak = 0
    deadline = time.monotonic() + 90
    while process.poll() is None and time.monotonic() < deadline:
        peak = max(peak, sum(private_bytes(pid) for pid in tree(process.pid)))
        time.sleep(0.1)
    if process.poll() is None:
        process.kill()
        raise SystemExit(f"{args.label} run {index} did not exit within 90 s")
    output = process.stdout.read() if process.stdout else ""
    events: dict[str, int] = {}
    for line in output.splitlines():
        match = re.match(rf"^{args.prefix}_TIMING (\S+) (\d+)", line)
        if match and match.group(1) not in events:
            events[match.group(1)] = int(match.group(2))
    # Let WebKit's processes of this run leave before the next one starts.
    time.sleep(1.0)
    return {
        "run": index,
        "windowVisibleMs": events.get("window-visible"),
        "renderedMs": events.get("rendered"),
        "peakPrivateMiB": round(peak / (1024 * 1024), 1),
        # Every timing line the app printed, so a slow run shows which
        # step took the time.
        "events": events,
    }


def summary(values):
    values = sorted(value for value in values if value is not None)
    if not values:
        return None
    return {"median": statistics.median(values), "min": values[0], "max": values[-1]}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--exe", required=True)
    parser.add_argument("--label", required=True)
    parser.add_argument("--prefix", required=True, choices=["LEANBOOK", "LEANDOC"])
    parser.add_argument("--runs", type=int, default=5)
    parser.add_argument("--exit-after", type=int, default=3000)
    parser.add_argument("--env", action="append", default=[], help="NAME=VALUE for the app")
    parser.add_argument("--out", required=True)
    parser.add_argument("book", nargs="?")
    args = parser.parse_args()
    args.environment = dict(item.split("=", 1) for item in args.env)

    warmup = one_run(args, 0)
    results = [one_run(args, index) for index in range(1, args.runs + 1)]
    report = {
        "label": args.label,
        "system": "linux",
        "document": Path(args.book).name if args.book else "",
        "runs": args.runs,
        "warmup": warmup,
        "results": results,
        "windowVisibleMs": summary(result["windowVisibleMs"] for result in results),
        "renderedMs": summary(result["renderedMs"] for result in results),
        "peakPrivateMiB": summary(result["peakPrivateMiB"] for result in results),
    }
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
