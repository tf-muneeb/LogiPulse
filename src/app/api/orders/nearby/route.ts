import { handler, parseQuery } from "@/server/http";
import { findNearby, runEscalation } from "@/server/orders";
import { setRiderLocation } from "@/server/users";
import { nearbyZ } from "@/lib/validation";

export const GET = handler({ roles: ["rider", "admin"] }, async ({ req, session }) => {
  const q = parseQuery(req, nearbyZ);
  await runEscalation();
  // The rider's search position doubles as their last known location.
  if (session.role === "rider") setRiderLocation(session.sub, q.lat, q.lng).catch((e) => console.error("[location]", e));
  const items = await findNearby({ lat: q.lat, lng: q.lng, radiusKm: q.radius, priority: q.priority, sort: q.sort, limit: q.limit });
  return { items, origin: { lat: q.lat, lng: q.lng }, radiusKm: q.radius, sort: q.sort };
});
