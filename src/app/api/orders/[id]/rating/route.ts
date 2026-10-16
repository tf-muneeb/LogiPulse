import { handler, parseBody, parseId } from "@/server/http";
import { getRating, rateOrder } from "@/server/ratings";
import { ratingZ } from "@/lib/validation";

export const GET = handler<{ id: string }>({ roles: ["customer"] }, async ({ params, session }) => ({
  rating: await getRating(parseId(params.id), session.sub),
}));

export const POST = handler<{ id: string }>({ roles: ["customer"], limit: 30 }, async ({ req, params, session }) => {
  const id = parseId(params.id);
  const { stars, comment } = await parseBody(req, ratingZ);
  return { rating: await rateOrder(id, session, stars, comment) };
});
