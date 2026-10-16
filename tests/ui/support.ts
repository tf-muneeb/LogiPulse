/**
 * Browser test support (Playwright library + node:test).
 *
 *   BASE_URL=http://localhost:3000 DATABASE_URL=... npm run test:ui
 *
 * Like the integration suite, this creates users and orders: use a disposable, seeded database.
 * Screenshots go to UI_ARTIFACTS (default: <tmp>/logipulse-ui).
 */
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, devices, webkit, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "playwright";
import { BASE, type Client } from "../integration/helpers";

export { BASE };
export const ARTIFACTS = process.env.UI_ARTIFACTS ?? join(tmpdir(), "logipulse-ui");
mkdirSync(ARTIFACTS, { recursive: true });

export type Device = "desktop" | "mobile";
const browsers: Partial<Record<Device, Browser>> = {};

/** Desktop = Chromium 1440×900. Mobile = WebKit with iPhone 13 metrics (closest to iOS Safari). */
export async function newContext(device: Device, opts: BrowserContextOptions & { as?: Client } = {}): Promise<BrowserContext> {
  const { as, ...rest } = opts;
  browsers[device] ??= await (device === "desktop" ? chromium.launch({ channel: "chromium" }) : webkit.launch());
  const ctx = await browsers[device]!.newContext({
    ...(device === "desktop" ? { viewport: { width: 1440, height: 900 } } : devices["iPhone 13"]),
    baseURL: BASE,
    reducedMotion: "reduce",
    ...rest,
  });
  if (as) await ctx.addCookies([{ name: "lp_session", value: as.cookie.split("=")[1], url: BASE }]);
  return ctx;
}

export async function closeBrowsers() {
  await Promise.all(Object.values(browsers).map((b) => b?.close()));
}

// Without a Google key (the test setup) address search and road routes answer 400 by design.
const NO_GOOGLE = !process.env.GOOGLE_PLACES_API_KEY;
const GOOGLE_PATHS = /^\/api\/(route|places\/)/;

/**
 * Records uncaught exceptions, console errors and failed HTTP responses for a page.
 * `expect` lists responses that are the point of the screen (e.g. a 404 on a "not found" page).
 */
export function watchErrors(page: Page, expect?: RegExp) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    // Failed requests are reported below with their URL instead.
    if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) errors.push(`console: ${m.text()}`);
  });
  page.on("response", (r) => {
    if (r.status() < 400) return;
    const { pathname } = new URL(r.url());
    if (NO_GOOGLE && GOOGLE_PATHS.test(pathname)) return;
    if (expect?.test(`${r.status()} ${pathname}`)) return;
    errors.push(`http ${r.status()} ${pathname}`);
  });
  return errors;
}

/** Waits until loading skeletons are gone and entrance animations have settled. */
export async function settle(page: Page) {
  await page.waitForLoadState("load");
  await page.waitForFunction(() => document.querySelectorAll(".skeleton").length === 0, null, { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(600);
}

export const themeOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

export type AuditIssue = { kind: "contrast" | "surface" | "overflow" | "scheme"; detail: string };

/**
 * In-page audit of what a user actually sees in the current theme:
 *  - text contrast against its real (composited) background: fails below 3:1 (the floor every
 *    text token is designed for), and counts what falls under WCAG AA's 4.5:1;
 *  - opaque surfaces that ignore the theme (a light box in dark mode or a black one in light mode),
 *    i.e. colours that aren't one of the theme's own tokens;
 *  - horizontal page overflow (sideways scrolling on phones);
 *  - root color-scheme matching the theme (native controls, scrollbars).
 */
export async function audit(page: Page): Promise<{ issues: AuditIssue[]; aaMisses: number; checked: number }> {
  // tsx/esbuild wraps named inner functions in a __name() helper that doesn't exist in the page.
  await page.evaluate("globalThis.__name ??= (f) => f");
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const cache = new Map<string, number[]>();
    const rgba = (c: string): number[] => {
      const hit = cache.get(c);
      if (hit) return hit;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0,0,0,0)";
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      const v = [d[0], d[1], d[2], d[3] / 255];
      cache.set(c, v);
      return v;
    };
    const lum = ([r, g, b]: number[]) =>
      [r, g, b].map((c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const over = (top: number[], bottom: number[]) => [0, 1, 2].map((k) => top[k] * top[3] + bottom[k] * (1 - top[3])).concat(1);
    const rootBg = rgba(getComputedStyle(document.documentElement).backgroundColor);

    /** Composited background behind an element, or null if it sits on an image/gradient we can't judge. */
    const backgroundOf = (el: Element): number[] | null => {
      const layers: number[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.backgroundImage !== "none") return null;
        const c = rgba(cs.backgroundColor);
        if (c[3] > 0) {
          layers.push(c);
          if (c[3] >= 0.99) break;
        }
      }
      let out = rootBg[3] >= 0.99 ? rootBg : [255, 255, 255, 1];
      for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i], out);
      return out;
    };
    const opacityOf = (el: Element) => {
      let o = 1;
      for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return o;
    };
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${[...el.classList].slice(0, 4).join(".")}`;

    const issues: { kind: "contrast" | "surface" | "overflow" | "scheme"; detail: string }[] = [];
    let aaMisses = 0;
    let checked = 0;
    const dark = document.documentElement.dataset.theme === "dark";
    const root = getComputedStyle(document.documentElement);
    const tokens = ["--ink", "--ink-2", "--muted", "--faint", "--accent", "--accent-strong", "--accent-ink", "--accent-on-ink", "--urgent", "--high", "--ok", "--info"].map((t) => rgba(root.getPropertyValue(t).trim()));
    const isToken = (c: number[]) => tokens.some((t) => Math.abs(t[0] - c[0]) <= 14 && Math.abs(t[1] - c[1]) <= 14 && Math.abs(t[2] - c[2]) <= 14);

    for (const el of document.body.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) continue;
      if (el.closest(".gm-style")) continue; // Google's own map tiles and chrome

      // Surfaces that ignore the theme.
      const own = rgba(cs.backgroundColor);
      if (own[3] >= 0.95 && rect.width * rect.height >= 400 && cs.backgroundImage === "none") {
        const l = lum(own);
        if (dark && l > 0.45 && !isToken(own)) issues.push({ kind: "surface", detail: `light surface in dark mode: ${describe(el)} rgb(${own.slice(0, 3)})` });
        if (!dark && l < 0.05 && !isToken(own)) issues.push({ kind: "surface", detail: `dark surface in light mode: ${describe(el)} rgb(${own.slice(0, 3)})` });
      }

      // Text contrast for elements that directly hold visible text.
      const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join("").trim();
      if (!text) continue;
      if (opacityOf(el) < 0.95) continue; // disabled or mid-animation: WCAG exempts disabled controls
      const bg = backgroundOf(el);
      if (!bg) continue;
      const fg = over(rgba(cs.color), bg);
      const r = ratio(fg, bg);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      checked++;
      if (r < (large ? 3 : 4.5)) aaMisses++;
      if (r < 3) issues.push({ kind: "contrast", detail: `${r.toFixed(2)}:1 "${text.slice(0, 40)}" ${describe(el)} fg rgb(${fg.slice(0, 3)}) on rgb(${bg.slice(0, 3)})` });
    }

    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      const wide = [...document.body.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest(".overflow-x-auto, .overflow-auto, .overflow-hidden, [class*='overflow-x']"));
      issues.push({ kind: "overflow", detail: `page scrolls sideways (${document.documentElement.scrollWidth} > ${window.innerWidth}): ${wide.slice(0, 3).map(describe).join(", ")}` });
    }
    const scheme = getComputedStyle(document.documentElement).colorScheme;
    if (!scheme.includes(dark ? "dark" : "light")) issues.push({ kind: "scheme", detail: `color-scheme is "${scheme}"` });
    return { issues, aaMisses, checked };
  });
}

export async function setTheme(page: Page, mode: "light" | "dark" | "system") {
  await page.evaluate((m) => localStorage.setItem("lp-theme", m), mode);
}
