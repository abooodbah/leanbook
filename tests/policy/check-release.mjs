// Promises about the release files (docs/SPEC.md section 12), checked on
// every build so they hold before anyone tags a release:
//
// 1. One version: package.json, the newest AppStream release and the
//    installer's fallback agree.
// 2. One association: every package offers LeanBook for .epub, and only
//    for .epub, with the same command line.
// 3. Credit: every licence file under third_party/ is named in
//    THIRD_PARTY_NOTICES.md, and the notices give the AppImage runtime
//    digest that scripts/package-appimage.sh pins.
// 4. Nothing publishes from a branch except the site: the only job that
//    makes a release runs for a version tag, attests what it built, and makes
//    a draft; only pages.yml deploys, and it deploys site/ from main after
//    site/validate.mjs passes.
//
// Usage: node tests/policy/check-release.mjs [root]
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
const read = (relative) => readFileSync(path.join(root, relative), "utf8");
const problems = [];
const check = (condition, message) => {
  if (!condition) {
    problems.push(message);
  }
};

// 1. One version.
const version = JSON.parse(read("package.json")).version;
check(/^\d+\.\d+\.\d+$/.test(version), `package.json version is not x.y.z: ${version}`);
const metainfo = read("packaging/linux/io.github.abooodbah.leanbook.metainfo.xml.in");
const newest = /<release version="([^"]+)"/.exec(metainfo);
check(newest && newest[1] === version, `the newest AppStream release is ${newest && newest[1]}, not ${version}`);
const install = read("installer/install.ps1");
const fallback = /\$FallbackVersion = '([^']+)'/.exec(install);
check(fallback && fallback[1] === version, `install.ps1 falls back to ${fallback && fallback[1]}, not ${version}`);

// 2. One association.
const desktop = read("packaging/linux/io.github.abooodbah.leanbook.desktop");
check(/^MimeType=application\/epub\+zip;$/m.test(desktop), "the desktop file does not offer exactly application/epub+zip");
check(/^Exec=leanbook %F$/m.test(desktop), "the desktop file does not start leanbook with the files");
check([...metainfo.matchAll(/<mediatype>([^<]+)<\/mediatype>/g)].map((m) => m[1]).join() === "application/epub+zip",
  "the AppStream file does not provide exactly application/epub+zip");
for (const script of ["installer/install.ps1", "installer/uninstall.ps1"]) {
  check(/\$Extensions = @\('\.epub'\)/.test(read(script)), `${script} does not handle exactly .epub`);
  check(/\$ProgId = 'LeanBook\.Book'/.test(read(script)), `${script} does not use the LeanBook.Book ProgID`);
}
check(/\$OpenCommand = \$Quote \+ \$InstalledExe \+ \$Quote \+ ' -- ' \+ \$Quote \+ '%1' \+ \$Quote/.test(install),
  "install.ps1 does not open a book with a double dash and the path");
const manifest = read("store/msix/AppxManifest.template.xml");
check([...manifest.matchAll(/<uap:FileType[^>]*>([^<]+)<\/uap:FileType>/g)].map((m) => m[1]).join() === ".epub",
  "the MSIX manifest does not associate exactly .epub");
check(manifest.includes('Parameters="-- &quot;%1&quot;"'), "the MSIX opens a book without the double dash");
check(/Extensions = @\('\.epub'\)/.test(read("store/msix/app.psd1")), "store/msix/app.psd1 does not list exactly .epub");

// 3. Credit.
const notices = read("THIRD_PARTY_NOTICES.md");
for (const folder of readdirSync(path.join(root, "third_party"))) {
  const full = path.join(root, "third_party", folder);
  if (!statSync(full).isDirectory()) {
    continue;
  }
  const licences = readdirSync(full).filter((name) => /^(LICEN[CS]E|COPYING|NOTICE)/i.test(name));
  check(licences.length > 0, `third_party/${folder} has no licence file`);
  check(new RegExp(folder, "i").test(notices), `THIRD_PARTY_NOTICES.md does not name third_party/${folder}`);
}
const appimage = read("scripts/package-appimage.sh");
const runtimeDigest = /runtime_sha256="([0-9a-f]{64})"/.exec(appimage);
check(runtimeDigest, "scripts/package-appimage.sh pins no runtime digest");
check(runtimeDigest && notices.includes(runtimeDigest[1]), "THIRD_PARTY_NOTICES.md does not give the pinned AppImage runtime digest");
check(/appimagetool_sha256="[0-9a-f]{64}"/.test(appimage), "scripts/package-appimage.sh pins no appimagetool digest");

// 4. Nothing publishes or deploys from a branch.
const workflows = readdirSync(path.join(root, ".github/workflows")).filter((name) => /\.ya?ml$/.test(name));
for (const name of workflows) {
  const text = read(`.github/workflows/${name}`);
  check(!/gh-pages|peaceiris/.test(text), `${name} deploys a site from a branch`);
  if (name !== "pages.yml") {
    check(!/deploy-pages|pages: write/.test(text), `${name} deploys a site`);
  }
  // Submitting is allowed in two places: the Store package workflow (msstore) and the release on a version change (winget).
  const stores = name === "release-on-version.yml" ? /msstore|store-submit/i : name.endsWith("store-msix.yml") ? /winget|store-submit/i : /winget|msstore|partner center submission|store-submit/i;
  check(!stores.test(text.replace(/#.*$/gm, "")), `${name} submits to a store`);
  for (const match of text.matchAll(/gh release (create|upload|edit)[^\n]*/g)) {
    check(name === "build.yml", `${name} makes or changes a release`);
    check(/--draft/.test(text.slice(match.index, match.index + 400)), `${name} makes a release that is not a draft`);
  }
}
const pages = workflows.includes("pages.yml") ? read(".github/workflows/pages.yml") : "";
check(pages, "there is no pages.yml to deploy the site");
check(/push:\s+branches:\s+- main\s/.test(pages) && !/pull_request|tags:/.test(pages), "pages.yml must run for main only");
check(/run: node site\/validate\.mjs/.test(pages) && /run: node tests\/policy\/check-docs\.mjs/.test(pages),
  "pages.yml must check the site before it deploys");
check(pages.indexOf("site/validate.mjs") < pages.indexOf("deploy-pages"), "pages.yml deploys before it checks");
check(/path: site\r?\n/.test(pages), "pages.yml must upload site/ only");
const build = read(".github/workflows/build.yml");
const releaseJob = build.slice(build.indexOf("\n  release:"));
check(build.includes("\n  release:"), "build.yml has no release job");
check(/if: startsWith\(github\.ref, 'refs\/tags\/v'\) && \(github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'\)/.test(releaseJob),
  "the release job does not run for a version tag only");
check(/actions\/attest-build-provenance@[0-9a-f]{40}/.test(releaseJob), "the release job does not attest a pinned build");
check(!/gh release create/.test(build.slice(0, build.indexOf("\n  release:"))), "a job before the release job makes a release");

if (problems.length) {
  for (const problem of problems) {
    console.error(problem);
  }
  console.error(`${problems.length} release problem(s)`);
  process.exit(1);
}
console.log("Release policy: no problems");
