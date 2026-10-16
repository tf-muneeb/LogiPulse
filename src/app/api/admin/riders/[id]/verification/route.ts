import { errors, handler, parseBody } from "@/server/http";
import { reviewVerification, riderApplication } from "@/server/verification";
import { uuidZ, verificationReviewZ } from "@/lib/validation";

function riderId(raw: string) {
  const id = uuidZ.safeParse(raw);
  if (!id.success) throw errors.notFound("Rider");
  return id.data;
}

export const GET = handler<{ id: string }>({ roles: ["admin"] }, async ({ params }) => riderApplication(riderId(params.id)));

export const PATCH = handler<{ id: string }>({ roles: ["admin"] }, async ({ req, params, session }) => {
  const { status, note } = await parseBody(req, verificationReviewZ);
  return reviewVerification(riderId(params.id), status, note, session.sub);
});
