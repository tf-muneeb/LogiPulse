import { handler, parseId } from "@/server/http";
import { announceArrival } from "@/server/orders";

/** Rider tells the customer they've reached the current stop. No status change. */
export const POST = handler<{ id: string }>({ roles: ["rider"], limit: 30 }, async ({ params, session }) =>
  announceArrival(parseId(params.id), session.sub),
);
