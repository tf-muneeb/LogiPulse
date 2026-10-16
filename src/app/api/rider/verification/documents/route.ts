import { handler, parseBody } from "@/server/http";
import { putDocument, removeDocument } from "@/server/verification";
import { documentKindZ, documentUploadZ } from "@/lib/validation";

// Uploads carry an image, so they get a tighter limit than an ordinary write.
export const PUT = handler({ roles: ["rider"], limit: 40 }, async ({ req, session }) => {
  const { kind, dataUrl } = await parseBody(req, documentUploadZ);
  return { verification: await putDocument(session.sub, kind, dataUrl) };
});

export const DELETE = handler({ roles: ["rider"], limit: 40 }, async ({ req, session }) => {
  const kind = documentKindZ.parse(req.nextUrl.searchParams.get("kind"));
  return { verification: await removeDocument(session.sub, kind) };
});
