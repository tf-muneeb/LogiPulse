import { handler } from "@/server/http";
import { getVerification } from "@/server/verification";

export const GET = handler({ roles: ["rider"] }, async ({ session }) => ({ verification: await getVerification(session.sub) }));
