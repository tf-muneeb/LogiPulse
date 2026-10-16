import { errors, handler, parseBody } from "@/server/http";
import { setUserStatus } from "@/server/users";
import { userStatusZ, uuidZ } from "@/lib/validation";

export const PATCH = handler<{ id: string }>({ roles: ["admin"] }, async ({ req, params, session }) => {
  const id = uuidZ.safeParse(params.id);
  if (!id.success) throw errors.notFound("User");
  const { status } = await parseBody(req, userStatusZ);
  return setUserStatus(id.data, status, session.sub);
});
