/**
 * End-to-end smoke test against a running server: npm run e2e (BASE_URL defaults to localhost:3000).
 * Walks one order through the whole lifecycle across all three roles and checks the edge cases.
 */
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let failures = 0;

function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? `  (${extra})` : ""}`);
  if (!ok) failures++;
}

async function login(email: string) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "demo1234" }) });
  const cookie = r.headers.get("set-cookie")?.split(";")[0] ?? "";
  check(`login ${email}`, r.ok && !!cookie);
  return (path: string, init: { method?: string; json?: unknown; headers?: Record<string, string> } = {}) =>
    fetch(`${BASE}${path}`, {
      method: init.method ?? "GET",
      headers: { cookie, "content-type": "application/json", ...init.headers },
      body: init.json ? JSON.stringify(init.json) : undefined,
    }).then(async (res) => ({ status: res.status, body: await res.json().catch(() => null) }));
}

async function main() {
  const customer = await login("customer@logipulse.pk");
  const rider1 = await login("rider@logipulse.pk");
  const rider2 = await login("rider2@logipulse.pk");
  const admin = await login("admin@logipulse.pk");

  const anon = await fetch(`${BASE}/api/orders`);
  check("unauthenticated request is rejected", anon.status === 401);
  check("customer cannot read admin overview", (await customer("/api/admin/overview")).status === 403);

  const payload = {
    pickup: { address: "Saddar, Karachi", lat: 24.8556, lng: 67.0236 },
    drop: { address: "Clifton Block 5, Karachi", lat: 24.8138, lng: 67.03 },
    packageSize: "S",
    weightKg: 1.2,
    recipientName: "Test Recipient",
    recipientPhone: "+92 300 1234567",
    priority: "URGENT",
  };
  const key = `e2e-${Date.now()}`;
  const created = await customer("/api/orders", { method: "POST", json: payload, headers: { "idempotency-key": key } });
  check("customer creates urgent order", created.status === 200 && !!created.body?.id, created.body?.code);
  const replay = await customer("/api/orders", { method: "POST", json: payload, headers: { "idempotency-key": key } });
  check("same idempotency key does not double-book", replay.body?.id === created.body?.id && replay.body?.replayed === true);
  const id = created.body.id as number;

  const bad = await customer("/api/orders", { method: "POST", json: { ...payload, weightKg: 999 } });
  check("invalid input returns 422", bad.status === 422);

  await rider1("/api/rider/online", { method: "PUT", json: { isOnline: true } });
  await rider1("/api/rider/location", { method: "PUT", json: { lat: 24.8556, lng: 67.0236 } });
  const near = await rider1("/api/orders/nearby?lat=24.8556&lng=67.0236&radius=5&sort=smart");
  check("order shows in nearby feed", near.body?.items?.some((o: { id: number }) => o.id === id));
  check("rider never sees the delivery OTP", near.body?.items?.every((o: { otp: unknown }) => o.otp === null));

  const pr = await admin(`/api/orders/${id}/priority`, { method: "PATCH", json: { priority: "HIGH" } });
  check("admin can change priority", pr.status === 200);

  await rider2("/api/rider/online", { method: "PUT", json: { isOnline: true } });
  const [a, b] = await Promise.all([rider1(`/api/orders/${id}/accept`, { method: "POST" }), rider2(`/api/orders/${id}/accept`, { method: "POST" })]);
  const statuses = [a.status, b.status].sort();
  check("two riders racing: exactly one wins, other gets 409", statuses[0] === 200 && statuses[1] === 409, statuses.join(","));
  const winner = a.status === 200 ? rider1 : rider2;
  const loser = a.status === 200 ? rider2 : rider1;

  check("losing rider cannot advance the order", (await loser(`/api/orders/${id}/status`, { method: "POST", json: { to: "PICKED_UP" } })).status >= 403);
  check("cannot skip straight to delivered", (await winner(`/api/orders/${id}/status`, { method: "POST", json: { to: "DELIVERED", otp: "0000" } })).status === 409);

  const msg = await customer(`/api/orders/${id}/messages`, { method: "POST", json: { body: "Gate 2 please" } });
  check("customer can message assigned rider", msg.status === 200);
  const thread = await winner(`/api/orders/${id}/messages`);
  check("rider receives the message", thread.body?.items?.some((m: { body: string }) => m.body === "Gate 2 please"));

  check("picked up", (await winner(`/api/orders/${id}/status`, { method: "POST", json: { to: "PICKED_UP" } })).status === 200);
  check("in transit", (await winner(`/api/orders/${id}/status`, { method: "POST", json: { to: "IN_TRANSIT" } })).status === 200);
  check("customer cannot cancel once in transit", (await customer(`/api/orders/${id}/cancel`, { method: "POST", json: {} })).status === 409);

  const otp = (await customer(`/api/orders/${id}`)).body?.order?.otp as string;
  check("customer can see the OTP", /^\d{4}$/.test(otp ?? ""));
  const wrong = otp === "0000" ? "1111" : "0000";
  check("wrong OTP is rejected", (await winner(`/api/orders/${id}/status`, { method: "POST", json: { to: "DELIVERED", otp: wrong } })).status >= 400);
  check("correct OTP delivers", (await winner(`/api/orders/${id}/status`, { method: "POST", json: { to: "DELIVERED", otp } })).status === 200);

  const trackingKey = (await customer(`/api/orders/${id}`)).body?.order?.trackingKey as string;
  const pub = await fetch(`${BASE}/api/track/LP-${1000 + id}?k=${encodeURIComponent(trackingKey)}`).then((r) => r.json());
  check("public tracking shows delivered, hides OTP", pub.status === "DELIVERED" && !("otp" in pub));
  check("public tracking needs the signed link", (await fetch(`${BASE}/api/track/LP-${1000 + id}`)).status === 404);

  const sim = await admin("/api/admin/simulate", { method: "POST", json: { count: 5, mix: { NORMAL: 1, HIGH: 1, URGENT: 1 } } });
  check("peak simulator creates orders", sim.body?.created === 5);
  const ov = await admin("/api/admin/overview");
  check("overview has live priority counters", typeof ov.body?.priorityPending?.URGENT === "number");

  console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
