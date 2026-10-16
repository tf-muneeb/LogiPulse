import { handler, parseBody, parseId } from "@/server/http";
import { advanceOrder } from "@/server/orders";
import { advanceZ } from "@/lib/validation";

export const POST = handler<{ id: string }>({ roles: ["rider"], limit: 40 }, async ({ req, params, session }) => {
  const { to, otp } = await parseBody(req, advanceZ);
  const o = await advanceOrder(parseId(params.id), session.sub, to, otp);
  return { ok: true, status: o.status, version: o.version };
});
