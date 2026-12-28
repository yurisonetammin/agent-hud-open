// Shared by the browser specs: the browser to launch, the two builds, a
// loopback host to serve them, and what a page did wrong.
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { build } from "vite";
import { startMockHost } from "../../src/mock/server.ts";

export const root = join(import.meta.dirname, "..", "..");
export const out = join(root, "test-results");
export const shots = join(out, "shots");
export const wide = { width: 1440, height: 900 };
export const phone = { width: 390, height: 844 };

// No browser is downloaded for these tests: the installed Chrome or Edge
// is used, or the one PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH names.
const installed = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((file) => file && existsSync(file));

export const launch = installed ? { executablePath: installed } : {};

/** Builds the pages twice: the host build, which reads same-origin HTTP,
 * and the mock build, which carries the demo's in-memory data. */
export async function buildPages(suite) {
  const built = {};
  for (const [mode, name] of [
    ["production", "host"],
    ["mock", "mock"],
  ]) {
    built[name] = join(out, suite, `dist-${name}`);
    await build({
      root,
      logLevel: "error",
      mode,
      build: { outDir: built[name], emptyOutDir: true },
    });
  }
  return built;
}

export async function shot(page, name) {
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: join(shots, `${name}.png`) });
}

/** What a page did while it ran: console errors, uncaught exceptions,
 * requests that left the loopback, and security policy refusals. */
export function watch(page, origin) {
  const found = { console: [], errors: [], away: [], csp: [] };
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to/i.test(message.text()))
      found.csp.push(message.text());
    if (message.type() === "error") found.console.push(message.text());
  });
  page.on("pageerror", (error) => found.errors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== origin)
      found.away.push(request.url());
  });
  return found;
}

/** A console that stayed clean. A failed HTTP response is logged by the
 * browser as "Failed to load resource", which a fault test expects. */
export const clean = (found, { faults = false } = {}) => ({
  errors: found.errors,
  away: found.away,
  csp: found.csp,
  console: faults
    ? found.console.filter((line) => !/^Failed to load resource/.test(line))
    : found.console,
});

/** Whether anything on the page is wider than its pane. */
export const overflow = (page) =>
  page.evaluate(() => {
    const wide = [];
    for (const element of document.querySelectorAll("body *")) {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const box = element.getBoundingClientRect();
      if (box.width === 0) continue;
      if (box.right > innerWidth + 1 || box.left < -1)
        wide.push(element.className);
    }
    return {
      page: document.documentElement.scrollWidth - innerWidth,
      elements: wide.slice(0, 8),
    };
  });

/** The transcript's place: where it is scrolled and which item is at its top. */
export const place = (page) =>
  page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="history"]');
    const top = scroller.scrollTop;
    const first = [...scroller.querySelectorAll("article")].find(
      (item) =>
        item.getBoundingClientRect().bottom >
        scroller.getBoundingClientRect().top + 1,
    );
    return {
      top,
      atEnd: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight,
      count: scroller.querySelectorAll("article").length,
      first: first?.dataset.itemId ?? null,
    };
  });
