import { z } from "zod";
import { handler, parseQuery } from "@/server/http";
import { reverseGeocode } from "@/server/google";

const q = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

export const GET = handler({ limit: 60 }, async ({ req }) => ({ place: await reverseGeocode(parseQuery(req, q)) }));
