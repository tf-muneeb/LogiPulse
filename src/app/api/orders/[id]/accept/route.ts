import { handler, parseId } from "@/server/http";
import { acceptOrder } from "@/server/orders";

export const POST = handler<{ id: string }>({ roles: ["rider"], limit: 40 }, async ({ params, session }) => {
  const o = await acceptOrder(parseId(params.id), session.sub);
  return { ok: true, status: o.status, version: o.version };
});
