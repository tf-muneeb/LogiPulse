/**
 * Load & stability check against a running server (disposable, seeded database):
 *
 *   BASE_URL=http://localhost:3000 DATABASE_URL=... npm run test:perf
 *
 * Prints p50/p95/max latency per endpoint under concurrency, page load timings, and an SSE churn
 * test (connections opened and closed in waves must all be released). Exits 1 if a budget is blown.
 */
import { chromium } from "playwright";
import { BASE, createOrder, login, newUser, onlineRider, pool, request, SADDAR, sleep } from "../integration/helpers";

const CONCURRENCY = Number(process.env.CONCURRENCY ?? 25);
const REQUESTS = Number(process.env.REQUESTS ?? 400);
const P95_BUDGET_MS = Number(process.env.P95_BUDGET_MS ?? 400);
let failed = false;

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))];

/** Every request comes from its own address, like many real users, so per-IP rate limits don't dominate. */
const asUser = (i: number) => ({ "x-real-ip": `10.200.${(i >> 8) & 255}.${i & 255}` });

async function hammer(name: string, fn: (i: number) => Promise<{ status: number }>, budget = P95_BUDGET_MS, n = REQUESTS) {
  const times: number[] = [];
  const statuses = new Map<number, number>();
  let next = 0;
  const t0 = performance.now();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < n) {
        const i = next++;
        const s = performance.now();
        const r = await fn(i);
        times.push(performance.now() - s);
        statuses.set(r.status, (statuses.get(r.status) ?? 0) + 1);
      }
    }),
  );
  const secs = (performance.now() - t0) / 1000;
  const p95 = pct(times, 95);
  const bad = [...statuses].filter(([s]) => s >= 500 || s === 0);
  const ok = p95 <= budget && bad.length === 0;
  if (!ok) failed = true;
  console.log(
    `${ok ? "PASS" : "FAIL"}  ${name.padEnd(34)} p50 ${pct(times, 50).toFixed(0).padStart(4)} ms  p95 ${p95.toFixed(0).padStart(4)} ms  max ${Math.max(...times).toFixed(0).padStart(5)} ms  ${(n / secs).toFixed(0).padStart(4)} req/s  ${[...statuses].map(([s, c]) => `${s}×${c}`).join(" ")}`,
  );
}

async function main() {
  console.log(`Load: ${REQUESTS} requests per endpoint, ${CONCURRENCY} concurrent, p95 budget ${P95_BUDGET_MS} ms\n`);
  const admin = await login("admin@logipulse.pk");
  const rider = await onlineRider();
  const customers = await Promise.all(Array.from({ length: 12 }, () => newUser("customer")));
  for (const c of customers.slice(0, 4)) await createOrder(c);

  await hammer("GET  /api/health", (i) => request("/api/health", { headers: asUser(i) }));
  await hammer("GET  /api/orders (customer)", (i) => customers[i % customers.length]("/api/orders", { headers: asUser(i) }));
  await hammer("GET  /api/orders/nearby (smart)", (i) => rider(`/api/orders/nearby?lat=${SADDAR.lat}&lng=${SADDAR.lng}&radius=10&sort=smart`, { headers: asUser(i) }));
  await hammer("GET  /api/orders?status=OPEN (admin)", (i) => admin("/api/orders?status=OPEN&page=1&pageSize=25", { headers: asUser(i) }));
  await hammer("GET  /api/admin/overview", (i) => admin("/api/admin/overview", { headers: asUser(i) }), P95_BUDGET_MS * 2);
  await hammer("POST /api/quote", (i) => customers[i % customers.length]("/api/quote", { json: { pickup: SADDAR, drop: { lat: 24.8138, lng: 67.03 }, packageSize: "S", priority: "NORMAL" }, headers: asUser(i) }));
  // Bookings are rate limited per customer (30/min) and capped at 10 waiting each: 12 customers × 8.
  await hammer(
    "POST /api/orders (booking)",
    (i) => customers[i % customers.length]("/api/orders", { json: { pickup: SADDAR, drop: { address: "Clifton", lat: 24.8138, lng: 67.03 }, packageSize: "S", weightKg: 1, recipientName: "Load Test", recipientPhone: "+92 300 1234567" }, headers: asUser(i) }),
    P95_BUDGET_MS * 2,
    customers.length * 8,
  );

  // Pages: time to first byte and to DOMContentLoaded / load, signed in.
  console.log("\nPage loads (Chromium, warm server):");
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ baseURL: BASE });
  await ctx.addCookies([{ name: "lp_session", value: admin.cookie.split("=")[1], url: BASE }]);
  for (const path of ["/login", "/admin", "/admin/orders"]) {
    const page = await ctx.newPage();
    await page.goto(path); // warm
    await page.goto(path);
    const t = await page.evaluate(() => {
      const n = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
      const fcp = performance.getEntriesByType("paint").find((e) => e.name === "first-contentful-paint")?.startTime ?? NaN;
      return { ttfb: n.responseStart, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, fcp };
    });
    const ok = t.load < 3000;
    if (!ok) failed = true;
    console.log(`${ok ? "PASS" : "FAIL"}  ${path.padEnd(16)} TTFB ${t.ttfb.toFixed(0)} ms  FCP ${t.fcp.toFixed(0)} ms  DOMContentLoaded ${t.dcl.toFixed(0)} ms  load ${t.load.toFixed(0)} ms`);
    await page.close();
  }
  await browser.close();

  // SSE churn: 4 waves of 100 connections; all must be released afterwards.
  console.log("\nLive stream churn:");
  const base = (await request("/api/health")).body.liveConnections as number;
  for (let wave = 1; wave <= 4; wave++) {
    const acs = await Promise.all(
      Array.from({ length: 100 }, async () => {
        const ac = new AbortController();
        const res = await fetch(`${BASE}/api/stream`, { headers: { cookie: customers[0].cookie }, signal: ac.signal });
        const reader = res.body!.getReader();
        await reader.read(); // first chunk = connected
        return { ac, reader };
      }),
    );
    const open = (await request("/api/health")).body.liveConnections;
    acs.forEach(({ ac }) => ac.abort());
    await sleep(800);
    const after = (await request("/api/health")).body.liveConnections;
    const ok = open >= base + 100 && after <= base;
    if (!ok) failed = true;
    console.log(`${ok ? "PASS" : "FAIL"}  wave ${wave}: ${open} open → ${after} after disconnect (baseline ${base})`);
  }

  await pool.end();
  console.log(failed ? "\nPerformance budget exceeded" : "\nAll performance checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
