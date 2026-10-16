import { cookies } from "next/headers";
import { handler } from "@/server/http";
import { SESSION_COOKIE } from "@/lib/session";

export const POST = handler({ public: true }, async () => {
  (await cookies()).delete(SESSION_COOKIE);
  return { ok: true };
});
