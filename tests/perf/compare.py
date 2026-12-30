#!/usr/bin/env python3
"""Compares builds of LeanBook on one machine, in turns.

    compare.py --build before=DIR --build again=DIR --build after=DIR \
        --books DIR --rounds 18 --out DIR

Each DIR holds a CMake build tree with its own reader assets. "before" and
"again" are two builds of the same code, so their difference is the noise.
Every round launches each build once for each book, in another order, so no
build always runs first or last. It measures, from the lines every build
prints:

- the time to the first page (the "rendered" line of --trace-timing);
- the time for Find to read the whole book with no match, from the reader's
  request to its answer (findMs of the smoke probe);
- the same search in the core alone (leanbook-inspect --find);
- on the way to the first page, when the window shows and the reader runs;
- the peak private memory of the app and the web processes it started, in
  launches of their own so that sampling does not slow the timed ones.

On Linux, --instructions adds counts from Valgrind, which do not vary with
the load of the machine. The figures are those of the machine it runs on.
"""

from __future__ import annotations

import argparse
import itertools
import json
import os
import random
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "hosts"))
from measure_linux import tree as linux_tree, private_bytes as linux_private  # noqa: E402
from run_book import SMOKE_LINE, read_probe  # noqa: E402

WINDOWS = os.name == "nt"
NO_MATCH = "no such words here"


# What a launch reports on the way to its first page. The time the window
# shows is a check that an earlier page does not come at its cost.
EVENTS = ("window-visible", "reader-ready")


class Build:
    def __init__(self, name: str, folder: Path) -> None:
        self.name = name
        self.events: dict[tuple[str, str], list[float]] = {}
        candidates = {
            "app": ["Release/LeanBook.exe", "bin/leanbook"],
            "inspect": ["src/core/Release/leanbook-inspect.exe", "Release/leanbook-inspect.exe",
                        "src/core/leanbook-inspect", "leanbook-inspect"],
            "assets": ["runtime/assets"],
        }
        for key, names in candidates.items():
            found = [folder / item for item in names if (folder / item).exists()]
            if not found:
                raise SystemExit(f"{name}: no {key} in {folder}")
            setattr(self, key, str(found[0].resolve()))

    def environment(self, **extra: str) -> dict[str, str]:
        return dict(os.environ, LEANBOOK_ASSETS_DIR=self.assets, **extra)


def windows_tree_private(root: int) -> int:
    import ctypes
    from ctypes import wintypes

    class Entry(ctypes.Structure):
        _fields_ = [("dwSize", wintypes.DWORD), ("cntUsage", wintypes.DWORD), ("pid", wintypes.DWORD),
                    ("heap", ctypes.c_size_t), ("module", wintypes.DWORD), ("threads", wintypes.DWORD),
                    ("parent", wintypes.DWORD), ("priority", wintypes.LONG), ("flags", wintypes.DWORD),
                    ("name", ctypes.c_wchar * 260)]

    class Counters(ctypes.Structure):
        _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + \
                   [(f"size{index}", ctypes.c_size_t) for index in range(8)] + [("private", ctypes.c_size_t)]

    kernel = ctypes.WinDLL("kernel32")
    kernel.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.Process32FirstW.argtypes = kernel.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.c_void_p]
    kernel.K32GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    snapshot = kernel.CreateToolhelp32Snapshot(2, 0)
    entry = Entry()
    entry.dwSize = ctypes.sizeof(Entry)
    children: dict[int, list[int]] = {}
    more = kernel.Process32FirstW(snapshot, ctypes.byref(entry))
    while more:
        children.setdefault(entry.parent, []).append(entry.pid)
        more = kernel.Process32NextW(snapshot, ctypes.byref(entry))
    kernel.CloseHandle(snapshot)
    total, stack, seen = 0, [root], set()
    while stack:
        pid = stack.pop()
        if pid in seen:
            continue
        seen.add(pid)
        stack.extend(children.get(pid, []))
        handle = kernel.OpenProcess(0x1000, False, pid)
        if handle:
            counters = Counters()
            counters.cb = ctypes.sizeof(Counters)
            if kernel.K32GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb):
                total += counters.private
            kernel.CloseHandle(handle)
    return total


def settle() -> None:
    """Waits until the web processes of the last launch have left."""
    deadline = time.monotonic() + 20
    while WINDOWS and time.monotonic() < deadline:
        listed = subprocess.run(["tasklist", "/FI", "IMAGENAME eq msedgewebview2.exe", "/NH"],
                                capture_output=True, text=True).stdout
        if "msedgewebview2" not in listed.lower():
            break
        time.sleep(0.2)
    time.sleep(0.6)


def first_page(build: Build, book: Path) -> float:
    run = subprocess.run([build.app, "--trace-timing", "--exit-after-render=400", str(book)],
                         env=build.environment(), capture_output=True, timeout=90)
    settle()
    for event in EVENTS:
        seen = re.search(rb"^LEANBOOK_TIMING " + event.encode() + rb" (\d+)", run.stdout, re.MULTILINE)
        if seen:
            build.events.setdefault((book.stem, event), []).append(float(seen.group(1)))
    match = re.search(rb"^LEANBOOK_TIMING rendered (\d+)(.*)$", run.stdout, re.MULTILINE)
    if not match or b"book" not in match.group(2):
        raise SystemExit(f"{build.name}: no first page of {book.name}: {run.stdout[-800:]!r} {run.stderr[-800:]!r}")
    return float(match.group(1))


def find_in_app(build: Build, book: Path) -> float:
    data = tempfile.mkdtemp(prefix="leanbook-find-")
    run = subprocess.run([build.app, "--smoke-test", str(book)], capture_output=True, timeout=120,
                         env=build.environment(LEANBOOK_TEST_ACTIONS=f"find:{NO_MATCH}", LEANBOOK_SMOKE_EXPECT="book",
                                               LEANBOOK_TEST_DATA_DIR=data))
    settle()
    # The browser may still hold files of its profile there.
    shutil.rmtree(data, ignore_errors=True)
    match = SMOKE_LINE.search((run.stderr + b"\n" + run.stdout).decode("utf-8", "replace"))
    probe = read_probe(match.group(2)) if match else {}
    if probe.get("findResults") != 0 or probe.get("findMs", -1) < 0:
        raise SystemExit(f"{build.name}: Find did not finish: {probe} {run.stderr[-800:]!r}")
    return float(probe["findMs"])


def find_in_core(build: Build, book: Path) -> float:
    run = subprocess.run([build.inspect, str(book), "--find", NO_MATCH], capture_output=True, timeout=120)
    match = re.search(rb"find took ([\d.]+) ms", run.stderr)
    if not match or b'"results":[]' not in run.stdout:
        raise SystemExit(f"{build.name}: the core search failed: {run.stderr[-800:]!r}")
    return float(match.group(1))


def peak_memory(build: Build, book: Path) -> float:
    process = subprocess.Popen([build.app, "--exit-after-render=2500", str(book)], env=build.environment(),
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    peak, deadline = 0, time.monotonic() + 90
    while process.poll() is None:
        if time.monotonic() > deadline:
            process.kill()
            raise SystemExit(f"{build.name}: {book.name} did not close")
        peak = max(peak, windows_tree_private(process.pid) if WINDOWS
                   else sum(linux_private(pid) for pid in linux_tree(process.pid)))
        time.sleep(0.1)
    settle()
    return peak / (1024 * 1024)


def instructions(command: list[str]) -> int:
    run = subprocess.run(["valgrind", "--tool=none", "--version"], capture_output=True)
    if run.returncode != 0:
        raise SystemExit("--instructions needs Valgrind")
    with tempfile.TemporaryDirectory() as folder:
        run = subprocess.run(["valgrind", "--tool=callgrind", f"--callgrind-out-file={folder}/out", *command],
                             capture_output=True, timeout=1200)
    match = re.search(rb"Collected : (\d+)", run.stderr)
    if not match:
        raise SystemExit(run.stderr.decode("utf-8", "replace")[-1500:])
    return int(match.group(1))


def compare(before: list[float], after: list[float]) -> dict:
    """The change of the median, and its 95% range over resampled rounds."""
    generator = random.Random(20261230)
    count = len(before)
    shifts = []
    for _ in range(4000):
        picked = [generator.randrange(count) for _ in range(count)]
        shifts.append(100 * (statistics.median(after[i] for i in picked) /
                             statistics.median(before[i] for i in picked) - 1))
    shifts.sort()
    return {"changePercent": round(100 * (statistics.median(after) / statistics.median(before) - 1), 1),
            "from": round(shifts[100], 1), "to": round(shifts[-101], 1)}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--build", action="append", required=True, help="NAME=FOLDER, the one to compare with first")
    parser.add_argument("--books", required=True, type=Path)
    parser.add_argument("--rounds", type=int, default=18)
    parser.add_argument("--memory-rounds", type=int, default=9)
    parser.add_argument("--instructions", action="store_true")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    builds = [Build(*item.split("=", 1)[:1], Path(item.split("=", 1)[1])) for item in args.build]
    small, large = args.books / "small.epub", args.books / "thousand-pages.epub"
    measures = [
        ("First page, small book", "ms", args.rounds, lambda build: first_page(build, small)),
        ("First page, 1,000-page book", "ms", args.rounds, lambda build: first_page(build, large)),
        ("Find with no match, 1,000-page book, in the app", "ms", args.rounds, lambda build: find_in_app(build, large)),
        ("Find with no match, 1,000-page book, core alone", "ms", args.rounds, lambda build: find_in_core(build, large)),
        ("Peak private memory, 1,000-page book", "MiB", args.memory_rounds, lambda build: peak_memory(build, large)),
    ]
    orders = list(itertools.permutations(builds))
    # One launch of each build that is not counted.
    for build in builds:
        first_page(build, small)
        build.events.clear()
    report = {"system": "windows" if WINDOWS else "linux", "measures": []}
    for title, unit, rounds, measure in measures:
        values: dict[str, list[float]] = {build.name: [] for build in builds}
        for number in range(rounds):
            for build in orders[number % len(orders)]:
                values[build.name].append(measure(build))
        first = builds[0].name
        report["measures"].append({
            "measure": title, "unit": unit, "rounds": rounds, "values": values,
            "changes": {build.name: compare(values[first], values[build.name]) for build in builds[1:]}})
        print(f"measured: {title}", flush=True)
    for book, event in builds[0].events:
        values = {build.name: build.events[(book, event)] for build in builds}
        report["measures"].append({
            "measure": f"On the way: {event}, {book}", "unit": "ms", "rounds": args.rounds, "values": values,
            "changes": {build.name: compare(values[builds[0].name], values[build.name]) for build in builds[1:]}})
    if args.instructions:
        for title, command in (
                ("Instructions: open the small book", lambda build: [build.inspect, str(small)]),
                ("Instructions: open the 1,000-page book", lambda build: [build.inspect, str(large)]),
                ("Instructions: open the 1,000-page book and search it",
                 lambda build: [build.inspect, str(large), "--find", NO_MATCH])):
            values = {build.name: [instructions(command(build)) / 1e6] for build in builds}
            first = values[builds[0].name][0]
            report["measures"].append({
                "measure": title, "unit": "million", "rounds": 1, "values": values,
                "changes": {build.name: {"changePercent": round(100 * (values[build.name][0] / first - 1), 1)}
                            for build in builds[1:]}})

    lines = [f"| Measure ({report['system']}) | Rounds | " + " | ".join(
        [f"{build.name}, median (range)" for build in builds] + [f"{build.name}, change (95% range)" for build in builds[1:]]) + " |",
        "| --- " * (2 + 2 * len(builds) - 1) + "|"]
    for row in report["measures"]:
        cells = [row["measure"], str(row["rounds"])]
        for build in builds:
            values = row["values"][build.name]
            cells.append(f"{statistics.median(values):.1f} {row['unit']} ({min(values):.1f} to {max(values):.1f})")
        for build in builds[1:]:
            change = row["changes"][build.name]
            spread = f" ({change['from']:+.1f} to {change['to']:+.1f})" if "from" in change else ""
            cells.append(f"{change['changePercent']:+.1f}%{spread}")
        lines.append("| " + " | ".join(cells) + " |")
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / f"compare-{report['system']}.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    (args.out / f"compare-{report['system']}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
