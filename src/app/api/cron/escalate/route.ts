import { NextResponse, type NextRequest } from "next/server";
import { runEscalation } from "@/server/orders";

/** Vercel Cron target. Also runs opportunistically on reads, so it works without cron. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: { code: "unauthorized", message: "Bad cron secret" } }, { status: 401 });
  }
  const escalated = await runEscalation(true);
  return NextResponse.json({ ok: true, escalated });
}
