import { handler, parseId } from "@/server/http";
import { getOrder } from "@/server/orders";

export const GET = handler<{ id: string }>({}, async ({ params, session }) => ({ order: await getOrder(parseId(params.id), session) }));
