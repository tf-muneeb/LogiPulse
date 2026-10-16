"use client";

/**
 * Document photos come straight off a phone camera (3–8 MB). We downscale and re-encode
 * them in the browser before upload, so a rider on a weak connection isn't pushing
 * megabytes and the server stores something it can hold inline.
 */
const MAX_EDGE = 1400;
const TARGET_BYTES = 900_000;

export async function fileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Pick an image file (JPG, PNG or HEIC exported as JPG).");
  if (file.size > 25_000_000) throw new Error("That file is over 25 MB. Take the photo at a lower resolution.");

  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't process images. Try another browser.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  if ("close" in bitmap) bitmap.close();

  // Step the quality down until the payload is comfortably under the server's limit.
  for (const q of [0.82, 0.7, 0.58, 0.45]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (url.length * 0.75 <= TARGET_BYTES || q === 0.45) return url;
  }
  throw new Error("Couldn't compress that image. Try a different photo.");
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Safari refuses some formats here; fall through to the <img> path.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("That image couldn't be read. Try a JPG or PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
