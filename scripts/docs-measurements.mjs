// Writes docs/measurements.json, the only source of the measured numbers in
// the README, the release notes and the site (tests/policy/check-docs.mjs),
// from the files one CI run uploaded: the "windows" and "linux" artifacts of
// .github/workflows/build.yml, unpacked into two folders.
//
//   gh run download <run> -n windows -D /tmp/windows
//   gh run download <run> -n linux -D /tmp/linux
//   node scripts/docs-measurements.mjs --run <run> --commit <full sha> \
//     --windows /tmp/windows --linux /tmp/linux
//
// It keeps LeanBook's own results only. The comparison with the app LeanBook
// was copied from stays in the pull request text.
import { readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const options = {};
for (let index = 2; index < process.argv.length; index += 2) {
  options[process.argv[index].replace(/^--/, "")] = process.argv[index + 1];
}
for (const name of ["run", "commit", "windows", "linux"]) {
  if (!options[name]) {
    console.error(`missing --${name}`);
    process.exit(2);
  }
}
if (!/^\d+$/.test(options.run) || !/^[0-9a-f]{40}$/.test(options.commit)) {
  console.error("--run must be a run number and --commit a full commit id");
  process.exit(2);
}

const version = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version;
const books = ["small", "thousand-pages", "image-heavy"];
const startup = {};
for (const system of ["windows", "linux"]) {
  startup[system] = {};
  for (const book of books) {
    const file = path.join(options[system], "artifacts", "perf", `${system}-leanbook-${book}.json`);
    const data = JSON.parse(readFileSync(file, "utf8"));
    if (data.runs < 5 || data.results.length !== data.runs) {
      console.error(`${file} holds ${data.results.length} runs; at least 5 are needed`);
      process.exit(1);
    }
    startup[system][book] = {
      book: data.document,
      runs: data.runs,
      windowVisibleMs: data.windowVisibleMs,
      firstPageMs: data.renderedMs,
      peakMemoryMiB: data.peakPrivateMiB,
    };
  }
}
const size = (system, name) => statSync(path.join(options[system], "release", name)).size;
const measurements = {
  version,
  run: Number(options.run),
  commit: options.commit,
  runners: { windows: "windows-latest (windows-2025-vs2026)", linux: "ubuntu-24.04" },
  note: "Median, smallest and largest of the runs after one warm-up run. Memory is the peak private memory of the whole process tree.",
  packagesBytes: {
    windowsZip: size("windows", `LeanBook-v${version}-windows-x64.zip`),
    deb: size("linux", `LeanBook-v${version}-linux-x86_64.deb`),
    appImage: size("linux", `LeanBook-v${version}-linux-x86_64.AppImage`),
  },
  startup,
};
writeFileSync(path.join(root, "docs", "measurements.json"), JSON.stringify(measurements, null, 2) + "\n");
console.log(`docs/measurements.json: run ${options.run}, commit ${options.commit.slice(0, 7)}`);
