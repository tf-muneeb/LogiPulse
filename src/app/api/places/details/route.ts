import { z } from "zod";
import { handler, parseQuery } from "@/server/http";
import { placeDetails } from "@/server/google";

const q = z.object({ id: z.string().min(5).max(300), session: z.string().max(64).optional() });

export const GET = handler({ limit: 60 }, async ({ req }) => {
  const p = parseQuery(req, q);
  return { place: await placeDetails(p.id, p.session) };
});
