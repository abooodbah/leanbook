// Captures the Microsoft Store screenshots (1920x1080) from the real app,
// showing the book that make-sample-book.py writes:
//   01-reading.png   chapter 1 in the scrolling view, Light theme
//   02-pages.png     chapter 3 in the paged view with two columns and text
//                    at 135 percent, Dusk theme
//   03-find.png      Find across the book, Dark theme
//
//   python store/screenshots/make-sample-book.py OUT.epub
//   node store/screenshots/capture-store.mjs path\to\LeanBook.exe OUT.epub
//
// The app runs with APPDATA and LOCALAPPDATA in a fresh folder, so the
// capture never reads or changes the settings and places of the person
// running it. Needs playwright-core (npm install playwright-core).
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const here = dirname(fileURLToPath(import.meta.url));
const exe = resolve(process.argv[2]);
const book = resolve(process.argv[3]);
const port = 9373;
const profile = mkdtempSync(join(tmpdir(), "leanbook-store-"));
mkdirSync(join(profile, "Roaming"));
mkdirSync(join(profile, "Local"));

const app = spawn(exe, [book], {
  env: {
    ...process.env,
    APPDATA: join(profile, "Roaming"),
    LOCALAPPDATA: join(profile, "Local"),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
  stdio: "ignore",
});
try {
  let browser;
  for (let attempt = 0; attempt < 80 && !browser; attempt += 1) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  if (!browser) throw new Error("LeanBook did not open its DevTools port");
  const page = browser.contexts()[0].pages()[0];
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await page.locator("#nextChapter").waitFor({ timeout: 20000 });
  await page.waitForTimeout(2000);

  const theme = async (name) => {
    for (let i = 0; i < 6; i += 1) {
      if ((await page.locator("#themeButton").innerText()).trim() === name) return;
      await page.click("#themeButton");
      await page.waitForTimeout(400);
    }
    throw new Error(`no theme named ${name}`);
  };
  const settings = async (...labels) => {
    await page.click("#settingsButton");
    await page.waitForTimeout(400);
    for (const label of labels) {
      if (label.startsWith("#")) await page.click(label);
      else await page.getByRole("button", { name: label, exact: true }).click();
      await page.waitForTimeout(200);
    }
    await page.click("#settingsClose");
    await page.waitForTimeout(1200);
  };
  const shot = async (name) => {
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(here, name) });
  };

  await theme("Light");
  await page.click("#nextChapter");
  await shot("01-reading.png");

  await theme("Dusk");
  await page.getByText("3. The Letter", { exact: true }).click();
  await page.waitForTimeout(1000);
  await settings("Pages", "Two", "#textLarger", "#textLarger", "#textLarger");
  await shot("02-pages.png");

  await theme("Dark");
  await settings("Scrolling", "#textReset");
  await page.getByText("2. Fog", { exact: true }).click();
  await page.waitForTimeout(1000);
  await page.fill("#findInput", "gulls");
  await page.press("#findInput", "Enter");
  await shot("03-find.png");
  console.log("wrote 01-reading.png, 02-pages.png, 03-find.png");
} finally {
  await closeApp(app);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
process.exit(0);

// taskkill without /F asks the window to close, so WebView2 shuts its own
// processes down before the profile folder is removed.
async function closeApp(child) {
  if (child.exitCode !== null) return;
  const exited = new Promise((done) => child.once("exit", () => done(true)));
  spawn("taskkill", ["/PID", String(child.pid)], { stdio: "ignore" });
  if (!(await Promise.race([exited, new Promise((done) => setTimeout(() => done(false), 10000))]))) child.kill();
  await new Promise((r) => setTimeout(r, 2000));
}
