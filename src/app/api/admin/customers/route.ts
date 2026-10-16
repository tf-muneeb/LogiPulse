import { handler } from "@/server/http";
import { customersWithLoad } from "@/server/stats";

export const GET = handler({ roles: ["admin"] }, async () => ({ items: await customersWithLoad() }));
