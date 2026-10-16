import { handler, parseBody } from "@/server/http";
import { listNotifications, markNotificationsRead } from "@/server/notifications";
import { z } from "zod";

export const GET = handler({ roles: ["customer", "rider", "admin"] }, async ({ session }) => listNotifications(session.sub));

export const POST = handler({ roles: ["customer", "rider", "admin"] }, async ({ req, session }) => {
  const { id } = await parseBody(req, z.object({ id: z.coerce.number().int().positive().optional() }));
  return markNotificationsRead(session.sub, id);
});
