import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { handler } from "@/server/http";
import { bus } from "@/server/events";

export const GET = handler({ public: true }, async () => {
  const t = Date.now();
  // Touch a real table: a reachable but un-migrated database must not report healthy.
  const { rows } = await db.execute<{ ok: boolean }>(sql`select to_regclass('public.users') is not null and to_regclass('public.orders') is not null as ok`);
  if (!rows[0]?.ok) {
    return NextResponse.json({ ok: false, error: "Database schema missing. Run `npm run db:setup`." }, { status: 503 });
  }
  return { ok: true, dbMs: Date.now() - t, liveConnections: bus.size };
});
