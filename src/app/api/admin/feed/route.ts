import { handler } from "@/server/http";
import { activityFeed } from "@/server/stats";

export const GET = handler({ roles: ["admin"] }, async () => ({ items: await activityFeed(40) }));
