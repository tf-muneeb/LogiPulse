import { handler, parseBody } from "@/server/http";
import { setRiderOnline } from "@/server/users";
import { onlineZ } from "@/lib/validation";

export const PUT = handler({ roles: ["rider"] }, async ({ req, session }) => {
  const { isOnline } = await parseBody(req, onlineZ);
  await setRiderOnline(session.sub, isOnline);
  return { ok: true, isOnline };
});
