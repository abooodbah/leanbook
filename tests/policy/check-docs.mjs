// Promises about the README, the changelog, the release notes and the draft
// site (docs/SPEC.md section 13), checked on every build:
//
// 1. The files exist and agree with package.json on the version.
// 2. They name only the release files the release job makes.
// 3. Every measured number they give (with ms, MiB or bytes) is in
//    docs/measurements.json, which scripts/docs-measurements.mjs writes from
//    the files a CI run uploaded.
// 4. The README's keys are exactly the reader's shortcut table.
// 5. The site is a draft that loads nothing from another host, is marked so
//    search engines leave it out, and describes every picture it shows; each
//    picture is a capture listed in site/README.md.
// 6. The writing rules: no em or en dashes, none of the banned words, and
//    headings in sentence case.
//
// Usage: node tests/policy/check-docs.mjs [root]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const problems = [];
const check = (condition, message) => {
  if (!condition) {
    problems.push(message);
  }
};
const files = new Map();
const read = (relative) => {
  if (!files.has(relative)) {
    try {
      // A Windows checkout may turn line ends into CR LF.
      files.set(relative, readFileSync(path.join(root, relative), "utf8").replace(/\r\n/g, "\n"));
    } catch {
      problems.push(`${relative} is missing`);
      files.set(relative, "");
    }
  }
  return files.get(relative);
};

// 1. The files and the version.
const version = JSON.parse(read("package.json")).version;
const tag = `v${version}`;
const readme = read("README.md");
const changelog = read("CHANGELOG.md");
const notesPath = `docs/releases/${tag}.md`;
const notes = read(notesPath);
const site = read("site/index.html");
const css = read("site/styles.css");
const siteReadme = read("site/README.md");
const robots = read("site/robots.txt");
const measurementsText = read("docs/measurements.json");

// An [Unreleased] section above the newest release holds the changes since it.
const firstRelease = /^## \[(?!Unreleased\])([^\]]+)\]/m.exec(changelog);
check(firstRelease && firstRelease[1] === version, `the newest CHANGELOG.md entry is ${firstRelease && firstRelease[1]}, not ${version}`);
check(new RegExp(`^# LeanBook ${version.replace(/\./g, "\\.")}: \\S[^\\n]*\\n`).test(notes), `${notesPath} does not start with "# LeanBook ${version}: " and what changed`);
for (const [name, text] of [["README.md", readme], [notesPath, notes], ["site/index.html", site]]) {
  for (const match of text.matchAll(/LeanBook[ -]v?(\d+\.\d+\.\d+)/g)) {
    check(match[1] === version, `${name} names LeanBook ${match[1]}; package.json is ${version}`);
  }
}

// 2. Release file names: the ones the release job collects, and no others.
const build = read(".github/workflows/build.yml");
const releaseJob = build.slice(build.indexOf("\n  release:"));
const releaseFiles = [...releaseJob.matchAll(/"(LeanBook-v\$\{version\}-[^"]+)"/g)]
  .map((match) => match[1].replace("${version}", version));
check(releaseFiles.length === 6, `expected six release files in the release job, found ${releaseFiles.length}`);
for (const [name, text] of [["README.md", readme], [notesPath, notes], ["site/index.html", site]]) {
  for (const match of text.matchAll(/LeanBook-v[0-9][0-9A-Za-z._-]*/g)) {
    const file = match[0].replace(/[.]+$/, "");
    check(releaseFiles.includes(file), `${name} names ${file}, which the release job does not make`);
  }
}
for (const file of releaseFiles) {
  check(notes.includes(file), `${notesPath} does not name ${file}`);
}
for (const file of releaseFiles.filter((name) => !name.endsWith(".sha256"))) {
  check(readme.includes(file), `README.md does not name ${file}`);
}
const downloadBase = `https://github.com/abooodbah/leanbook/releases/download/${tag}/`;
for (const match of site.matchAll(/href="(https:\/\/github\.com\/abooodbah\/leanbook\/releases\/download\/[^"]+)"/g)) {
  check(match[1].startsWith(downloadBase) && releaseFiles.includes(match[1].slice(downloadBase.length)),
    `site/index.html links ${match[1]}, which is not a ${tag} release file`);
}

// 3. Measured numbers.
let measurements = {};
try {
  measurements = JSON.parse(measurementsText || "{}");
} catch (error) {
  problems.push(`docs/measurements.json is not JSON: ${error.message}`);
}
check(/^\d+$/.test(String(measurements.run || "")), "docs/measurements.json does not name the CI run it was taken from");
check(/^[0-9a-f]{40}$/.test(String(measurements.commit || "")), "docs/measurements.json does not name the commit it measured");
const measured = new Set();
(function collect(value) {
  if (typeof value === "number") {
    measured.add(String(value));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach(collect);
  }
})(measurements);
const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
const unitNumber = /(\d[\d,]*(?:\.\d+)?)(?:\s+to\s+(\d[\d,]*(?:\.\d+)?))?\s*(ms|MiB|bytes)\b/g;
for (const [name, text] of [["README.md", readme], [notesPath, notes], ["CHANGELOG.md", changelog], ["site/index.html", plain(site)]]) {
  for (const match of text.matchAll(unitNumber)) {
    for (const number of [match[1], match[2]].filter(Boolean)) {
      const value = number.replace(/,/g, "");
      check(measured.has(value), `${name} gives ${number} ${match[3]}, which docs/measurements.json does not hold`);
    }
  }
}
check(readme.includes(`run ${measurements.run}`), "README.md does not name the CI run its measurements come from");

// 4. The README's keys.
const reader = read("assets/reader.js");
const tableStart = reader.indexOf("var SHORTCUTS = [");
const shortcuts = new Set(reader.slice(tableStart, reader.indexOf("];", tableStart))
  .split(/\n\s{4}\{ keys: /).slice(1).map((entry) => /^"([^"]+)"/.exec(entry)[1]));
const keySection = /\n## Keyboard\n([\s\S]*?)(?=\n## )/.exec(readme);
check(keySection, "README.md has no Keyboard section");
const readmeKeys = new Set();
for (const match of (keySection ? keySection[1] : "").matchAll(/^\| ([^|]+?) \|/gm)) {
  if (!/^(Key|Keys|---)/.test(match[1])) {
    for (const key of match[1].split(/, /)) {
      readmeKeys.add(key.replace(/`/g, ""));
    }
  }
}
for (const key of shortcuts) {
  check(readmeKeys.has(key), `README.md does not list the shortcut ${key}`);
}
for (const key of readmeKeys) {
  check(shortcuts.has(key), `README.md lists ${key}, which is not in the reader's shortcut table`);
}

// 5. The draft site.
check(/^<!doctype html>/i.test(site), "site/index.html does not start with a doctype");
check(/<html lang="en">/.test(site), "site/index.html does not declare its language");
check(/<meta charset="utf-8">/.test(site), "site/index.html does not declare its character set");
check(/<meta name="viewport"/.test(site), "site/index.html has no viewport");
check(/<meta name="description" content="[^"]{40,}">/.test(site), "site/index.html has no description");
check(/<meta name="robots" content="noindex, nofollow">/.test(site), "the draft site is not marked noindex");
check(/^User-agent: \*\nDisallow: \/$/m.test(robots), "site/robots.txt does not keep search engines out of the draft");
check((site.match(/<h1\b/g) || []).length === 1, "site/index.html must have one h1");
check(/class="skip-link" href="#main"/.test(site) && /<main id="main">/.test(site), "site/index.html has no skip link to its main part");
check(!/<script\b/i.test(site), "site/index.html has a script");
check(!/url\(\s*["']?https?:/i.test(css) && !/@import/i.test(css), "site/styles.css loads something from another host");
check(/prefers-color-scheme:\s*dark/.test(css), "site/styles.css has no dark appearance");
check(/prefers-reduced-motion/.test(css), "site/styles.css does not respect reduced motion");
check(/:focus-visible/.test(css), "site/styles.css has no focus style");
check(/@media \(max-width: \d+rem\)/.test(css), "site/styles.css has no narrow-screen rules");
const ids = new Set([...site.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
for (const match of site.matchAll(/href="#([^"]*)"/g)) {
  check(ids.has(match[1]), `site/index.html links #${match[1]}, which is not on the page`);
}
for (const match of site.matchAll(/<(?:link|img|source)\b[^>]*\s(?:href|src|srcset)="([^"]+)"/g)) {
  const value = match[1];
  if (/^https:\/\/(github\.com|abooodbah\.github\.io)\//.test(value) && !/<(img|source)\b/.test(match[0])) {
    continue;
  }
  check(!/^[a-z]+:/i.test(value), `site/index.html loads ${value} from another host`);
  if (!/^[a-z]+:/i.test(value)) {
    check(existsSync(path.join(root, "site", value.split(/[?#]/)[0])), `site/index.html refers to ${value}, which is not in site/`);
  }
}
for (const match of site.matchAll(/<a\b[^>]*href="(https?:\/\/[^"/]+)/g)) {
  check(["https://github.com", "https://abooodbah.github.io"].includes(match[1]), `site/index.html links ${match[1]}`);
}
for (const match of site.matchAll(/<img\b([^>]*)>/g)) {
  const attributes = match[1];
  const src = (/\ssrc="([^"]+)"/.exec(attributes) || [])[1] || "(no src)";
  const alt = /\salt="([^"]*)"/.exec(attributes);
  check(alt, `${src} has no alt text`);
  const decorative = /icon/.test(src);
  check(!alt || decorative || alt[1].length >= 30, `${src} needs alt text that says what it shows`);
  const width = Number((/\swidth="(\d+)"/.exec(attributes) || [])[1]);
  const height = Number((/\sheight="(\d+)"/.exec(attributes) || [])[1]);
  check(width && height, `${src} has no width and height`);
  if (src.endsWith(".png") && existsSync(path.join(root, "site", src))) {
    const png = readFileSync(path.join(root, "site", src));
    check(png.readUInt32BE(16) === width && png.readUInt32BE(20) === height,
      `${src} is ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}, the page says ${width}x${height}`);
  }
  if (!decorative) {
    check(siteReadme.includes(path.basename(src)), `site/README.md does not say where ${src} came from`);
  }
}
const assets = path.join(root, "site", "assets");
if (existsSync(assets)) {
  for (const name of readdirSync(assets)) {
    if (statSync(path.join(assets, name)).isFile()) {
      check(site.includes(`assets/${name}`) || css.includes(`assets/${name}`), `site/assets/${name} is not used`);
    }
  }
}
for (const name of [".nojekyll", "CNAME", "site/CNAME", "site/.nojekyll", "docs/CNAME"]) {
  check(!existsSync(path.join(root, name)), `${name} would set up a published site`);
}

// The top of the README: what it is, where to get it and what it looks
// like, in the form the other Lean apps use.
const top = readme.slice(0, readme.indexOf("\n## "));
check(/^# LeanBook: a free, read-only EPUB reader for Windows and Linux\n/.test(readme), "README.md title does not say what LeanBook is");
for (const link of ["https://abooodbah.github.io/leanbook/", "https://apps.microsoft.com/detail/9NZZJ07BGFM6",
  "https://abooodbah.github.io/leanbook/for-it/", "https://github.com/abooodbah/leanbook/releases",
  "https://github.com/abooodbah/leanbook/releases.atom", "https://abooodbah.github.io/"]) {
  check(top.includes(`](${link})`), `README.md link row does not link ${link}`);
}
for (const [shield, target] of [
  ["github/v/release/abooodbah/leanbook", "https://github.com/abooodbah/leanbook/releases/latest"],
  ["badge/Microsoft%20Store-9NZZJ07BGFM6-0078d4", "https://apps.microsoft.com/detail/9NZZJ07BGFM6"],
  ["chocolatey/v/leanbook", "https://community.chocolatey.org/packages/leanbook"],
  ["github/license/abooodbah/leanbook", "LICENSE"],
  ["github/downloads/abooodbah/leanbook/total", "https://github.com/abooodbah/leanbook/releases"],
]) {
  const found = top.split(`(https://img.shields.io/${shield})](${target})`);
  check(found.length === 2 && /\[!\[[^\]]+\]$/.test(found[0]), `README.md needs the ${shield} shield with alt text, linked to ${target}`);
}
const picture = /!\[([^\]]{30,})\]\((site\/assets\/[^)]+\.png)\)\n\n\*[^*]+\*/.exec(top);
check(picture && existsSync(path.join(root, picture[2])), "README.md needs a picture near the top, with alt text and a caption");
check(/<img src="docs\/images\/microsoft-store-badge\.svg"[^>]*alt="[^"]+"/.test(top) &&
  existsSync(path.join(root, "docs/images/microsoft-store-badge.svg")), "README.md needs the Microsoft Store badge, served from docs/images");
check(readme.includes("\nchoco install leanbook\n"), "README.md install section does not give choco install leanbook");
check(!/A release will also have|a draft web page/.test(readme), "README.md has outdated sentences");

// 6. Writing rules.
const writingFiles = ["README.md", "CHANGELOG.md", notesPath, "site/index.html", "site/README.md", "site/styles.css"];
const banned = [
  "blazing", "lightning", "seamless", "effortless", "powerful", "robust", "cutting-edge", "world-class",
  "best-in-class", "revolutionary", "stunning", "beautiful", "game-chang", "state-of-the-art",
  "next-generation", "lorem ipsum", "TODO", "TBD", "secure",
];
// Words a heading may capitalise after its first word.
const properNouns = new Set([
  "LeanBook", "Lean", "Windows", "Linux", "Microsoft", "Store", "Edge", "WebView2", "GTK", "WebKitGTK", "EPUB",
  "ZIP", "MSIX", "AppImage", "Debian", "Ubuntu", "Fedora", "Arch", "English", "Chinese", "Japanese", "Russian", "GitHub",
  "Explorer", "AppStream", "IBM", "Plex", "CI", "Simplified", "I",
]);
for (const name of writingFiles) {
  const text = read(name);
  check(!text.includes("—"), `${name} has an em dash`);
  check(!text.includes("–"), `${name} has an en dash`);
  const lower = text.toLowerCase();
  for (const word of banned) {
    const hit = word === word.toUpperCase() ? new RegExp(`\\b${word}\\b`).test(text) : new RegExp(`\\b${word}`).test(lower);
    check(!hit, `${name} uses "${word}"`);
  }
  const headings = name.endsWith(".md")
    ? [...text.matchAll(/^#{1,6} (.+)$/gm)].map((match) => match[1])
    : [...text.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/g)].map((match) => plain(match[1]).replace(/\s+/g, " ").trim());
  for (const heading of headings) {
    const words = heading.replace(/`[^`]*`/g, "").replace(/\[[^\]]*\]/g, "").split(/[\s(),:/]+/).filter(Boolean).slice(1);
    for (const word of words) {
      const bare = word.replace(/[^A-Za-z0-9.+-]/g, "");
      const allowed = !/^[A-Z]/.test(bare) || properNouns.has(bare) || /^[A-Z0-9.+-]{2,}$/.test(bare) || /\d/.test(bare);
      check(allowed, `${name}: the heading "${heading}" is not in sentence case ("${word}")`);
    }
  }
}

if (problems.length) {
  for (const problem of problems) {
    console.error(problem);
  }
  console.error(`${problems.length} docs problem(s)`);
  process.exit(1);
}
console.log("Docs policy: no problems");
