/**
 * Integration test helpers: talk to a running server over HTTP (BASE_URL) and to its
 * database directly (DATABASE_URL) for setup and verification.
 *
 *   BASE_URL=http://localhost:3000 DATABASE_URL=... npm run test:integration
 *
 * Tests create their own users and orders, so they need a disposable, seeded database.
 * Never point them at a database you care about.
 */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";

export const BASE = process.env.BASE_URL ?? "http://localhost:3000";
export const PASSWORD = "demo1234";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL must point at the test server's (disposable) database");
const url = new URL(process.env.DATABASE_URL);
url.searchParams.delete("sslmode");
url.searchParams.delete("channel_binding");
export const pool = new Pool({
  connectionString: url.toString(),
  ssl: /localhost|127\.0\.0\.1/.test(url.host) ? false : { rejectUnauthorized: true },
  max: 4,
});
export const sql = async <T = Record<string, unknown>>(q: string, params: unknown[] = []) => (await pool.query(q, params)).rows as T[];

// Every simulated client gets its own address, so per-IP rate limits don't bleed between tests.
const run = Math.floor(Math.random() * 200) + 20;
let seq = 0;
export const freshIp = () => {
  seq++;
  return `10.${run}.${(seq >> 8) & 255}.${seq & 255}`;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Res<T = any> = { status: number; body: T; headers: Headers };
type Init = { method?: string; json?: unknown; body?: string; headers?: Record<string, string> };

export async function request(path: string, init: Init & { cookie?: string; ip?: string } = {}): Promise<Res> {
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? (init.json !== undefined || init.body !== undefined ? "POST" : "GET"),
    redirect: "manual",
    headers: {
      ...(init.json !== undefined ? { "content-type": "application/json" } : {}),
      ...(init.cookie ? { cookie: init.cookie } : {}),
      "x-real-ip": init.ip ?? freshIp(),
      ...init.headers,
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, body, headers: res.headers };
}

export type Client = ((path: string, init?: Init) => Promise<Res>) & { cookie: string; ip: string; id: string; email: string };

function client(cookie: string, id: string, email: string): Client {
  const ip = freshIp();
  const c = ((path: string, init: Init = {}) => request(path, { ...init, cookie, ip })) as Client;
  c.cookie = cookie;
  c.ip = ip;
  c.id = id;
  c.email = email;
  return c;
}

export const cookieFrom = (h: Headers) => h.get("set-cookie")?.split(";")[0] ?? "";

export async function login(email: string, password = PASSWORD): Promise<Client> {
  const r = await request("/api/auth/login", { json: { email, password } });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.body)}`);
  return client(cookieFrom(r.headers), r.body.user.id, email);
}

/** A brand-new account, so tests never depend on (or disturb) seeded users' state. */
export async function newUser(role: "customer" | "rider", extra: Record<string, unknown> = {}): Promise<Client> {
  const email = `t-${role}-${randomUUID().slice(0, 8)}@test.logipulse.pk`;
  const r = await request("/api/auth/signup", {
    json: { name: `Test ${role}`, email, password: PASSWORD, phone: "+92 300 5550101", role, ...(role === "rider" ? { vehicle: "bike", plate: "TST-1" } : {}), ...extra },
  });
  if (r.status !== 200) throw new Error(`signup failed: ${r.status} ${JSON.stringify(r.body)}`);
  return client(cookieFrom(r.headers), r.body.user.id, email);
}

export const SADDAR = { address: "Saddar, Karachi", lat: 24.8556, lng: 67.0236 };
export const CLIFTON = { address: "Clifton Block 5, Karachi", lat: 24.8138, lng: 67.03 };

export const orderPayload = (o: Record<string, unknown> = {}) => ({
  pickup: SADDAR,
  drop: CLIFTON,
  packageSize: "S",
  weightKg: 1.2,
  recipientName: "Test Recipient",
  recipientPhone: "+92 300 1234567",
  priority: "NORMAL",
  ...o,
});

export async function createOrder(customer: Client, o: Record<string, unknown> = {}): Promise<number> {
  const r = await customer("/api/orders", { json: orderPayload(o) });
  if (r.status !== 200) throw new Error(`create order failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.id;
}

/**
 * Approves a driver straight in the database. Tests about the delivery lifecycle shouldn't
 * have to walk the whole onboarding flow first; the onboarding rules have their own suite.
 */
export async function approveRider(id: string) {
  await sql(
    `update riders set verification_status = 'verified', verification_submitted_at = now(), verification_reviewed_at = now(),
       legal_name = 'Test Driver', cnic_number = '42101-1234567-8', license_number = 'KHI-DL-1',
       license_expiry = (now() + interval '2 years')::date, vehicle_make = 'Honda', vehicle_model = 'CD 70',
       vehicle_color = 'Red', vehicle_year = 2021, profile_updated_at = now()
     where user_id = $1`,
    [id],
  );
}

export async function onlineRider(): Promise<Client> {
  const r = await newUser("rider");
  // A rider can only go online once operations has approved them; that is the product rule
  // under test elsewhere, so here it is simply satisfied.
  await approveRider(r.id);
  const on = await r("/api/rider/online", { method: "PUT", json: { isOnline: true } });
  if (on.status !== 200) throw new Error(`could not go online: ${on.status} ${JSON.stringify(on.body)}`);
  await r("/api/rider/location", { method: "PUT", json: { lat: SADDAR.lat, lng: SADDAR.lng } });
  return r;
}

export const otpOf = async (orderId: number) => (await sql<{ delivery_otp: string }>("select delivery_otp from orders where id = $1", [orderId]))[0].delivery_otp;
export const statusOf = async (orderId: number) => (await sql<{ status: string }>("select status from orders where id = $1", [orderId]))[0]?.status;

/** Takes an order from PENDING to the given status with a fresh rider. */
export async function driveTo(orderId: number, to: "ACCEPTED" | "PICKED_UP" | "IN_TRANSIT" | "DELIVERED", rider?: Client) {
  const r = rider ?? (await onlineRider());
  const steps = ["ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"] as const;
  for (const s of steps.slice(0, steps.indexOf(to) + 1)) {
    const res =
      s === "ACCEPTED"
        ? await r(`/api/orders/${orderId}/accept`, { method: "POST" })
        : await r(`/api/orders/${orderId}/status`, { json: { to: s, ...(s === "DELIVERED" ? { otp: await otpOf(orderId) } : {}) } });
    if (res.status !== 200) throw new Error(`${s} failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return r;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
