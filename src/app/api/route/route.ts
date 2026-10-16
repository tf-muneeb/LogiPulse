import { z } from "zod";
import { handler, parseQuery } from "@/server/http";
import { route } from "@/server/google";

const lat = z.coerce.number().min(-90).max(90);
const lng = z.coerce.number().min(-180).max(180);
const q = z.object({ fromLat: lat, fromLng: lng, toLat: lat, toLng: lng });

export const GET = handler({ public: true, limit: 60 }, async ({ req }) => {
  const p = parseQuery(req, q);
  return { route: await route({ lat: p.fromLat, lng: p.fromLng }, { lat: p.toLat, lng: p.toLng }) };
});
