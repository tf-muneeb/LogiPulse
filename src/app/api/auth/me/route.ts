import { cookies } from "next/headers";
import { ApiError, handler } from "@/server/http";
import { getMe } from "@/server/users";
import { SESSION_COOKIE } from "@/lib/session";

export const GET = handler({}, async ({ session }) => {
  try {
    return { user: await getMe(session.sub) };
  } catch (err) {
    // The cookie is validly signed but its account is gone (e.g. after a re-seed).
    // Drop it, otherwise the proxy keeps bouncing /login back to the dashboard forever.
    if (err instanceof ApiError && err.status === 401) (await cookies()).delete(SESSION_COOKIE);
    throw err;
  }
});
