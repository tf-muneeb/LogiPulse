import { handler, parseBody, parseId } from "@/server/http";
import { listMessages, sendMessage } from "@/server/chat";
import { messageZ } from "@/lib/validation";

export const GET = handler<{ id: string }>({}, async ({ req, params, session }) => {
  const after = Number(req.nextUrl.searchParams.get("after") ?? 0);
  return listMessages(parseId(params.id), session, Number.isSafeInteger(after) && after > 0 ? after : 0);
});

export const POST = handler<{ id: string }>({ roles: ["customer", "rider"], limit: 60 }, async ({ req, params, session }) => {
  const { body } = await parseBody(req, messageZ);
  return { message: await sendMessage(parseId(params.id), session, body) };
});
