import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";

export function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Put it in .env.local");
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  u.searchParams.delete("channel_binding");
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new Pool({ connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: true }, max: 4 });
  return { pool, db: drizzle(pool, { schema, casing: "snake_case" }) };
}

const OWN_TABLES = new Set([
  "users",
  "riders",
  "rider_documents",
  "orders",
  "messages",
  "order_events",
  "ratings",
  "device_tokens",
  "notifications",
  "idempotency_keys",
  "settings",
]);

/**
 * Refuses to touch a database that holds another application's tables. Seeding truncates
 * `orders`, `messages` and `order_events`, names that other apps use too.
 */
export async function assertLogiPulseDatabase(pool: Pool, opts: { needSchema?: boolean } = {}) {
  const { rows } = await pool.query<{ t: string }>("select table_name t from information_schema.tables where table_schema = 'public'");
  const tables = rows.map((r) => r.t);
  const foreign = tables.filter((t) => !OWN_TABLES.has(t));
  if (foreign.length) {
    throw new Error(
      `This database has tables that aren't LogiPulse's (${foreign.slice(0, 6).join(", ")}${foreign.length > 6 ? ", …" : ""}). ` +
        "Point DATABASE_URL at an empty database, or clear this one first if its data is no longer needed.",
    );
  }
  if (opts.needSchema && !tables.includes("users")) throw new Error("The LogiPulse tables don't exist yet. Run `npm run db:migrate` first.");
}
