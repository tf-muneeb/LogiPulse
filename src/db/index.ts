import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// SSL is configured explicitly below; node-postgres does not support channel_binding.
function stripSslParams(url: string) {
  const u = new URL(url);
  u.searchParams.delete("sslmode");
  u.searchParams.delete("channel_binding");
  return u.toString();
}

function createPool() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  return new Pool({
    // channel_binding is not supported by node-postgres; Neon accepts the connection without it.
    connectionString: stripSslParams(url),
    ssl: isLocal ? false : { rejectUnauthorized: true },
    // Small per-instance pool: Neon's pooler (PgBouncer) multiplexes thousands of clients behind it.
    max: Number(process.env.DB_POOL_MAX ?? 8),
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 8_000,
  });
}

// Reuse one pool per server instance (and across hot reloads in dev).
const globalForDb = globalThis as unknown as { __lpPool?: Pool };
export const pool = globalForDb.__lpPool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.__lpPool = pool;

export const db = drizzle(pool, { schema, casing: "snake_case" });
export type DB = typeof db;
export { schema };
