import { handler } from "@/server/http";
import { unreadCounts } from "@/server/chat";

export const GET = handler({ roles: ["customer", "rider"] }, async ({ session }) => ({ counts: await unreadCounts(session) }));
