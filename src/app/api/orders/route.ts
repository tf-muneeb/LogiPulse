import { handler, parseBody, parseQuery } from "@/server/http";
import { createOrder, listAllOrders, listCustomerOrders, listRiderJobs, runEscalation } from "@/server/orders";
import { adminOrdersZ, createOrderZ } from "@/lib/validation";

export const GET = handler({}, async ({ req, session }) => {
  if (session.role === "customer") return { items: await listCustomerOrders(session.sub) };
  if (session.role === "rider") return { items: await listRiderJobs(session.sub) };
  // Opportunistic: never let a failed escalation pass become an unhandled rejection.
  runEscalation().catch((e) => console.error("[escalation]", e));
  return listAllOrders(parseQuery(req, adminOrdersZ));
});

export const POST = handler({ roles: ["customer"], limit: 30 }, async ({ req, session }) => {
  const input = await parseBody(req, createOrderZ);
  const key = req.headers.get("idempotency-key")?.slice(0, 80) || undefined;
  return createOrder(session.sub, input, key);
});
