import { cookies } from "next/headers";
import { handler, isHttps, parseBody } from "@/server/http";
import { homeAfterSignIn, register } from "@/server/users";
import { signupZ } from "@/lib/validation";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session";

export const POST = handler({ public: true, limit: 10 }, async ({ req }) => {
  const input = await parseBody(req, signupZ);
  const u = await register(input);
  const token = await signSession({ sub: u.id, role: u.role, name: u.name });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(isHttps(req)));
  return { user: { id: u.id, name: u.name, role: u.role }, redirect: await homeAfterSignIn(u) };
});
