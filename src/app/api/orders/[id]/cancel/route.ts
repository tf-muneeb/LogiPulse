import { handler, parseBody, parseId } from "@/server/http";
import { cancelOrder } from "@/server/orders";
import { cancelZ } from "@/lib/validation";

export const POST = handler<{ id: string }>({ roles: ["customer", "admin"] }, async ({ req, params, session }) => {
  const { reason } = await parseBody(req, cancelZ);
  await cancelOrder(parseId(params.id), session, reason);
  return { ok: true };
});
