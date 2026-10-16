import { fetchDocument } from "@/server/cloudinary";
import { errors, handler } from "@/server/http";
import { findDocument } from "@/server/verification";
import { documentKindZ, uuidZ } from "@/lib/validation";

/** The same private document, for operations. Admin-only; no other role reaches this path. */
export const GET = handler<{ id: string; kind: string }>({ roles: ["admin"], limit: 240 }, async ({ params }) => {
  const id = uuidZ.safeParse(params.id);
  if (!id.success) throw errors.notFound("Rider");
  const kind = documentKindZ.parse(params.kind);
  const doc = await findDocument(id.data, kind);
  const file = await fetchDocument(doc.publicId, doc.format, { width: 1600 });
  return new Response(new Uint8Array(file.body), {
    headers: { "content-type": file.contentType, "cache-control": "private, max-age=60" },
  });
});
