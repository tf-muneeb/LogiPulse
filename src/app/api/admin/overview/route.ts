import { handler } from "@/server/http";
import { runEscalation } from "@/server/orders";
import { adminOverview } from "@/server/stats";

export const GET = handler({ roles: ["admin"] }, async () => {
  await runEscalation();
  return adminOverview();
});
