import "server-only";
import { cookies } from "next/headers";
import { connection, NextResponse, type NextRequest } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { ZodError, type ZodType } from "zod";
import type { Role } from "@/db/schema";
import { SESSION_COOKIE, verifySession, type Session } from "@/lib/session";
import { rateLimit } from "./rate-limit";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const errors = {
  unauthorized: () => new ApiError(401, "unauthorized", "Please sign in to continue."),
  forbidden: (msg = "You don't have access to this.") => new ApiError(403, "forbidden", msg),
  notFound: (what = "Resource") => new ApiError(404, "not_found", `${what} not found.`),
  conflict: (msg: string, details?: unknown) => new ApiError(409, "conflict", msg, details),
  badRequest: (msg: string, details?: unknown) => new ApiError(400, "bad_request", msg, details),
  tooMany: () => new ApiError(429, "rate_limited", "Too many requests. Slow down a little."),
  /** A third party we depend on (maps, storage) failed. Ours still works; this one didn't. */
  upstream: (msg: string) => new ApiError(503, "upstream_unavailable", msg),
};

type Ctx<P> = { req: NextRequest; params: P; session: Session };
type Options = { roles?: Role[]; public?: boolean; limit?: number };

export async function getSession() {
  const jar = await cookies();
  return verifySession(jar.get(SESSION_COOKIE)?.value);
}

/**
 * Client address for rate limiting. Prefer the proxy-set x-real-ip; otherwise take the
 * right-most x-forwarded-for entry, which is the one appended by our own proxy
 * (the left-most entries are whatever the client chose to send).
 */
export function clientKey(req: Pick<NextRequest, "headers">) {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const hops = req.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return hops?.at(-1) || "local";
}

/** Route ids are Postgres `serial` integers; anything else is a 404, never a DB error. */
export function parseId(raw: string | undefined, what = "Order") {
  if (!raw || !/^\d{1,10}$/.test(raw)) throw errors.notFound(what);
  const id = Number(raw);
  if (id < 1 || id > 2_147_483_647) throw errors.notFound(what);
  return id;
}

/** Secure cookies only over HTTPS, so a production build is still testable over plain-HTTP LAN on a phone. */
export function isHttps(req: Pick<NextRequest, "headers" | "nextUrl">) {
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.nextUrl.protocol.replace(":", "");
  return proto === "https";
}

/**
 * Wraps a route handler with: rate limiting, authentication, role authorization,
 * and uniform JSON error responses. Every API route goes through this.
 */
export function handler<P = Record<string, string>>(
  opts: Options,
  fn: (ctx: Ctx<P>) => Promise<unknown>,
) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      // API responses are always per-request: never prerender or cache them at build time.
      await connection();
      if (!rateLimit(`${clientKey(req)}:${req.nextUrl.pathname}`, opts.limit ?? 120)) throw errors.tooMany();
      const session = await getSession();
      if (!opts.public) {
        if (!session) throw errors.unauthorized();
        if (opts.roles && !opts.roles.includes(session.role)) throw errors.forbidden();
      }
      const params = (await context?.params) ?? ({} as P);
      const result = await fn({ req, params, session: session as Session });
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      unstable_rethrow(err);
      return toErrorResponse(err);
    }
  };
}

export function toErrorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return NextResponse.json(
      {
        error: {
          code: "validation",
          message: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input",
          details: err.issues,
        },
      },
      { status: 422 },
    );
  }
  if (pgCode(err) === "42P01") console.error("[api] database schema missing: run `npm run db:setup` against DATABASE_URL.", err);
  else console.error("[api] unhandled", err);
  return NextResponse.json({ error: { code: "internal", message: "Something went wrong on our side." } }, { status: 500 });
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw errors.badRequest("Request body must be valid JSON.");
  }
  return schema.parse(json);
}

export function parseQuery<T>(req: NextRequest, schema: ZodType<T>): T {
  return schema.parse(Object.fromEntries(req.nextUrl.searchParams));
}

/** Postgres error code, possibly wrapped by drizzle as `cause`. */
function pgCode(err: unknown): string | undefined {
  for (let e = err as { code?: unknown; cause?: unknown } | undefined, i = 0; e && i < 4; e = e.cause as typeof e, i++) {
    if (typeof e.code === "string" && /^[0-9A-Z]{5}$/.test(e.code)) return e.code;
  }
}
