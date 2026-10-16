import { handler } from "@/server/http";
import { sendTestNotification } from "@/server/notifications";

/** Proves the push path end to end for the signed-in person's own devices. */
export const POST = handler({ roles: ["customer", "rider", "admin"], limit: 10 }, async ({ session }) => sendTestNotification(session.sub));
