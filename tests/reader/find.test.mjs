// The reader's half of Find (assets/find.js): it must fold text exactly as
// the core does (tests/fixtures/find-cases.txt is shared with
// tests/core/FindTests.cpp), and find the chosen match again by its number.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Find = require("../../assets/find.js");

function unescape(text) {
  return text.replace(/\\(u[0-9A-Fa-f]{4}|t|\\)/g, (whole, code) =>
    code === "t" ? "\t" : code === "\\" ? "\\" : String.fromCharCode(parseInt(code.slice(1), 16)));
}

test("queries fold exactly as the core folds them", () => {
  const lines = readFileSync(new URL("../fixtures/find-cases.txt", import.meta.url), "utf8").split(/\r?\n/);
  let cases = 0;
  for (const line of lines) {
    if (!line || line.startsWith("#")) {
      continue;
    }
    const tab = line.indexOf("\t");
    assert.ok(tab >= 0, `a case has a tab: ${line}`);
    assert.equal(Find.foldQuery(unescape(line.slice(0, tab))), unescape(line.slice(tab + 1)), line);
    cases += 1;
  }
  assert.ok(cases >= 15);
  assert.equal(Find.fold(0x130), 0x130);
  assert.equal(Find.fold(0x3A2), 0x3A2);
  assert.equal(Find.fold(0xD7), 0xD7);
});

// Text nodes enough for locate(): data, and a document that makes ranges.
function nodes(...texts) {
  const doc = {
    createRange() {
      return {
        setStart(node, offset) { this.startNode = node; this.startOffset = offset; },
        setEnd(node, offset) { this.endNode = node; this.endOffset = offset; }
      };
    }
  };
  return texts.map((data, index) => ({ data, index, ownerDocument: doc }));
}

test("a match is found again by its number, across nodes and runs of spaces", () => {
  const list = nodes("The Lantern\n", "A lantern by the harbour. Lanterns!", "LANTERN", "s   again");
  assert.equal(Find.count(list, "lantern"), 4);
  const third = Find.locate(list, "LANTERN", 2);
  assert.equal(third.startNode.index, 1);
  assert.equal(list[1].data.slice(third.startOffset, third.endOffset), "Lantern");
  const across = Find.locate(list, "lanterns again", 0);
  assert.equal(across.startNode.index, 2);
  assert.equal(across.startOffset, 0);
  assert.equal(across.endNode.index, 3);
  assert.equal(across.endOffset, 9);
  assert.equal(Find.locate(list, "lantern", 4), null, "there is no fifth match");
  assert.equal(Find.locate(list, "  ", 0), null, "a query of spaces finds nothing");
});

test("left-out characters, quotes and characters outside the BMP keep their places", () => {
  const list = nodes("a lan­tern, a “lantern”", "\u{1F56F} lamp \u{1F56F}");
  const hyphen = Find.locate(list, "lantern", 0);
  assert.equal(hyphen.startOffset, 2);
  assert.equal(hyphen.endOffset, 10, "the soft hyphen is inside the match");
  const quoted = Find.locate(list, "\"lantern\"", 0);
  assert.equal(list[0].data.slice(quoted.startOffset, quoted.endOffset), "“lantern”");
  const candle = Find.locate(list, "lamp \u{1F56F}", 0);
  assert.equal(candle.startOffset, 3);
  assert.equal(candle.endOffset, 10, "the end takes both halves of the last character");
  assert.equal(Find.count(nodes("aaaa"), "aa"), 2, "matches do not overlap");
});
