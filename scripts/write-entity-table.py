#!/usr/bin/env python3
"""Prints the entity rows of src/core/Entities.cpp: HTML 4.01's named
character references, from Python's html.entities.name2codepoint, without the
five XML predefines, sorted by name.

Usage: python3 scripts/write-entity-table.py
"""

from html.entities import name2codepoint

for name, code_point in sorted(name2codepoint.items()):
    if name not in ("amp", "lt", "gt", "quot", "apos"):
        print(f'    {{"{name}", 0x{code_point:04X}}},')
