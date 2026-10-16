import { handler, parseBody } from "@/server/http";
import { saveProfileDraft } from "@/server/verification";
import { driverProfileDraftZ } from "@/lib/validation";

/** Saves whatever the driver has filled in so far, so a long form survives a dropped connection. */
export const PATCH = handler({ roles: ["rider"], limit: 60 }, async ({ req, session }) => {
  const draft = await parseBody(req, driverProfileDraftZ);
  return { verification: await saveProfileDraft(session.sub, draft) };
});
