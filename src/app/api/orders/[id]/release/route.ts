import { handler, parseId } from "@/server/http";
import { releaseOrder } from "@/server/orders";

export const POST = handler<{ id: string }>({ roles: ["rider"] }, async ({ params, session }) => {
  await releaseOrder(parseId(params.id), session.sub);
  return { ok: true };
});
