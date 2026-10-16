/**
 * Stateless signed session (JWT in an HttpOnly cookie).
 * Edge-safe: used by proxy.ts for route guards and by route handlers for authorization.
 */
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "@/db/schema";

export const SESSION_COOKIE = "lp_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 7;

export type Session = { sub: string; role: Role; name: string };

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (32+ chars)");
  return new TextEncoder().encode(s);
}

export async function signSession(session: Session) {
  return new SignJWT({ role: session.role, name: session.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(session.sub)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SEC}s`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub || typeof payload.role !== "string") return null;
    return { sub: payload.sub, role: payload.role as Role, name: String(payload.name ?? "") };
  } catch {
    return null;
  }
}

/**
 * `secure` follows the request scheme: always on behind HTTPS, off for plain-HTTP
 * (localhost or a phone on the LAN), where a Secure cookie would be silently dropped.
 */
export function sessionCookieOptions(secure: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: MAX_AGE_SEC };
}

export const HOME_BY_ROLE: Record<Role, string> = {
  customer: "/customer",
  rider: "/rider",
  admin: "/admin",
};
