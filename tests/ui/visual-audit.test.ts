/**
 * Every screen, dialog and menu in both themes on desktop (Chromium) and phone (WebKit):
 * no theme-ignoring surfaces, no unreadable text, no sideways scrolling, no console errors.
 * Full-page screenshots land in UI_ARTIFACTS for a human look.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Page } from "playwright";
import { type Client, createOrder, driveTo, login, newUser, onlineRider, pool } from "../integration/helpers";
import { ARTIFACTS, audit, type AuditIssue, closeBrowsers, type Device, newContext, settle, watchErrors } from "./support";

type Who = "anon" | "customer" | "rider" | "admin";
type Screen = { name: string; who: Who; path: () => string; expect?: RegExp; then?: (page: Page, device: Device) => Promise<void> };

let customer: Client, rider: Client, admin: Client;
let pending: number, active: number, inTransit: number, delivered: number, trackPath: string;

before(async () => {
  customer = await newUser("customer");
  admin = await login("admin@logipulse.pk");
  rider = await onlineRider();
  pending = await createOrder(customer, { priority: "URGENT", notes: "Fragile: glass" });
  active = await createOrder(customer, { priority: "HIGH" });
  await driveTo(active, "ACCEPTED", rider);
  await customer(`/api/orders/${active}/messages`, { json: { body: "Gate 2, ask the guard" } });
  await rider(`/api/orders/${active}/messages`, { json: { body: "On my way" } });
  inTransit = await createOrder(customer);
  await driveTo(inTransit, "IN_TRANSIT", rider);
  delivered = await createOrder(customer);
  await driveTo(delivered, "DELIVERED");
  const o = (await customer(`/api/orders/${active}`)).body.order;
  trackPath = `/track/${o.code}?k=${encodeURIComponent(o.trackingKey)}`;
});
after(async () => {
  await closeBrowsers();
  await pool.end();
});

const openAccountMenu = async (page: Page, device: Device) => {
  if (device === "mobile") await page.getByRole("button", { name: "Account" }).click();
  else await page.locator("aside").getByRole("button").last().click();
  await page.getByRole("menuitemradio").first().waitFor();
};

const SCREENS: Screen[] = [
  { name: "login", who: "anon", path: () => "/login" },
  { name: "signup-rider-errors", who: "anon", path: () => "/signup", expect: /^422 \/api\/auth\/signup$/, then: async (p) => {
    await p.getByRole("radio", { name: /Rider/ }).click();
    await p.getByRole("button", { name: "Create account" }).click();
    await p.getByText("Name is too short").waitFor();
  } },
  { name: "track-live", who: "anon", path: () => trackPath },
  { name: "track-not-found", who: "anon", path: () => "/track/LP-1001", expect: /^404 \/api\/track\// },
  { name: "customer-home", who: "customer", path: () => "/customer" },
  { name: "customer-book-errors", who: "customer", path: () => "/customer/new", then: async (p) => {
    await p.getByRole("button", { name: /Request pickup/ }).click();
    await p.getByText("Choose a pickup address from the list").waitFor();
  } },
  { name: "customer-book-suggestions", who: "customer", path: () => "/customer/new", then: async (p) => {
    await p.locator("#pickup").click();
    await p.getByRole("option", { name: /Saddar/ }).waitFor();
  } },
  { name: "customer-order-active", who: "customer", path: () => `/customer/orders/${active}` },
  { name: "customer-order-chat", who: "customer", path: () => `/customer/orders/${active}`, then: async (p, d) => {
    if (d === "mobile") await p.getByRole("radio", { name: /Chat/ }).click();
    await p.getByText("On my way").first().waitFor();
  } },
  { name: "customer-order-delivered", who: "customer", path: () => `/customer/orders/${delivered}` },
  { name: "customer-cancel-dialog", who: "customer", path: () => `/customer/orders/${pending}`, then: async (p) => {
    await p.getByRole("button", { name: "Cancel", exact: true }).click();
    await p.getByRole("dialog").waitFor();
  } },
  { name: "customer-account-menu", who: "customer", path: () => "/customer", then: openAccountMenu },
  { name: "customer-palette", who: "customer", path: () => "/customer", then: async (p, d) => {
    if (d === "mobile") await p.getByRole("button", { name: "Search" }).click();
    else await p.keyboard.press("ControlOrMeta+k");
    await p.getByRole("dialog").waitFor();
  } },
  { name: "customer-bad-order-id", who: "customer", path: () => "/customer/orders/abc", then: async (p) => {
    await p.getByText("Order not found").waitFor({ timeout: 5000 });
  } },
  { name: "rider-requests", who: "rider", path: () => "/rider" },
  { name: "rider-requests-table", who: "rider", path: () => "/rider", then: async (p) => {
    await p.getByRole("radio", { name: "Decision table" }).click();
  } },
  { name: "rider-location-picker", who: "rider", path: () => "/rider", then: async (p) => {
    await p.getByRole("button", { name: /Saddar|Near|GPS|Locating|,/ }).first().click();
    await p.getByText("Use live GPS").waitFor();
  } },
  { name: "rider-jobs", who: "rider", path: () => "/rider/jobs" },
  { name: "rider-job-active", who: "rider", path: () => `/rider/jobs/${active}` },
  { name: "rider-otp-dialog", who: "rider", path: () => `/rider/jobs/${inTransit}`, then: async (p) => {
    await p.getByRole("button", { name: "Complete delivery" }).click();
    await p.getByRole("dialog").waitFor();
  } },
  { name: "rider-earnings", who: "rider", path: () => "/rider/earnings" },
  { name: "admin-overview", who: "admin", path: () => "/admin" },
  { name: "admin-simulator", who: "admin", path: () => "/admin?simulate=1", then: async (p) => void (await p.getByRole("dialog").waitFor()) },
  { name: "admin-orders", who: "admin", path: () => "/admin/orders" },
  { name: "admin-orders-urgent-filter", who: "admin", path: () => "/admin/orders?status=OPEN&priority=URGENT" },
  { name: "admin-order-drawer", who: "admin", path: () => `/admin/orders?order=${pending}`, then: async (p) => {
    await p.getByRole("dialog").waitFor();
    await p.getByText("Assign a rider").waitFor();
  } },
  { name: "admin-riders", who: "admin", path: () => "/admin/riders" },
  { name: "admin-customers", who: "admin", path: () => "/admin/customers" },
];

const report: { device: Device; theme: string; screen: string; issues: AuditIssue[]; aaMisses: number; checked: number; errors: string[] }[] = [];

for (const device of ["desktop", "mobile"] as const) {
  for (const theme of ["light", "dark"] as const) {
    describe(`${device} · ${theme}`, () => {
      for (const s of SCREENS) {
        it(s.name, async () => {
          const as = s.who === "customer" ? customer : s.who === "rider" ? rider : s.who === "admin" ? admin : undefined;
          const ctx = await newContext(device, { colorScheme: theme, as });
          const page = await ctx.newPage();
          const errors = watchErrors(page, s.expect);
          await page.goto(s.path());
          await settle(page);
          await s.then?.(page, device);
          await page.waitForTimeout(350);
          const result = await audit(page);
          await page.screenshot({ path: join(ARTIFACTS, `${device}-${theme}-${s.name}.png`), fullPage: true });
          await ctx.close();
          report.push({ device, theme, screen: s.name, ...result, errors });
          assert.equal(result.checked > 0, true, "page rendered text");
          assert.deepEqual(result.issues, [], `${s.name} has UI issues`);
          assert.deepEqual(errors, [], `${s.name} logged errors`);
        });
      }
    });
  }
}

after(() => {
  const aa = report.reduce((n, r) => n + r.aaMisses, 0);
  const total = report.reduce((n, r) => n + r.checked, 0);
  console.log(`\n[visual-audit] ${report.length} screen renders, ${total} text elements checked; ${aa} below WCAG AA 4.5:1 (all ≥ 3:1). Screenshots: ${ARTIFACTS}`);
});
