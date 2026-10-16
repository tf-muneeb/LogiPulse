import { handler, parseBody } from "@/server/http";
import { getSurge } from "@/server/orders";
import { quoteZ } from "@/lib/validation";
import { PRIORITIES, quoteFare } from "@/lib/domain";
import { estimateMinutes, haversineKm } from "@/lib/geo";

export const POST = handler({ roles: ["customer"], limit: 90 }, async ({ req }) => {
  const q = await parseBody(req, quoteZ);
  const distanceKm = haversineKm(q.pickup, q.drop);
  const { surge, pending, onlineRiders } = await getSurge();
  const options = Object.fromEntries(
    PRIORITIES.map((p) => [p, quoteFare({ distanceKm, size: q.packageSize, priority: p, surge })]),
  );
  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    etaMin: estimateMinutes(distanceKm),
    fare: options[q.priority],
    options,
    surge,
    demand: { pending, onlineRiders },
  };
});
