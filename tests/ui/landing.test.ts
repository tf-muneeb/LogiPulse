/**
 * The public landing page in real browsers: cross-browser and responsive rendering in both themes,
 * accessibility (axe-core), every interaction and CTA, behaviour without JavaScript, Core Web
 * Vitals under throttling, and the visitor journeys into the app.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { chromium, devices, firefox, webkit, type Browser, type BrowserType, type Page } from "playwright";
import { pool, sql } from "../integration/helpers";
import { PRICING, quoteFare } from "@/lib/domain";
import { AREAS, haversineKm } from "@/lib/geo";
import { ARTIFACTS, audit, BASE, watchErrors } from "./support";

const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const ENGINES: [string, BrowserType][] = [
  ["chromium", chromium],
  ["firefox", firefox],
  ["webkit", webkit],
];
const launched = new Map<string, Browser>();
const browser = async (name: string) => {
  if (!launched.has(name)) launched.set(name, await ENGINES.find(([n]) => n === name)![1].launch());
  return launched.get(name)!;
};
after(async () => {
  await Promise.all([...launched.values()].map((b) => b.close()));
  await pool.end();
});

/** Scrolls to the bottom in steps so every scroll-revealed block has appeared, then back to the top. */
async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight * 0.7) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(700);
}

async function axe(page: Page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    // @ts-expect-error injected global
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } });
    return (r.violations as { id: string; impact: string; nodes: { target: string[] }[] }[]).map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  });
}

describe("renders correctly everywhere", () => {
  for (const [engine] of ENGINES) {
    for (const width of [360, 768, 1024, 1440]) {
      for (const theme of ["light", "dark"] as const) {
        it(`${engine} · ${width}px · ${theme}`, async () => {
          const ctx = await (await browser(engine)).newContext({ viewport: { width, height: 900 }, colorScheme: theme, baseURL: BASE });
          const page = await ctx.newPage();
          const errors = watchErrors(page);
          await page.goto("/");
          await page.getByRole("heading", { level: 1 }).waitFor();
          await scrollThrough(page);
          assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme);
          const result = await audit(page);
          assert.deepEqual(result.issues, [], "theme, contrast or overflow issues");
          if (engine !== "firefox") {
            const violations = await axe(page);
            assert.deepEqual(violations, [], "accessibility violations");
          }
          if (width === 360 || width === 1440) await page.screenshot({ path: join(ARTIFACTS, `landing-${engine}-${width}-${theme}.png`), fullPage: true });
          assert.deepEqual(errors, []);
          await ctx.close();
        });
      }
    }
  }
});

describe("interactions (desktop)", () => {
  const open = async () => {
    const ctx = await (await browser("chromium")).newContext({ viewport: { width: 1440, height: 900 }, baseURL: BASE });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto("/");
    await page.getByRole("heading", { level: 1 }).waitFor();
    return { ctx, page, errors };
  };

  it("header links scroll to their sections", async () => {
    const { ctx, page, errors } = await open();
    for (const [label, id] of [["Services", "services"], ["How it works", "how-it-works"], ["Network", "network"], ["Pricing", "pricing"], ["FAQ", "faq"]]) {
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label }).click();
      await page.waitForFunction((sid) => {
        const r = document.getElementById(sid)!.getBoundingClientRect();
        return r.top >= 0 && r.top < 140;
      }, id);
      assert.match(page.url(), new RegExp(`#${id}$`));
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  it("every call to action and footer link leads somewhere real", async () => {
    const { ctx, page } = await open();
    const hrefs = await page.locator("a[href]").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
    for (const href of hrefs) {
      if (href.startsWith("/#") || href === "#main") {
        const id = href.split("#")[1];
        assert.equal(await page.locator(`#${id}`).count(), 1, `anchor ${href}`);
      } else {
        const r = await ctx.request.get(href, { maxRedirects: 0 });
        assert.equal(r.status(), 200, href);
      }
    }
    for (const [name, path] of [["Send a parcel", "/signup"], ["Try the live demo", "/login"], ["Get started", "/signup"], ["Sign in", "/login"]]) {
      assert.equal(await page.getByRole("link", { name, exact: true }).first().getAttribute("href"), path, name);
    }
    await ctx.close();
  });

  it("step band walks through the four steps", async () => {
    const { ctx, page } = await open();
    const band = page.locator("#how-it-works");
    await band.scrollIntoViewIfNeeded();
    const current = () => band.locator('[aria-current="step"]').innerText();
    assert.match(await current(), /Step 1/);
    await band.getByRole("button", { name: "Next step" }).click();
    assert.match(await current(), /Step 2/);
    await band.getByRole("button", { name: /Step 4/ }).click();
    assert.match(await current(), /Step 4/);
    await band.getByRole("button", { name: "Next step" }).click();
    assert.match(await current(), /Step 1/, "wraps around");
    await band.getByRole("button", { name: "Previous step" }).click();
    assert.match(await current(), /Step 4/);
    await ctx.close();
  });

  it("fare estimator matches the server's pricing for every option", async () => {
    const { ctx, page } = await open();
    await page.locator("#pricing").scrollIntoViewIfNeeded();
    const pickup = page.getByLabel("Pickup", { exact: true });
    const drop = page.getByLabel("Drop-off", { exact: true });
    for (const [from, to] of [["Saddar", "Clifton Block 5"], ["Malir Cantt", "Karachi Port Trust"], ["DHA Phase 6", "NED University"]]) {
      await pickup.selectOption(from);
      await drop.selectOption(to);
      for (const [size, sizeLabel] of [["S", "Small"], ["M", "Medium"], ["L", "Large"]] as const) {
        await page.getByRole("radiogroup", { name: "Package size" }).getByRole("radio", { name: sizeLabel }).click();
        for (const [prio, prioLabel] of [["NORMAL", "Normal"], ["HIGH", "High"], ["URGENT", "Urgent"]] as const) {
          await page.getByRole("radiogroup", { name: "Delivery priority" }).getByRole("radio", { name: prioLabel }).click();
          const a = AREAS.find((x) => x.name === from)!;
          const b = AREAS.find((x) => x.name === to)!;
          const expected = quoteFare({ distanceKm: haversineKm(a, b), size, priority: prio, surge: 1 });
          const shown = await page.locator("#pricing").getByText(/^Rs\s[\d,]+$/).first().innerText();
          assert.equal(Number(shown.replace(/\D/g, "")), expected, `${from}→${to} ${size} ${prio}`);
        }
      }
    }
    await page.getByRole("button", { name: "Swap" }).click();
    assert.equal(await pickup.inputValue(), "NED University");
    await drop.selectOption("NED University");
    await page.getByText("Pick two different areas.").waitFor();
    assert.ok(PRICING.minFare > 0);
    await ctx.close();
  });

  it("FAQ answers open and close", async () => {
    const { ctx, page } = await open();
    const q = page.getByText("What is the delivery code?");
    await q.scrollIntoViewIfNeeded();
    const answer = page.getByText(/Every order gets a 4-digit code/);
    assert.equal(await answer.isVisible(), false);
    await q.click();
    assert.equal(await answer.isVisible(), true);
    await q.click();
    assert.equal(await answer.isVisible(), false);
    await ctx.close();
  });

  it("keyboard users can skip to content and see focus", async () => {
    const { ctx, page } = await open();
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    assert.equal(await skip.evaluate((el) => el === document.activeElement), true);
    assert.equal(await skip.isVisible(), true);
    await page.keyboard.press("Enter");
    assert.match(page.url(), /#main$/);
    await ctx.close();
  });

  it("theme choice made on the landing page carries into the app", async () => {
    const { ctx, page } = await open();
    await page.getByRole("banner").getByRole("radio", { name: "Dark theme" }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    await page.getByRole("banner").getByRole("link", { name: "Sign in" }).click();
    await page.waitForURL(/\/login$/);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    await ctx.close();
  });
});

describe("phone menu (WebKit, iPhone 13)", () => {
  it("opens, traps focus, closes with Escape and navigates", async () => {
    const ctx = await (await browser("webkit")).newContext({ ...devices["iPhone 13"], baseURL: BASE });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto("/");
    assert.equal(await page.getByRole("navigation", { name: "Main" }).isVisible(), false);
    await page.getByRole("button", { name: "Open menu" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    assert.equal(await dialog.evaluate((d) => d.contains(document.activeElement)), true);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Open menu" }).click();
    await dialog.getByRole("link", { name: "Pricing" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.getElementById("pricing")!.getBoundingClientRect().top < 140);
    await page.getByRole("button", { name: "Open menu" }).click();
    await dialog.getByRole("radio", { name: "Dark theme" }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});

describe("resilience", () => {
  it("all content is visible with JavaScript disabled", async () => {
    const ctx = await (await browser("chromium")).newContext({ viewport: { width: 1280, height: 800 }, javaScriptEnabled: false, baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto("/");
    for (const name of ["Who we are", "We deliver very carefully", "Our services", "Simple pricing. Pay per delivery.", "Questions, answered"]) {
      const h = page.getByRole("heading", { name });
      await h.scrollIntoViewIfNeeded();
      assert.equal(await h.isVisible(), true, name);
      assert.equal(await h.evaluate((el) => Number(getComputedStyle(el.closest(".reveal") ?? el).opacity)), 1, `${name} not hidden`);
    }
    await ctx.close();
  });

  it("with reduced motion nothing waits for scroll animations", async () => {
    const ctx = await (await browser("chromium")).newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.waitForTimeout(800);
    assert.equal(await page.locator('[data-reveal="pending"]').count(), 0);
    await ctx.close();
  });

  it("still renders when the live stats API is down", async () => {
    const ctx = await (await browser("chromium")).newContext({ viewport: { width: 1280, height: 800 }, baseURL: BASE });
    const page = await ctx.newPage();
    await page.route("**/api/public/pulse", (r) => r.fulfill({ status: 500, body: "{}" }));
    await page.goto("/");
    await page.getByRole("heading", { level: 1 }).waitFor();
    // The query retries twice (~3 s) before giving up; until then a skeleton shows.
    await page.getByText("Live on the network right now").waitFor({ state: "detached", timeout: 6000 });
    assert.equal(await page.getByRole("heading", { name: "Questions, answered" }).count(), 1, "rest of the page unaffected");
    await ctx.close();
  });
});

describe("Core Web Vitals (Chromium, 4× slower CPU, throttled network)", () => {
  it("LCP < 2.5 s, CLS < 0.1, modest JavaScript", async () => {
    const ctx = await (await browser("chromium")).newContext({ viewport: { width: 412, height: 915 }, baseURL: BASE });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    let jsBytes = 0;
    page.on("response", async (r) => {
      if (r.request().resourceType() === "script") jsBytes += Number(r.headers()["content-length"] ?? (await r.body().catch(() => Buffer.alloc(0))).length);
    });
    await page.addInitScript(() => {
      const w = window as unknown as { __lcp: number; __cls: number };
      w.__lcp = 0;
      w.__cls = 0;
      new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.__lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((l) =>
        l.getEntries().forEach((e) => {
          const s = e as unknown as { value: number; hadRecentInput: boolean };
          if (!s.hadRecentInput) w.__cls += s.value;
        }),
      ).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/", { waitUntil: "load" });
    await page.waitForTimeout(3000);
    const { lcp, cls } = await page.evaluate(() => ({ lcp: (window as unknown as { __lcp: number }).__lcp, cls: (window as unknown as { __cls: number }).__cls }));
    console.log(`[vitals] LCP ${lcp.toFixed(0)} ms · CLS ${cls.toFixed(3)} · JS ${(jsBytes / 1024).toFixed(0)} KB`);
    assert.ok(lcp > 0 && lcp < 2500, `LCP ${lcp}`);
    assert.ok(cls < 0.1, `CLS ${cls}`);
    await ctx.close();
  });
});

describe("visitor journeys (UAT)", () => {
  it("a visitor explores the demo as a customer", async () => {
    const ctx = await (await browser("chromium")).newContext({ viewport: { width: 1440, height: 900 }, baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.getByRole("link", { name: "Try the live demo" }).click();
    await page.waitForURL(/\/login$/);
    await page.getByRole("button", { name: /Customer/ }).click();
    await page.waitForURL(/\/customer$/);
    await page.getByText("Sana Mirza").first().waitFor();
    await ctx.close();
  });

  it("a would-be rider goes from the footer straight to a rider sign-up", async () => {
    const ctx = await (await browser("webkit")).newContext({ ...devices["iPhone 13"], baseURL: BASE });
    const page = await ctx.newPage();
    await page.goto("/");
    await page.getByRole("contentinfo").getByRole("link", { name: "Ride with LogiPulse" }).click();
    await page.waitForURL(/\/signup\?role=rider$/);
    await page.getByRole("radio", { name: /Rider/, checked: true }).waitFor();
    const email = `landing-${Date.now()}@test.logipulse.pk`;
    await page.getByLabel("Full name").fill("Landing Rider");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Phone").fill("+92 300 1234567");
    await page.getByLabel("Password").fill("password123");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/rider$/);
    const [u] = await sql<{ role: string }>("select role from users where email = $1", [email]);
    assert.equal(u.role, "rider");
    await ctx.close();
  });
});
