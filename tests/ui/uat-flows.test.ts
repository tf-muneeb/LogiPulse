/**
 * User acceptance: complete journeys driven through the real UI, with each person in their own
 * browser. Live updates must arrive over the event stream (no reloads).
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import type { Page } from "playwright";
import { createOrder, login, newUser, onlineRider, pool, sql } from "../integration/helpers";
import { closeBrowsers, newContext, settle, watchErrors } from "./support";

after(async () => {
  await closeBrowsers();
  await pool.end();
});

const orderIdFrom = (page: Page) => Number(new URL(page.url()).pathname.split("/").pop());

describe("parcel delivery, end to end", () => {
  it("customer books → rider accepts → chat → pickup → delivery with code → shared tracking → operations sees it", async () => {
    const customer = await newUser("customer");
    const rider = await newUser("rider");
    const admin = await login("admin@logipulse.pk");

    const cctx = await newContext("desktop", { as: customer, permissions: ["clipboard-read", "clipboard-write"] });
    await cctx.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined }));
    const cp = await cctx.newPage();
    const cErrors = watchErrors(cp);
    const rctx = await newContext("desktop", { as: rider });
    const rp = await rctx.newPage();
    const rErrors = watchErrors(rp, /^400 \/api\/orders\/\d+\/status$/); // the deliberate wrong code in step 6

    // 1. Customer books an urgent parcel with the form.
    await cp.goto("/customer/new");
    await settle(cp);
    await cp.locator("#pickup").click();
    await cp.getByRole("option", { name: /^Saddar/ }).click();
    await cp.locator("#drop").click();
    await cp.getByRole("option", { name: /^Clifton Block 5/ }).click();
    await cp.getByRole("button", { name: "It's me" }).click();
    await cp.getByRole("radio", { name: /Urgent/ }).click();
    await cp.getByRole("button", { name: /Request pickup · Rs/ }).waitFor();
    await cp.getByRole("button", { name: /Request pickup/ }).click();
    await cp.waitForURL(/\/customer\/orders\/\d+$/);
    const id = orderIdFrom(cp);
    await cp.getByText("Finding a nearby rider").first().waitFor();
    const [row] = await sql<{ priority: string; status: string }>("select priority, status from orders where id = $1", [id]);
    assert.deepEqual(row, { priority: "URGENT", status: "PENDING" });

    // 2. Rider goes online, finds it on the board and accepts.
    await rp.goto("/rider");
    await settle(rp);
    await rp.getByRole("switch", { name: "Online status" }).click();
    await rp.getByText("You're online").waitFor();
    const card = rp.locator(`#req-${id}`);
    await card.waitFor({ timeout: 10_000 });
    await card.getByText("Urgent").first().waitFor();
    await card.getByRole("button", { name: "Accept" }).click();
    await rp.waitForURL(new RegExp(`/rider/jobs/${id}$`));

    // 3. The customer sees the rider without reloading.
    await cp.getByText("Your rider").waitFor({ timeout: 8000 });
    await cp.getByText("Test rider").first().waitFor();

    // 4. Chat both ways, live.
    await cp.getByLabel("Message").fill("Gate 2, ask the guard");
    await cp.getByLabel("Message").press("Enter");
    await rp.getByText("Gate 2, ask the guard").waitFor({ timeout: 8000 });
    await rp.getByRole("button", { name: "On my way to pickup" }).click();
    await cp.getByText("On my way to pickup").waitFor({ timeout: 8000 });

    // 5. Pickup and transit, reflected on the customer's timeline.
    await rp.getByRole("button", { name: "Confirm pickup" }).click();
    await rp.getByRole("button", { name: "Start delivery" }).waitFor();
    await rp.getByRole("button", { name: "Start delivery" }).click();
    await rp.getByRole("button", { name: "Complete delivery" }).waitFor();
    await cp.getByText(/Arriving|On the way to drop-off/).first().waitFor({ timeout: 8000 });

    // 6. Wrong code is refused inline; the recipient's code completes it.
    const code = (await cp.getByRole("button", { name: "Copy delivery code" }).innerText()).trim();
    assert.match(code, /^\d{4}$/);
    await rp.getByRole("button", { name: "Complete delivery" }).click();
    const wrong = String((Number(code) + 1) % 10000).padStart(4, "0");
    await rp.getByLabel("Digit 1").fill(wrong);
    await rp.getByRole("button", { name: "Confirm delivery" }).click();
    await rp.getByText("That delivery code doesn't match").waitFor();
    await rp.getByLabel("Digit 1").fill(code);
    await rp.getByRole("button", { name: "Confirm delivery" }).click();
    await rp.getByText(/Delivered\. You earned/).waitFor();
    await cp.getByText(/Delivered in \d+ min/).waitFor({ timeout: 8000 });

    // 7. The share link opens for someone without an account and shows the result.
    await cp.getByRole("button", { name: "Share tracking" }).click();
    await cp.getByText("Tracking link copied").waitFor();
    const link = await cp.evaluate(() => navigator.clipboard.readText());
    assert.match(link, new RegExp(`/track/LP-${1000 + id}\\?k=`));
    const anon = await newContext("mobile");
    const ap = await anon.newPage();
    const aErrors = watchErrors(ap);
    await ap.goto(link);
    await ap.getByRole("heading", { name: "Delivered" }).waitFor();
    assert.equal(await ap.getByText(code).count(), 0, "recipient page never shows the code");

    // 8. Operations find it by code.
    const actx = await newContext("desktop", { as: admin });
    const adp = await actx.newPage();
    await adp.goto("/admin/orders");
    await settle(adp);
    await adp.getByPlaceholder("Order code, address, customer or rider").fill(`LP-${1000 + id}`);
    await adp.getByRole("cell", { name: `LP-${1000 + id}` }).first().click();
    await adp.getByRole("dialog").getByText("Delivered").first().waitFor();

    assert.deepEqual([...cErrors, ...rErrors, ...aErrors], []);
    await Promise.all([cctx.close(), rctx.close(), anon.close(), actx.close()]);
  });

  it("booking a second parcel from the form creates a second order (not a replay of the first)", async () => {
    const customer = await newUser("customer");
    const ctx = await newContext("desktop", { as: customer });
    const page = await ctx.newPage();
    const book = async (to: RegExp) => {
      await page.locator("#pickup").click();
      await page.getByRole("option", { name: /^Saddar/ }).click();
      await page.locator("#drop").click();
      await page.getByRole("option", { name: to }).click();
      await page.getByRole("button", { name: "It's me" }).click();
      await page.getByRole("button", { name: /Request pickup · Rs/ }).click();
      await page.waitForURL(/\/customer\/orders\/\d+$/);
      return orderIdFrom(page);
    };
    await page.goto("/customer/new");
    await settle(page);
    const first = await book(/^Clifton Block 5/);
    await page.locator("nav").getByRole("link", { name: "Send a parcel" }).first().click();
    await page.waitForURL(/\/customer\/new$/);
    assert.equal(await page.locator("#pickup").inputValue(), "", "form starts clean");
    const second = await book(/^Tariq Road/);
    assert.notEqual(second, first);
    const rows = await sql<{ drop_address: string }>("select drop_address from orders where customer_id = $1 order by id", [customer.id]);
    assert.deepEqual(rows.map((r) => r.drop_address), ["Clifton Block 5, Karachi", "Tariq Road, Karachi"]);
    await ctx.close();
  });

  it("customer cancels a waiting order from its page", async () => {
    const customer = await newUser("customer");
    const id = await createOrder(customer);
    const ctx = await newContext("desktop", { as: customer });
    const page = await ctx.newPage();
    await page.goto(`/customer/orders/${id}`);
    await settle(page);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByLabel("Reason").fill("Changed my plans");
    await page.getByRole("button", { name: "Cancel delivery" }).click();
    await page.getByText("Order cancelled").waitFor();
    await page.getByText("Changed my plans").waitFor();
    assert.equal((await sql<{ status: string }>("select status from orders where id = $1", [id]))[0].status, "CANCELLED");
    await ctx.close();
  });

  it("rider releases a job; it reappears for other riders live", async () => {
    const customer = await newUser("customer");
    const id = await createOrder(customer);
    const [first, second] = await Promise.all([onlineRider(), onlineRider()]);
    await first(`/api/orders/${id}/accept`, { method: "POST" });
    const c2 = await newContext("desktop", { as: second });
    const p2 = await c2.newPage();
    await p2.goto("/rider");
    await settle(p2);
    assert.equal(await p2.locator(`#req-${id}`).count(), 0);
    const c1 = await newContext("desktop", { as: first });
    const p1 = await c1.newPage();
    await p1.goto(`/rider/jobs/${id}`);
    await settle(p1);
    await p1.getByRole("button", { name: "Release job" }).click();
    await p1.getByText("Job released back to the pool").waitFor();
    await p2.locator(`#req-${id}`).waitFor({ timeout: 8000 });
    await Promise.all([c1.close(), c2.close()]);
  });

  it("two riders tap Accept at the same moment: one gets the job, the other a clear message", async () => {
    const customer = await newUser("customer");
    const id = await createOrder(customer);
    const riders = await Promise.all([onlineRider(), onlineRider()]);
    const ctxs = await Promise.all(riders.map((r) => newContext("desktop", { as: r })));
    const pages = await Promise.all(ctxs.map((c) => c.newPage()));
    await Promise.all(pages.map(async (p) => (await p.goto("/rider"), settle(p))));
    await Promise.all(pages.map((p) => p.locator(`#req-${id}`).getByRole("button", { name: "Accept" }).click()));
    await Promise.all(pages.map((p) => p.waitForTimeout(1500)));
    const won = pages.filter((p) => p.url().endsWith(`/rider/jobs/${id}`));
    assert.equal(won.length, 1);
    const lost = pages.find((p) => !p.url().endsWith(`/rider/jobs/${id}`))!;
    await lost.getByText(/already accepted|no longer available/).first().waitFor();
    await Promise.all(ctxs.map((c) => c.close()));
  });
});

describe("accounts and sessions", () => {
  it("signs up a new rider through the form and lands on the rider board", async () => {
    const ctx = await newContext("mobile");
    const page = await ctx.newPage();
    const errors = watchErrors(page, /^422 \/api\/auth\/signup$/);
    await page.goto("/signup");
    await settle(page);
    await page.getByRole("radio", { name: /Rider/ }).click();
    await page.getByLabel("Full name").fill("Uat Rider");
    await page.getByLabel("Email").fill(`uat-${Date.now()}@test.logipulse.pk`);
    await page.getByLabel("Phone").fill("123");
    await page.getByLabel("Password").fill("password123");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByText("Enter a valid phone number").waitFor();
    await page.getByLabel("Phone").fill("+92 300 1234567");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/rider$/);
    await page.getByRole("heading", { name: "Nearby requests" }).waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  it("wrong password shows an inline error; demo tiles sign in", async () => {
    const ctx = await newContext("desktop");
    const page = await ctx.newPage();
    await page.goto("/login");
    await settle(page);
    await page.getByLabel("Email").fill("customer@logipulse.pk");
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("alert").getByText("Email or password is incorrect.").waitFor();
    await page.getByRole("button", { name: /Operations/ }).click();
    await page.waitForURL(/\/admin$/);
    await ctx.close();
  });

  it("signing out and in as someone else never shows the previous person's data", async () => {
    const ctx = await newContext("desktop");
    const page = await ctx.newPage();
    await page.goto("/login");
    await page.getByRole("button", { name: /Customer/ }).click();
    await page.waitForURL(/\/customer$/);
    await page.getByText("Sana Mirza").first().waitFor();
    await page.locator("aside").getByRole("button").last().click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await page.waitForURL(/\/login$/);
    await page.getByRole("button", { name: /Rider/ }).click();
    await page.waitForURL(/\/rider$/);
    await page.getByText("Kamran Ali").first().waitFor();
    await page.waitForTimeout(800);
    assert.equal(await page.getByText("Sana Mirza").count(), 0);
    await ctx.close();
  });

  it("protected pages bounce to sign-in and come back afterwards", async () => {
    const ctx = await newContext("desktop");
    const page = await ctx.newPage();
    await page.goto("/customer/new");
    await page.waitForURL(/\/login\?next=%2Fcustomer%2Fnew/);
    await page.getByLabel("Email").fill("customer@logipulse.pk");
    await page.getByLabel("Password").fill("demo1234");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL(/\/customer\/new$/);
    await ctx.close();
  });

  it("a session for a deleted account (e.g. after a re-seed) lands on sign-in instead of looping", async () => {
    const u = await newUser("customer");
    await sql("delete from users where id = $1", [u.id]);
    const ctx = await newContext("desktop", { as: u });
    const page = await ctx.newPage();
    let navigations = 0;
    page.on("framenavigated", (f) => f === page.mainFrame() && navigations++);
    await page.goto("/customer");
    await page.waitForURL(/\/login/, { timeout: 10_000 });
    const settled = navigations;
    await page.waitForTimeout(2500);
    assert.equal(navigations, settled, "no redirect loop");
    await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    await ctx.close();
  });
});

describe("phone (WebKit, iPhone 13)", () => {
  it("customer navigates with the tab bar, switches theme from the account menu, nothing scrolls sideways", async () => {
    const customer = await newUser("customer");
    await createOrder(customer);
    const ctx = await newContext("mobile", { as: customer, colorScheme: "light" });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto("/customer");
    await settle(page);
    const tabbar = page.locator("nav.fixed");
    await tabbar.getByRole("link", { name: "Send a parcel" }).click();
    await page.waitForURL(/\/customer\/new$/);
    await page.getByRole("heading", { name: "Send a parcel" }).waitFor();
    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    await page.reload();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "dark");
    await tabbar.getByRole("link", { name: "Deliveries" }).click();
    await page.waitForURL(/\/customer$/);
    await settle(page);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    const box = await tabbar.boundingBox();
    assert.ok(box && box.y + box.height <= 844 + 1, "tab bar sits on screen");
    assert.deepEqual(errors, []);
    await ctx.close();
  });
});
