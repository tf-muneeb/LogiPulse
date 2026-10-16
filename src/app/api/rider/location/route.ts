import { handler, parseBody } from "@/server/http";
import { setRiderLocation } from "@/server/users";
import { locationZ } from "@/lib/validation";

export const PUT = handler({ roles: ["rider"], limit: 120 }, async ({ req, session }) => {
  const { lat, lng } = await parseBody(req, locationZ);
  await setRiderLocation(session.sub, lat, lng);
  return { ok: true };
});
