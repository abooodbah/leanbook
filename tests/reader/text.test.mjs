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

test("the system language picks Russian for ru tags and not for related languages", () => {
  for (const tag of ["ru", "ru-RU", "ru_RU.UTF-8", "RU-ru", "ru-UA", "ru_RU@euro"]) {
    assert.equal(Text.systemLanguage(tag), "ru", tag);
  }
  for (const tag of ["uk-UA", "uk", "be-BY", "be", "bg-BG", "rus", "run", "r"]) {
    assert.equal(Text.systemLanguage(tag), "en", tag);
  }
});

test("a chosen language wins over the system language", () => {
  assert.equal(Text.resolveLanguage("ja", "en-US"), "ja");
  assert.equal(Text.resolveLanguage("system", "zh-CN"), "zh-CN");
  assert.equal(Text.resolveLanguage("fr", "ja-JP"), "ja");
  assert.equal(Text.resolveLanguage("ru", "en-US"), "ru");
  assert.equal(Text.resolveLanguage("system", "ru-RU"), "ru");
  assert.equal(Text.resolveLanguage("en", "ru-RU"), "en");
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
  assert.deepEqual(Text.languages, ["en", "zh-CN", "ja", "ru"]);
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
  const names = new Set(["settings.version", "language.en", "language.zh-CN", "language.ja", "language.ru"]);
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

test("Russian strings are translated, apart from names, and written in Cyrillic", () => {
  const names = new Set(["settings.version", "language.en", "language.zh-CN", "language.ja", "language.ru"]);
  // find.summary only joins two filled strings, so it has no words of its own.
  const joiners = new Set(["find.summary"]);
  for (const [key, value] of Object.entries(Text.tables.ru)) {
    if (joiners.has(key)) {
      assert.equal(value, "{results}, {chapters}", `ru ${key} joins with a comma`);
    } else if (names.has(key)) {
      assert.equal(value, Text.tables.en[key], `ru ${key} is a name`);
    } else {
      assert.notEqual(value, Text.tables.en[key], `ru ${key} is translated`);
      assert.match(value, /[Ѐ-ӿ]/, `ru ${key} has Cyrillic: ${value}`);
    }
  }
});

test("Russian counts read right for 1, 2, 5, 11, 21 and 22", () => {
  // The counted strings carry the number after a noun in the genitive plural,
  // so one form is right for every number.
  const summary = (results, chapters) =>
    Text.text("ru", "find.summary", {
      results: results === 1 ? Text.text("ru", "find.oneResult") : Text.text("ru", "find.results", { count: results }),
      chapters: chapters === 1 ? Text.text("ru", "find.oneChapter") : Text.text("ru", "find.chapters", { count: chapters })
    });
  assert.equal(summary(1, 1), "Результатов: 1, глав: 1");
  for (const count of [2, 5, 11, 21, 22]) {
    assert.equal(summary(count, count), `Результатов: ${count}, глав: ${count}`);
  }
  assert.equal(Text.text("ru", "page.position", { page: 3, pages: 12 }), "Страница 3 из 12");
  assert.equal(Text.text("ru", "chapter.position", { current: 21, total: 21 }), "Раздел 21 из 21");
  // English, Chinese and Japanese output does not change.
  assert.equal(Text.text("en", "find.results", { count: 5 }), "5 results");
  assert.equal(Text.text("zh-CN", "find.results", { count: 5 }), "5 个结果");
  assert.equal(Text.text("ja", "find.results", { count: 5 }), "5 件");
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
