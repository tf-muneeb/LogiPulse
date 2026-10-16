import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";
import { parseThemeMode, resolveTheme, THEME_COLOR, THEME_MODES, THEME_STORAGE_KEY, themeScript } from "@/lib/theme";

describe("theme mode", () => {
  it("parses stored values and falls back to system for anything else", () => {
    for (const m of THEME_MODES) assert.equal(parseThemeMode(m), m);
    for (const junk of [null, undefined, "", "DARK", "blue", 1, {}]) assert.equal(parseThemeMode(junk), "system");
  });
  it("resolves explicit choices regardless of the OS, and system follows the OS", () => {
    assert.equal(resolveTheme("light", true), "light");
    assert.equal(resolveTheme("dark", false), "dark");
    assert.equal(resolveTheme("system", true), "dark");
    assert.equal(resolveTheme("system", false), "light");
  });
});

/** Runs the inline pre-paint script against a tiny fake DOM. */
function runScript(opts: { stored?: string | null; systemDark?: boolean; storageThrows?: boolean }) {
  const metas = [{ content: "" }, { content: "" }].map((m) => ({ ...m, setAttribute(_: string, v: string) { this.content = v; } }));
  let onReady: (() => void) | undefined;
  const documentElement = { dataset: {} as Record<string, string> };
  const sandbox = {
    document: {
      documentElement,
      querySelectorAll: (sel: string) => (sel === 'meta[name="theme-color"]' ? metas : []),
      addEventListener: (ev: string, fn: () => void) => ev === "DOMContentLoaded" && (onReady = fn),
    },
    localStorage: {
      getItem: (k: string) => {
        if (opts.storageThrows) throw new Error("SecurityError");
        return k === THEME_STORAGE_KEY ? (opts.stored ?? null) : null;
      },
    },
    matchMedia: (q: string) => ({ matches: q.includes("dark") && !!opts.systemDark }),
  };
  vm.runInNewContext(themeScript, sandbox);
  onReady?.();
  return { theme: documentElement.dataset.theme, metas: metas.map((m) => m.content) };
}

describe("pre-paint theme script", () => {
  it("first visit follows the OS", () => {
    assert.equal(runScript({ systemDark: true }).theme, "dark");
    assert.equal(runScript({ systemDark: false }).theme, "light");
  });
  it("a saved choice wins over the OS", () => {
    assert.equal(runScript({ stored: "light", systemDark: true }).theme, "light");
    assert.equal(runScript({ stored: "dark", systemDark: false }).theme, "dark");
    assert.equal(runScript({ stored: "system", systemDark: true }).theme, "dark");
  });
  it("tampered storage behaves like system", () => {
    assert.equal(runScript({ stored: "<script>", systemDark: true }).theme, "dark");
  });
  it("blocked storage still paints a theme", () => {
    assert.equal(runScript({ storageThrows: true, systemDark: true }).theme, "light");
  });
  it("points the browser chrome colour at the chosen theme, not the OS one", () => {
    assert.deepEqual(runScript({ stored: "dark", systemDark: false }).metas, [THEME_COLOR.dark, THEME_COLOR.dark]);
    assert.deepEqual(runScript({ stored: "light", systemDark: true }).metas, [THEME_COLOR.light, THEME_COLOR.light]);
  });
});

// ---------------------------------------------------------------------------
// WCAG contrast of the real design tokens, in both themes.
// ---------------------------------------------------------------------------
type RGBA = [number, number, number, number];
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
function block(selector: string) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `missing ${selector}`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const light = block(":root");
const dark = { ...light, ...block('[data-theme="dark"]') };

function parse(v: string): RGBA {
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as RGBA;
  const rgb = /^rgb\((\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+))?\)$/.exec(v);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] ? +rgb[4] : 1];
  throw new Error(`unparsed colour ${v}`);
}
const over = (fg: RGBA, bg: RGBA): RGBA => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1) as RGBA;
const lum = ([r, g, b]: RGBA) =>
  [r, g, b].map((c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
function contrast(t: Record<string, string>, fg: string, bg: string) {
  const surface = parse(t.surface);
  const b = over(parse(t[bg]), surface); // translucent "soft" fills sit on a surface
  const f = over(parse(t[fg]), b);
  const [hi, lo] = [lum(f), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [text, background, minimum]: 4.5 for body text (WCAG AA), 3 for icons/large UI.
const PAIRS: [string, string, number][] = [
  ["ink", "bg", 4.5],
  ["ink", "surface", 4.5],
  ["ink", "surface-3", 4.5],
  ["ink-2", "surface", 4.5],
  ["muted", "surface", 4.5],
  ["muted", "surface-2", 4.5],
  ["muted", "bg", 4.5],
  // Tertiary text (timestamps, counts, hints): deliberately lighter than --muted, but never below 3:1.
  ["faint", "bg", 3],
  ["faint", "surface", 3],
  ["faint", "surface-2", 3],
  ["faint", "surface-3", 3],
  ["bg", "ink", 4.5], // primary buttons and the user's chat bubbles
  ["accent-ink", "accent", 4.5],
  ["accent-on-ink", "ink", 4.5], // lime details on primary buttons / the rider's job banner
  ["accent-text", "accent-soft", 4.5],
  ["urgent", "urgent-soft", 4.5],
  ["high", "high-soft", 4.5],
  ["ok", "ok-soft", 4.5],
  ["info", "info-soft", 4.5],
  ["urgent", "surface", 4.5],
  ["high", "surface", 4.5],
  ["on-urgent", "urgent", 4.5], // active "Urgent" filter chips, danger button hover
  ["on-high", "high", 4.5],
  ["on-ok", "ok", 3], // check icon in the delivered step
];

describe("design token contrast (WCAG AA)", () => {
  for (const [name, t] of [["light", light], ["dark", dark]] as const) {
    for (const [fg, bg, min] of PAIRS) {
      it(`${name}: ${fg} on ${bg} ≥ ${min}`, () => {
        const c = contrast(t, fg, bg);
        assert.ok(c >= min, `${c.toFixed(2)}:1`);
      });
    }
    it(`${name}: theme-color meta matches --bg`, () => {
      assert.equal(t.bg.toLowerCase(), THEME_COLOR[name]);
    });
  }
  it("both themes define the same tokens", () => {
    for (const k of Object.keys(block('[data-theme="dark"]'))) assert.ok(k in light, `--${k} only in dark`);
  });
});
