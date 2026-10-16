import { handler } from "@/server/http";
import { riderRatings } from "@/server/ratings";
import { riderEarnings } from "@/server/stats";

export const GET = handler({ roles: ["rider"] }, async ({ session }) => {
  const [earnings, ratings] = await Promise.all([riderEarnings(session.sub), riderRatings(session.sub)]);
  return { earnings, ratings };
});
