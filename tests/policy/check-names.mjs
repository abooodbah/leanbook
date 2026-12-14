// Two promises about the files in this repository:
//
// 1. Nothing LeanBook ships or builds still carries the name of the app its
//    code was copied from. Only the files that record that history or
//    measure against that app may name it.
// 2. No file carries attribution lines or links that the authorship rules
//    forbid.
//
// Usage: node tests/policy/check-names.mjs [root]
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const skippedFolders = new Set([".git", "node_modules", "build", "obj", "dist", "artifacts"]);
const self = "tests/policy/check-names.mjs";
// Files allowed to name the app LeanBook was copied from: the record of where
// each file came from, the plan and progress notes, and the measurements
// that compare the two apps.
const mayNameOrigin = [
  /^docs\/ORIGIN\.md$/,
  /^docs\/SPEC\.md$/,
  /^PROGRESS\.md$/,
  /^tests\/perf\//,
  /^\.github\/workflows\//,
  new RegExp("^" + self.replace(/\./g, "\\.") + "$")
];
const origin = new RegExp(["lean", "doc"].join(""), "i");
const attribution = new RegExp(
  // Built from pieces so this file does not match its own rule.
  [["co", "authored", "by"].join("-"), ["claude", "session"].join("-"), "claude\\.ai", "claude\\.com",
   ["anthro", "pic"].join(""), "generated (with|by)"].join("|"),
  "i");

const problems = [];

function walk(folder) {
  for (const name of readdirSync(folder)) {
    const full = path.join(folder, name);
    const relative = path.relative(root, full).split(path.sep).join("/");
    const info = statSync(full);
    if (info.isDirectory()) {
      if (!skippedFolders.has(name)) {
        walk(full);
      }
      continue;
    }
    if (relative === self) {
      continue;
    }
    if (origin.test(relative) && !mayNameOrigin.some((rule) => rule.test(relative))) {
      problems.push(`${relative}: the file name names the origin app`);
    }
    const bytes = readFileSync(full);
    if (bytes.includes(0)) {
      continue;  // binary
    }
    const text = bytes.toString("utf8");
    text.split(/\r?\n/).forEach((line, index) => {
      if (origin.test(line) && !mayNameOrigin.some((rule) => rule.test(relative))) {
        problems.push(`${relative}:${index + 1}: names the origin app`);
      }
      if (attribution.test(line)) {
        problems.push(`${relative}:${index + 1}: attribution line or link`);
      }
    });
  }
}

walk(root);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`${problems.length} naming problem(s)`);
  process.exit(1);
}
console.log("name policy: no problems");
