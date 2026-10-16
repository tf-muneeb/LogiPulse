import { NextResponse, type NextRequest } from "next/server";
import { HOME_BY_ROLE, SESSION_COOKIE, verifySession } from "@/lib/session";
import type { Role } from "@/db/schema";

const AREA_ROLE: Record<string, Role> = { "/customer": "customer", "/rider": "rider", "/admin": "admin" };

/**
 * Role guard at the edge of the app. Each dashboard is only reachable by its role;
 * signed-in users skip the login screen. API handlers re-check authorization themselves.
 */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/" || pathname === "/login" || pathname === "/signup") {
    if (session) return NextResponse.redirect(new URL(HOME_BY_ROLE[session.role], req.url));
    return NextResponse.next();
  }

  const area = Object.keys(AREA_ROLE).find((p) => pathname === p || pathname.startsWith(p + "/"));
  if (area) {
    if (!session) {
      const url = new URL("/login", req.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    if (session.role !== AREA_ROLE[area]) return NextResponse.redirect(new URL(HOME_BY_ROLE[session.role], req.url));
  }
  return NextResponse.next();
}

// Router prefetches skip the guard (as the Next docs recommend): redirecting them makes the router
// fetch e.g. the /login segment from /rider, which 404s. Real navigations are always guarded, and
// prefetched shells hold no user data (everything personal loads through authorized APIs).
// The matcher has to be a literal: Next reads it at build time.
export const config = {
  matcher: [
    { source: "/", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] },
    { source: "/login", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] },
    { source: "/signup", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] },
    { source: "/customer/:path*", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] },
    { source: "/rider/:path*", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] },
    { source: "/admin/:path*", missing: [{ type: "header", key: "next-router-prefetch" }, { type: "header", key: "purpose", value: "prefetch" }] },
  ],
};
