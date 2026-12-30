#!/usr/bin/env node
// Checks what a published page needs, with Node.js built-ins only:
//
//   node site/validate.mjs
//
// tests/policy/check-docs.mjs keeps the checks on wording, measured numbers,
// release file names and pictures. This file checks what search engines and
// visitors see: titles, canonical links, social previews, structured data,
// the sitemap, robots.txt, the manifest and every local link.
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const siteRoot = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(siteRoot, "..");
const siteUrl = "https://abooodbah.github.io/leanbook/";
const repoUrl = "https://github.com/abooodbah/leanbook";
const storeUrl = "https://apps.microsoft.com/detail/9NZZJ07BGFM6";
const version = JSON.parse(await readFile(resolve(repoRoot, "package.json"), "utf8")).version;
const failures = [];
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
const text = (file) => readFile(resolve(siteRoot, file), "utf8").catch(() => {
  failures.push(`missing site file: ${file}`);
  return "";
});

// Add a folder here when a page is written.
const taskPages = ["for-it", "open-epub-on-windows"];
const pageFiles = ["index.html", ...taskPages.map((slug) => `${slug}/index.html`)];
const pages = [];
for (const file of pageFiles) pages.push([file, await text(file)]);

for (const file of [".nojekyll", "robots.txt", "sitemap.xml", "site.webmanifest", "styles.css",
  "assets/social-preview.png", "assets/leanbook-icon.svg", "assets/leanbook-icon-256.png", "assets/leanbook-icon-512.png"]) {
  await stat(resolve(siteRoot, file)).catch(() => failures.push(`missing site file: ${file}`));
}

const attribute = (page, pattern) => pattern.exec(page)?.[1];
const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const titles = new Set();
const descriptions = new Set();

for (const [file, page] of pages) {
  const url = file === "index.html" ? siteUrl : siteUrl + file.replace(/index\.html$/, "");
  const prefix = file === "index.html" ? "" : "../";
  const title = attribute(page, /<title>([^<]+)<\/title>/);
  const description = attribute(page, /<meta name="description" content="([^"]+)">/);
  check(/^<!doctype html>/i.test(page), `${file} does not start with a doctype`);
  check(/<html lang="en">/.test(page), `${file} does not declare its language`);
  check(/<meta name="viewport"/.test(page), `${file} has no viewport`);
  check(title && title.includes("LeanBook") && title.length <= 65, `${file} needs a title naming LeanBook, at most 65 characters`);
  check(description && description.length >= 70 && description.length <= 160, `${file} needs a description of 70 to 160 characters`);
  check(!titles.has(title), `${file} repeats another page's title`);
  check(!descriptions.has(description), `${file} repeats another page's description`);
  titles.add(title);
  descriptions.add(description);
  check(!/<meta name="robots"[^>]*noindex/i.test(page), `${file} is hidden from search engines`);
  check(!/draft of|not published|has not been released/i.test(page), `${file} still says it is a draft`);
  check(page.includes(`<link rel="canonical" href="${url}">`), `${file} canonical must be ${url}`);
  for (const [name, value] of [["og:url", url], ["og:title", title], ["og:description", description],
    ["og:image", `${siteUrl}assets/social-preview.png`], ["og:image:width", "1280"], ["og:image:height", "640"]]) {
    check(page.includes(`<meta property="${name}" content="${value}">`), `${file} needs ${name} of ${value}`);
  }
  check(/<meta property="og:image:alt" content="[^"]{40,}">/.test(page), `${file} needs og:image:alt`);
  check(page.includes('<meta name="twitter:card" content="summary_large_image">'), `${file} needs a Twitter card`);
  check(page.includes(`<link rel="stylesheet" href="${prefix}styles.css">`), `${file} must use styles.css`);
  check(page.includes(`href="${repoUrl}/releases.atom"`), `${file} must link the releases feed`);
  check(page.includes(`<link rel="manifest" href="${prefix}site.webmanifest">`), `${file} must link the manifest`);
  check((page.match(/<h1\b/g) ?? []).length === 1, `${file} must have one h1`);
  check(/class="skip-link" href="#main"/.test(page) && /<main id="main">/.test(page), `${file} has no skip link to its main part`);
  for (const match of page.matchAll(/<script\b([^>]*)>/gi)) {
    check(match[1].trim() === 'type="application/ld+json"', `${file} has a script that is not JSON-LD`);
  }
  const ids = new Set([...page.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]));
  for (const match of page.matchAll(/href="#([^"]*)"/g)) check(ids.has(match[1]), `${file} links #${match[1]}, which is not on it`);
  for (const match of page.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const value = match[1];
    if (/^(?:https:|mailto:|#)/.test(value)) continue;
    check(!/^[a-z]+:/i.test(value), `${file} loads ${value}`);
    const target = value.split(/[?#]/)[0];
    const path = resolve(siteRoot, dirname(file), target === "" || target.endsWith("/") ? `${target}index.html` : target);
    check(path.startsWith(siteRoot + sep), `${file} refers outside site/: ${value}`);
    await stat(path).catch(() => failures.push(`${file}: missing local reference: ${value}`));
  }
  for (const match of page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try {
      data = JSON.parse(match[1]);
    } catch (error) {
      failures.push(`${file} JSON-LD is not JSON: ${error.message}`);
      continue;
    }
    check(!("aggregateRating" in data) && !("review" in data), `${file} JSON-LD invents ratings`);
    if (data["@type"] === "SoftwareApplication") {
      check(data.softwareVersion === version, `${file} JSON-LD version is ${data.softwareVersion}, not ${version}`);
      check(data.operatingSystem === "Windows 10, Windows 11, Linux", `${file} JSON-LD operatingSystem is wrong`);
      check(data.offers?.price === "0", `${file} JSON-LD price must be 0`);
      check(data.url === siteUrl, `${file} JSON-LD url must be ${siteUrl}`);
    }
    if (data["@type"] === "FAQPage") {
      const shown = plain(page.replace(/<script[\s\S]*?<\/script>/g, ""));
      check(data.mainEntity?.length > 0, `${file} FAQPage has no questions`);
      for (const entry of data.mainEntity ?? []) {
        check(shown.includes(entry.name), `${file} FAQPage question is not visible: ${entry.name}`);
        check(shown.includes(entry.acceptedAnswer?.text), `${file} FAQPage answer is not visible: ${entry.name}`);
      }
    }
  }
}

const index = pages[0][1];
for (const type of ["SoftwareApplication", "FAQPage"]) {
  check(index.includes(`"@type": "${type}"`), `index.html needs ${type} structured data`);
}
check(index.includes(`href="${storeUrl}"`), "index.html must link the Microsoft Store listing");
for (const slug of taskPages) check(index.includes(`href="${slug}/"`), `index.html must link ${slug}/`);
for (const entry of await readdir(siteRoot, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === "assets") continue;
  check(taskPages.includes(entry.name), `${entry.name}/ is not in taskPages, so it is not checked`);
}

const robots = await text("robots.txt");
check(/^User-agent: \*\r?\nAllow: \/\r?\n/.test(robots) && !/^Disallow: \//m.test(robots), "robots.txt must allow the site");
check(robots.includes(`Sitemap: ${siteUrl}sitemap.xml`), "robots.txt must name the sitemap");
const sitemap = await text("sitemap.xml");
const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g)].map((m) => m[1]);
const expected = pageFiles.map((file) => (file === "index.html" ? siteUrl : siteUrl + file.replace(/index\.html$/, "")));
check(listed.length === expected.length && expected.every((url) => listed.includes(url)),
  "sitemap.xml must list every page, each with a lastmod date, and no others");
try {
  const manifest = JSON.parse(await text("site.webmanifest"));
  check(manifest.name === "LeanBook", "site.webmanifest must name LeanBook");
  for (const icon of manifest.icons ?? []) {
    await stat(resolve(siteRoot, icon.src)).catch(() => failures.push(`manifest icon is missing: ${icon.src}`));
  }
} catch (error) {
  failures.push(`site.webmanifest: ${error.message}`);
}
const social = await readFile(resolve(siteRoot, "assets/social-preview.png")).catch(() => null);
check(social && social.readUInt32BE(16) === 1280 && social.readUInt32BE(20) === 640, "social-preview.png must be 1280x640");

// What an administrator needs, each traced to the installer or the host.
const forIt = pages.find(([file]) => file === "for-it/index.html")[1];
for (const fact of [
  storeUrl, "LeanAppsStudio.LeanBook_q7qj5gk1302xr",
  `gh attestation verify LeanBook-v${version}-windows-x64.zip --repo abooodbah/leanbook`,
  "installer\\install.ps1 -Quiet", "%LOCALAPPDATA%\\Programs\\LeanBook\\uninstall.ps1\" -Quiet",
  "HKCU\\Software\\LeanBook", "%LOCALAPPDATA%\\LeanBook\\places.txt", "%LOCALAPPDATA%\\LeanBook\\bookmarks.txt", "%LOCALAPPDATA%\\LeanBook\\WebView2",
  "~/.config/leanbook", "~/.local/state/leanbook", "not in winget yet",
]) {
  check(forIt.includes(fact), `for-it/index.html must state: ${fact}`);
}

if (failures.length) {
  for (const failure of failures) console.error(failure);
  console.error(`${failures.length} site problem(s)`);
  process.exit(1);
}
console.log("Site: no problems");
