// Writes the hosts' own strings (the host.* keys of assets/text.js, in every
// language) as rows of a C++ table, for src/core/HostText.h. The interface
// and the hosts then share one string table.
//
//   node scripts/host-text.mjs OUTPUT.inc
//
// Every byte outside printable ASCII is written as a three-digit octal
// escape, so the source reads the same in any compiler's character set.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Text = require("../assets/text.js");
const output = process.argv[2];
if (!output) {
  throw new Error("Usage: node scripts/host-text.mjs OUTPUT.inc");
}

function literal(text) {
  let result = "\"";
  for (const byte of Buffer.from(text, "utf8")) {
    const character = String.fromCharCode(byte);
    if (byte >= 0x20 && byte < 0x7f && character !== "\"" && character !== "\\" && character !== "?") {
      result += character;
    } else {
      result += "\\" + byte.toString(8).padStart(3, "0");
    }
  }
  return result + "\"";
}

const rows = [];
for (const language of Text.languages) {
  for (const [key, value] of Object.entries(Text.tables[language])) {
    if (key.startsWith("host.")) {
      rows.push(`    {${literal(language)}, ${literal(key)}, ${literal(value)}},`);
    }
  }
}
writeFileSync(output, "// Generated from assets/text.js by scripts/host-text.mjs. Do not edit.\n" + rows.join("\n") + "\n");
