import { handler, parseBody } from "@/server/http";
import { deviceSummary, registerDevice, unregisterDevice } from "@/server/notifications";
import { deviceTokenZ } from "@/lib/validation";
import { z } from "zod";

export const GET = handler({ roles: ["customer", "rider", "admin"] }, async ({ session }) => deviceSummary(session.sub));

/** The browser posts here once it has an FCM registration token, and again when it refreshes. */
export const PUT = handler({ roles: ["customer", "rider", "admin"], limit: 60 }, async ({ req, session }) => {
  const { token, userAgent } = await parseBody(req, deviceTokenZ);
  return registerDevice(session.sub, token, userAgent);
});

export const DELETE = handler({ roles: ["customer", "rider", "admin"], limit: 60 }, async ({ req, session }) => {
  const { token } = await parseBody(req, z.object({ token: z.string().trim().min(10).max(500) }));
  return unregisterDevice(session.sub, token);
});
