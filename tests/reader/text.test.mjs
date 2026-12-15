// The interface strings and the language rule in assets/text.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Text = require("../../assets/text.js");

test("the system language picks Japanese, Simplified Chinese or English", () => {
  for (const tag of ["ja", "ja-JP", "ja_JP.UTF-8", "JA-jp"]) {
    assert.equal(Text.systemLanguage(tag), "ja", tag);
  }
  for (const tag of ["zh", "zh-CN", "zh-SG", "zh-Hans", "zh-Hans-HK", "zh_CN.UTF-8"]) {
    assert.equal(Text.systemLanguage(tag), "zh-CN", tag);
  }
  for (const tag of ["zh-TW", "zh-HK", "zh-MO", "zh-Hant", "zh-Hant-CN", "zh_TW", "", "en-US", "fr", "jpn", "zhx"]) {
    assert.equal(Text.systemLanguage(tag), "en", tag);
  }
});

test("a chosen language wins over the system language", () => {
  assert.equal(Text.resolveLanguage("ja", "en-US"), "ja");
  assert.equal(Text.resolveLanguage("system", "zh-CN"), "zh-CN");
  assert.equal(Text.resolveLanguage("fr", "ja-JP"), "ja");
});

test("placeholders are filled and English is the fallback", () => {
  assert.equal(Text.text("en", "settings.version", { version: "0.1.0" }), "LeanBook 0.1.0");
  assert.equal(Text.text("xx", "theme.dark"), "Dark");
  assert.equal(Text.text("en", "no.such.key"), "no.such.key");
  assert.equal(Text.text("en", "theme.systemShown", {}), "System ({theme})");
});

test("every English string is a non-empty sentence fragment without stray spaces", () => {
  for (const [key, value] of Object.entries(Text.tables.en)) {
    assert.equal(typeof value, "string", key);
    assert.ok(value.length > 0 && value === value.trim(), key);
  }
});

test("every language has every key, with the same placeholders", () => {
  const english = Text.tables.en;
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  assert.deepEqual(Text.languages, ["en", "zh-CN", "ja"]);
  for (const language of Text.languages) {
    const table = Text.tables[language];
    assert.deepEqual(Object.keys(table).sort(), Object.keys(english).sort(), `${language} has the English keys`);
    for (const [key, value] of Object.entries(table)) {
      assert.ok(typeof value === "string" && value.length > 0 && value === value.trim(), `${language} ${key}`);
      assert.deepEqual(holes(value), holes(english[key]), `${language} ${key} keeps its placeholders`);
    }
  }
});

test("Chinese and Japanese strings are translated, apart from names", () => {
  const names = new Set(["settings.version", "language.en", "language.zh-CN", "language.ja"]);
  const wide = /[　-ヿ㐀-鿿＀-￯]/;
  for (const language of ["zh-CN", "ja"]) {
    for (const [key, value] of Object.entries(Text.tables[language])) {
      if (names.has(key)) {
        assert.equal(value, Text.tables.en[key], `${language} ${key} is a name`);
      } else {
        assert.notEqual(value, Text.tables.en[key], `${language} ${key} is translated`);
        assert.ok(wide.test(value), `${language} ${key} is in Chinese or Japanese: ${value}`);
      }
    }
  }
});

test("every string the page marks is in the table", () => {
  const page = readFileSync(new URL("../../assets/reader.html", import.meta.url), "utf8");
  const keys = [...page.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(keys.length > 40);
  for (const key of keys) {
    assert.ok(Text.tables.en[key], `reader.html names ${key}`);
  }
  // Each language's own name is marked with its language.
  for (const language of Text.languages) {
    assert.match(page, new RegExp(`<span lang="${language}" data-i18n="language.${language}">`));
  }
});
