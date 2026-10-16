import { handler, parseBody, parseId } from "@/server/http";
import { setPriority } from "@/server/orders";
import { priorityChangeZ } from "@/lib/validation";

export const PATCH = handler<{ id: string }>({ roles: ["admin"] }, async ({ req, params, session }) => {
  const { priority } = await parseBody(req, priorityChangeZ);
  const o = await setPriority(parseId(params.id), priority, session.sub);
  return { ok: true, priority: o.priority };
});
