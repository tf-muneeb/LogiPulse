import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright";
import { login, pool } from "../integration/helpers";
import { ARTIFACTS, BASE, closeBrowsers, newContext, settle, themeOf, watchErrors } from "./support";

let customerCookie: Awaited<ReturnType<typeof login>>;
before(async () => {
  customerCookie = await login("customer@logipulse.pk");
});
after(async () => {
  await closeBrowsers();
  await pool.end();
});

const themeColor = (page: import("playwright").Page) =>
  page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute("content")));
const bodyBg = (page: import("playwright").Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

describe("theme follows the system by default", () => {
  for (const scheme of ["light", "dark"] as const) {
    it(`OS in ${scheme} mode → app in ${scheme} mode, including browser chrome colour`, async () => {
      const ctx = await newContext("desktop", { colorScheme: scheme });
      const page = await ctx.newPage();
      const errors = watchErrors(page);
      await page.goto("/login");
      await settle(page);
      assert.equal(await themeOf(page), scheme);
      assert.equal(await bodyBg(page), scheme === "dark" ? "rgb(11, 12, 15)" : "rgb(241, 242, 244)");
      assert.deepEqual(new Set(await themeColor(page)), new Set([scheme === "dark" ? "#0b0c0f" : "#f1f2f4"]));
      assert.equal(await page.getByRole("radio", { name: "System theme" }).getAttribute("aria-checked"), "true");
      assert.deepEqual(errors, []);
      await ctx.close();
    });
  }

  it("in System mode the app switches live when the OS switches, without a reload", async () => {
    const ctx = await newContext("desktop", { colorScheme: "light" });
    const page = await ctx.newPage();
    await page.goto("/login");
    await settle(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
    assert.deepEqual(new Set(await themeColor(page)), new Set(["#0b0c0f"]));
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
    await ctx.close();
  });
});

describe("choosing a theme", () => {
  it("an explicit choice overrides the OS, persists across reloads and survives OS changes", async () => {
    const ctx = await newContext("desktop", { colorScheme: "light" });
    const page = await ctx.newPage();
    await page.goto("/login");
    await settle(page);
    await page.getByRole("radio", { name: "Dark theme" }).click();
    assert.equal(await themeOf(page), "dark");
    assert.equal(await page.evaluate(() => localStorage.getItem("lp-theme")), "dark");
    assert.deepEqual(new Set(await themeColor(page)), new Set(["#0b0c0f"]), "address bar follows the choice, not the OS");
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForTimeout(200);
    assert.equal(await themeOf(page), "dark", "OS changes don't override an explicit choice");
    await page.reload();
    assert.equal(await themeOf(page), "dark");
    await page.goto("/signup");
    assert.equal(await themeOf(page), "dark", "same choice on every page");
    await page.getByRole("radio", { name: "System theme" }).click();
    assert.equal(await themeOf(page), "light");
    assert.equal(await page.evaluate(() => localStorage.getItem("lp-theme")), "system");
    await ctx.close();
  });

  it("persists after the browser is fully closed and reopened (app restart)", async () => {
    const dir = mkdtempSync(join(ARTIFACTS, "profile-"));
    const open = () => chromium.launchPersistentContext(dir, { baseURL: BASE, colorScheme: "light", viewport: { width: 1280, height: 800 } });
    let ctx = await open();
    let page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto("/login");
    await settle(page);
    await page.getByRole("radio", { name: "Dark theme" }).click();
    await ctx.close();
    ctx = await open();
    page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto("/login");
    assert.equal(await themeOf(page), "dark");
    await ctx.close();
  });

  it("applies before first paint, even before any app JavaScript runs (no flash)", async () => {
    const ctx = await newContext("desktop", { colorScheme: "light" });
    await ctx.addInitScript(() => localStorage.setItem("lp-theme", "dark"));
    const page = await ctx.newPage();
    await page.route("**/_next/static/**/*.js", (r) => r.abort());
    await page.goto("/login");
    assert.equal(await themeOf(page), "dark");
    assert.equal(await bodyBg(page), "rgb(11, 12, 15)");
    await ctx.close();
  });

  it("ignores a corrupted stored value and falls back to the system theme", async () => {
    const ctx = await newContext("desktop", { colorScheme: "dark" });
    await ctx.addInitScript(() => localStorage.setItem("lp-theme", "neon"));
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto("/login");
    await settle(page);
    assert.equal(await themeOf(page), "dark");
    assert.equal(await page.getByRole("radio", { name: "System theme" }).getAttribute("aria-checked"), "true");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  it("stays in sync across open tabs", async () => {
    const ctx = await newContext("desktop", { colorScheme: "light", as: customerCookie });
    const a = await ctx.newPage();
    const b = await ctx.newPage();
    await a.goto("/customer");
    await b.goto("/customer/new");
    await settle(a);
    await settle(b);
    await a.getByRole("button", { name: /Sana Mirza/ }).click();
    await a.getByRole("menuitemradio", { name: "Dark" }).click();
    await b.waitForFunction(() => document.documentElement.dataset.theme === "dark", null, { timeout: 3000 });
    await ctx.close();
  });
});

describe("theme controls inside the app", () => {
  it("account menu offers Light / Dark / System with the current one checked", async () => {
    const ctx = await newContext("desktop", { colorScheme: "dark", as: customerCookie });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto("/customer");
    await settle(page);
    await page.getByRole("button", { name: /Sana Mirza/ }).click();
    const items = page.getByRole("menuitemradio");
    assert.deepEqual(await items.allInnerTexts(), ["Light", "Dark", "System"]);
    assert.equal(await page.getByRole("menuitemradio", { name: "System" }).getAttribute("aria-checked"), "true");
    await page.getByRole("menuitemradio", { name: "Light" }).click();
    assert.equal(await themeOf(page), "light");
    await page.getByRole("button", { name: /Sana Mirza/ }).click();
    assert.equal(await page.getByRole("menuitemradio", { name: "Light" }).getAttribute("aria-checked"), "true");
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  it("command palette can switch themes (⌘K / Ctrl+K)", async () => {
    const ctx = await newContext("desktop", { colorScheme: "light", as: customerCookie });
    const page = await ctx.newPage();
    await page.goto("/customer");
    await settle(page);
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByPlaceholder(/Search your orders/).fill("dark");
    await page.getByRole("option", { name: /Switch to dark theme/ }).click();
    assert.equal(await themeOf(page), "dark");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByPlaceholder(/Search your orders/).fill("system theme");
    await page.getByRole("option", { name: /Use system theme/ }).click();
    assert.equal(await themeOf(page), "light");
    await ctx.close();
  });

  it("toasts follow the theme", async () => {
    const open = ((await customerCookie("/api/orders")).body.items as { id: number; status: string }[]).find((o) => ["PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT"].includes(o.status))!;
    const ctx = await newContext("desktop", { colorScheme: "dark", as: customerCookie, permissions: ["clipboard-read", "clipboard-write"] });
    const page = await ctx.newPage();
    await page.goto(`/customer/orders/${open.id}`);
    await settle(page);
    await page.getByRole("button", { name: "Copy delivery code" }).click();
    await page.getByText("Code copied").waitFor();
    assert.equal(await page.locator("[data-sonner-toaster]").getAttribute("data-sonner-theme"), "dark");
    await page.getByRole("button", { name: /Sana Mirza/ }).click();
    await page.getByRole("menuitemradio", { name: "Light" }).click();
    await page.getByRole("button", { name: "Copy delivery code" }).click();
    await page.waitForFunction(() => document.querySelector("[data-sonner-toaster]")?.getAttribute("data-sonner-theme") === "light");
    await ctx.close();
  });
});
