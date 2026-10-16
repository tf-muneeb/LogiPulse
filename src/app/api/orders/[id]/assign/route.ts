import { handler, parseBody, parseId } from "@/server/http";
import { acceptOrder } from "@/server/orders";
import { assignZ } from "@/lib/validation";

export const POST = handler<{ id: string }>({ roles: ["admin"] }, async ({ req, params, session }) => {
  const { riderId } = await parseBody(req, assignZ);
  await acceptOrder(parseId(params.id), riderId, { byAdmin: session.sub });
  return { ok: true };
});
