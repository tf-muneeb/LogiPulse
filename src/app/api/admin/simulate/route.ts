import { handler, parseBody } from "@/server/http";
import { simulatePeak } from "@/server/simulator";
import { simulateZ } from "@/lib/validation";

export const POST = handler({ roles: ["admin"], limit: 10 }, async ({ req }) => {
  const { count, mix, area } = await parseBody(req, simulateZ);
  return simulatePeak(count, mix, area);
});
