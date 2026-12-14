// The interface strings and the language rule in assets/text.js.
import { test } from "node:test";
import assert from "node:assert/strict";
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
