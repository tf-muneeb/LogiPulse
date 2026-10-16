import { cookies } from "next/headers";
import { handler, isHttps, parseBody } from "@/server/http";
import { authenticate, homeAfterSignIn } from "@/server/users";
import { loginZ } from "@/lib/validation";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";

export const POST = handler({ public: true, limit: 20 }, async ({ req }) => {
  const { email, password } = await parseBody(req, loginZ);
  const u = await authenticate(email, password);
  const token = await signSession({ sub: u.id, role: u.role, name: u.name });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(isHttps(req)));
  return { user: { id: u.id, name: u.name, role: u.role }, redirect: await homeAfterSignIn(u) };
});
