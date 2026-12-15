// The settings panel lists exactly the reader's shortcut table, and the key
// handler runs exactly that table. These checks keep the table whole and keep
// every key a string names in it, so no list or tooltip names a key that
// does nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Text = require("../../assets/text.js");
const reader = readFileSync(new URL("../../assets/reader.js", import.meta.url), "utf8");

function shortcutTable() {
  const start = reader.indexOf("var SHORTCUTS = [");
  assert.ok(start >= 0, "reader.js has a shortcut table");
  const end = reader.indexOf("];", start);
  const block = reader.slice(start, end);
  const entries = block.split(/\n\s{4}\{ keys: /).slice(1);
  return entries.map((entry) => ({
    keys: /^"([^"]+)"/.exec(entry)[1],
    label: /label: "([^"]+)"/.exec(entry)?.[1],
    group: /group: "([^"]+)"/.exec(entry)?.[1],
    matches: /matches: (function|bookKey\()/.test(entry),
    run: /run: /.test(entry)
  }));
}

test("every listed shortcut has words, a group, a key test and an action", () => {
  const table = shortcutTable();
  assert.ok(table.length >= 3);
  for (const entry of table) {
    assert.ok(entry.label && Text.tables.en[entry.label], `${entry.keys} has words`);
    assert.ok(entry.group && Text.tables.en[entry.group], `${entry.keys} has a group`);
    assert.ok(entry.matches && entry.run, `${entry.keys} is handled`);
  }
  const keys = table.map((entry) => entry.keys);
  assert.equal(new Set(keys).size, keys.length, "no key is listed twice");
});

test("every key a string names is a listed shortcut, in every language", () => {
  const listed = new Set(shortcutTable().map((entry) => entry.keys));
  const named = [];
  for (const language of Text.languages) {
    for (const [key, value] of Object.entries(Text.tables[language])) {
      // Chinese and Japanese strings put keys in full-width brackets.
      for (const match of value.matchAll(/[(\uff08]([^()\uff08\uff09]*(?:Ctrl|Shift|Alt|Esc|F\d)[^()\uff08\uff09]*)[)\uff09]/g)) {
        for (const part of match[1].split(/,\s*/)) {
          named.push([`${language} ${key}`, part]);
        }
      }
    }
  }
  for (const [key, part] of named) {
    assert.ok(listed.has(part), `${key} names ${part}, which is not a listed shortcut`);
  }
});
