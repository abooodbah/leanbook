// Copies the reader's files into a build or package assets folder: the
// authored files in assets/ and the pinned font files from node_modules.
// Usage: node scripts/stage-runtime-assets.mjs <assets-destination>
import { copyFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const destinationArgument = process.argv[2];
if (!destinationArgument || process.argv.length !== 3) {
  throw new Error("Usage: node scripts/stage-runtime-assets.mjs <assets-destination>");
}
const destinationRoot = path.resolve(destinationArgument);
const forbidden = new Set([
  repositoryRoot,
  path.join(repositoryRoot, "assets"),
  path.join(repositoryRoot, "node_modules")
]);
if (forbidden.has(destinationRoot)) {
  throw new Error("The destination must be a dedicated build or package assets directory.");
}

function font(packageName, fileName) {
  return [`node_modules/@fontsource/${packageName}/files/${fileName}`, `fonts/${fileName}`];
}

export const files = [
  ["assets/reader.html", "reader.html"],
  ["assets/reader.css", "reader.css"],
  ["assets/reader.js", "reader.js"],
  ["assets/text.js", "text.js"],
  ["assets/find.js", "find.js"],
  font("ibm-plex-sans", "ibm-plex-sans-latin-400-normal.woff2"),
  font("ibm-plex-sans", "ibm-plex-sans-latin-500-normal.woff2"),
  font("ibm-plex-sans", "ibm-plex-sans-latin-600-normal.woff2"),
  font("ibm-plex-serif", "ibm-plex-serif-latin-600-normal.woff2"),
  font("ibm-plex-mono", "ibm-plex-mono-latin-400-normal.woff2")
];

for (const [sourceRelative, destinationRelative] of files) {
  const source = path.join(repositoryRoot, sourceRelative);
  const info = await stat(source).catch(() => null);
  if (!info || !info.isFile()) {
    throw new Error(`Missing reader file ${sourceRelative}. Run npm ci first.`);
  }
  const destination = path.join(destinationRoot, destinationRelative);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(source, destination);
}
console.log(`Staged ${files.length} reader files in ${destinationRoot}`);
