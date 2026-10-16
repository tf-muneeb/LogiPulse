import { z } from "zod";
import { handler, parseQuery } from "@/server/http";
import { autocomplete } from "@/server/google";

const q = z.object({
  q: z.string().trim().min(2).max(120),
  session: z.string().max(64).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export const GET = handler({ limit: 120 }, async ({ req }) => {
  const p = parseQuery(req, q);
  const near = p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : undefined;
  return { items: await autocomplete(p.q, p.session, near) };
});
