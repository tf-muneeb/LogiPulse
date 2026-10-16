import { handler } from "@/server/http";
import { submitForReview } from "@/server/verification";

export const POST = handler({ roles: ["rider"], limit: 20 }, async ({ session }) => ({
  verification: await submitForReview(session.sub),
}));
