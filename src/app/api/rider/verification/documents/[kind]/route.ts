import { fetchDocument } from "@/server/cloudinary";
import { handler } from "@/server/http";
import { findDocument } from "@/server/verification";
import { documentKindZ } from "@/lib/validation";

/**
 * Streams the driver's own document. The image lives in Cloudinary as a private asset; this
 * route is the only way into it, and it answers for the signed-in owner alone.
 */
export const GET = handler<{ kind: string }>({ roles: ["rider"], limit: 120 }, async ({ params, session }) => {
  const kind = documentKindZ.parse(params.kind);
  const doc = await findDocument(session.sub, kind);
  const file = await fetchDocument(doc.publicId, doc.format, { width: 1400 });
  return new Response(new Uint8Array(file.body), {
    headers: { "content-type": file.contentType, "cache-control": "private, max-age=60", "content-disposition": `inline; filename="${kind}.${doc.format}"` },
  });
});
