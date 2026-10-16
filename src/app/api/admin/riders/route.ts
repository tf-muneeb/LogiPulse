import { handler } from "@/server/http";
import { ridersWithLoad } from "@/server/stats";

export const GET = handler({ roles: ["admin"] }, async () => ({ items: await ridersWithLoad() }));
