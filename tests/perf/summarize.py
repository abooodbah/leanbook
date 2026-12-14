#!/usr/bin/env python3
"""Prints the measurement JSON files of one system as a Markdown table.

Usage: python3 tests/perf/summarize.py FILE.json ...
"""

import json
import sys


def cell(summary, unit):
    if not summary:
        return "not measured"
    return f"{summary['median']} {unit} ({summary['min']} to {summary['max']})"


def main() -> int:
    rows = [json.load(open(path, encoding="utf-8-sig")) for path in sys.argv[1:]]
    print("| App | Opened | Runs | Window visible, median (range) | First page, median (range) | Peak private memory of the tree, median (range) |")
    print("| --- | --- | --- | --- | --- | --- |")
    for row in rows:
        opened = row.get("document") or "nothing (empty window)"
        print(f"| {row['label']} | {opened} | {row['runs']} | {cell(row.get('windowVisibleMs'), 'ms')} | "
              f"{cell(row.get('renderedMs'), 'ms')} | {cell(row.get('peakPrivateMiB'), 'MiB')} |")
    return 0


if __name__ == "__main__":
    sys.exit(main())
