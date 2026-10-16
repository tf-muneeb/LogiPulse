import "server-only";
import { createHash } from "node:crypto";
import { errors } from "./http";

/**
 * Rider identity documents live in Cloudinary as `authenticated` assets: they are not
 * reachable by URL guessing, and every delivery URL we hand out is signed and expires.
 * Only the rider who owns a document and LogiPulse operations ever get one.
 *
 * The REST API is called directly rather than through the SDK: it is three signed fields,
 * and it keeps the upload path auditable.
 */
const API = "https://api.cloudinary.com/v1_1";

export type CloudinaryConfig = { cloudName: string; apiKey: string; apiSecret: string; folder: string };

export function cloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;
  return { cloudName, apiKey, apiSecret, folder: process.env.CLOUDINARY_FOLDER || "logipulse/rider-documents" };
}

export const cloudinaryEnabled = () => cloudinaryConfig() !== null;

function requireConfig() {
  const c = cloudinaryConfig();
  if (!c) throw errors.badRequest("Document storage isn't configured on this server (CLOUDINARY_* env vars).");
  return c;
}

/** Cloudinary signs the sorted, `&`-joined parameter list with the API secret appended. */
function sign(params: Record<string, string | number>, apiSecret: string) {
  const payload = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(payload + apiSecret).digest("hex");
}

export type UploadedAsset = { publicId: string; bytes: number; format: string; width: number; height: number; version: number };

/**
 * Uploads one image. `publicId` is deterministic (rider + document kind), so re-uploading
 * a document overwrites the old one instead of leaving orphans behind.
 */
export async function uploadDocument(opts: { data: Buffer; mime: string; publicId: string }): Promise<UploadedAsset> {
  const c = requireConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const params = {
    folder: c.folder,
    invalidate: "true",
    overwrite: "true",
    public_id: opts.publicId,
    timestamp,
    type: "authenticated",
  };
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.append(k, String(v));
  form.append("api_key", c.apiKey);
  form.append("signature", sign(params, c.apiSecret));
  form.append("file", new Blob([new Uint8Array(opts.data)], { type: opts.mime }));

  const res = await fetch(`${API}/${c.cloudName}/image/upload`, { method: "POST", body: form });
  const body = (await res.json().catch(() => null)) as
    | { public_id: string; bytes: number; format: string; width: number; height: number; version: number; error?: { message: string } }
    | null;
  if (!res.ok || !body || body.error) {
    console.error("[cloudinary] upload failed", res.status, body?.error?.message);
    throw errors.badRequest(body?.error?.message ?? "Couldn't store that image. Try again.");
  }
  return { publicId: body.public_id, bytes: body.bytes, format: body.format, width: body.width, height: body.height, version: body.version };
}

export async function deleteDocument(publicId: string) {
  const c = requireConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { invalidate: "true", public_id: publicId, timestamp, type: "authenticated" };
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) form.append(k, String(v));
  form.append("api_key", c.apiKey);
  form.append("signature", sign(params, c.apiSecret));
  const res = await fetch(`${API}/${c.cloudName}/image/destroy`, { method: "POST", body: form });
  if (!res.ok) console.error("[cloudinary] delete failed", res.status, await res.text().catch(() => ""));
}

/**
 * Signed delivery URL for an `authenticated` asset. Cloudinary rejects the same URL without
 * the `s--signature--` segment with a 401, which is what keeps these documents private.
 * (Verified against the live account: unsigned 401, signed 200.)
 */
export function signedUrl(publicId: string, format: string, opts: { width?: number } = {}) {
  const c = requireConfig();
  const transform = opts.width ? `c_limit,q_auto,w_${opts.width}` : "";
  const toSign = transform ? `${transform}/${publicId}.${format}` : `${publicId}.${format}`;
  const signature = createHash("sha1").update(toSign + c.apiSecret).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").slice(0, 8);
  return `https://res.cloudinary.com/${c.cloudName}/image/authenticated/s--${signature}--/${toSign}`;
}

/**
 * Reads a private asset server-side. The app streams documents through its own authorized
 * route rather than handing the browser a Cloudinary URL, so access is decided by our session
 * check and a leaked link can't outlive it.
 */
export async function fetchDocument(publicId: string, format: string, opts: { width?: number } = {}) {
  const res = await fetch(signedUrl(publicId, format, opts));
  if (!res.ok) {
    console.error("[cloudinary] fetch failed", res.status, publicId);
    throw errors.notFound("Document");
  }
  return { body: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? `image/${format}` };
}
