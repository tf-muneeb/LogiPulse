/**
 * Tiny PNG writer, used only by the seed to stand in for rider document photos.
 * Real uploads are JPEGs the browser produces from the camera (see src/lib/client/image.ts);
 * these are drawn here so a fresh demo database has something for operations to review
 * without shipping binary fixtures into the repo.
 */
import { deflateSync } from "node:zlib";

type RGB = [number, number, number];

class Bitmap {
  readonly px: Uint8Array;
  constructor(
    readonly w: number,
    readonly h: number,
    fill: RGB,
  ) {
    this.px = new Uint8Array(w * h * 3);
    this.rect(0, 0, w, h, fill);
  }
  rect(x: number, y: number, w: number, h: number, c: RGB) {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let row = y0; row < y1; row++) {
      for (let col = x0; col < x1; col++) {
        const i = (row * this.w + col) * 3;
        this.px[i] = c[0];
        this.px[i + 1] = c[1];
        this.px[i + 2] = c[2];
      }
    }
  }
  circle(cx: number, cy: number, r: number, c: RGB) {
    for (let row = Math.max(0, cy - r); row < Math.min(this.h, cy + r); row++) {
      for (let col = Math.max(0, cx - r); col < Math.min(this.w, cx + r); col++) {
        if ((col - cx) ** 2 + (row - cy) ** 2 > r * r) continue;
        const i = (row * this.w + col) * 3;
        this.px[i] = c[0];
        this.px[i + 1] = c[1];
        this.px[i + 2] = c[2];
      }
    }
  }
  /** PNG: 8-bit truecolour, one filter byte per scanline, deflate-compressed. */
  toPng(): Buffer {
    const raw = Buffer.alloc(this.h * (1 + this.w * 3));
    for (let row = 0; row < this.h; row++) {
      const at = row * (1 + this.w * 3);
      raw[at] = 0;
      Buffer.from(this.px.subarray(row * this.w * 3, (row + 1) * this.w * 3)).copy(raw, at + 1);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // colour type: truecolour
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]);
  }
}

function chunk(type: string, data: Buffer) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 0);
  return Buffer.concat([head, data, crc]);
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type PlaceholderKind = "profile_photo" | "nic_front" | "nic_back" | "license_front" | "license_back" | "vehicle_photo" | "vehicle_registration" | "selfie";

/**
 * A recognisable stand-in per document type: an ID card for the CNIC and licence, a
 * vehicle on tarmac, a person holding a card for the selfie.
 */
export function documentPng(kind: PlaceholderKind, tint = 0): string {
  const W = 480;
  const H = 300;
  const shift = (c: RGB, by: number): RGB => [clamp(c[0] + by), clamp(c[1] + by), clamp(c[2] + by)];
  const paper: RGB = shift([226, 230, 234], tint);
  const ink: RGB = [92, 100, 110];
  const faint: RGB = shift([201, 207, 214], tint);

  if (kind === "vehicle_photo") {
    const b = new Bitmap(W, H, shift([168, 180, 190], tint)); // sky
    b.rect(0, 165, W, H - 165, shift([108, 112, 118], tint)); // tarmac
    b.rect(0, 160, W, 6, shift([132, 138, 144], tint)); // kerb
    for (let x = 20; x < W; x += 70) b.rect(x, 230, 34, 5, [236, 238, 240]); // road markings
    b.rect(120, 92, 230, 66, shift([44, 70, 104], tint)); // body
    b.rect(160, 72, 130, 26, shift([70, 96, 130], tint)); // cabin
    b.circle(166, 164, 24, [30, 32, 36]);
    b.circle(306, 164, 24, [30, 32, 36]);
    b.circle(166, 164, 9, [120, 124, 130]);
    b.circle(306, 164, 9, [120, 124, 130]);
    b.rect(196, 128, 86, 22, [240, 242, 244]); // number plate
    b.rect(204, 136, 70, 6, ink);
    return encode(b);
  }

  if (kind === "profile_photo") {
    const b = new Bitmap(W, H, shift([212, 219, 226], tint));
    b.circle(240, 112, 62, shift([214, 182, 158], tint)); // face
    b.rect(150, 186, 180, 114, shift([44, 70, 104], tint)); // shoulders
    b.circle(240, 186, 44, shift([214, 182, 158], tint)); // neck
    return encode(b);
  }

  if (kind === "vehicle_registration") {
    const b = new Bitmap(W, H, shift([176, 184, 192], tint));
    b.rect(44, 22, W - 88, H - 44, shift([233, 229, 214], tint)); // book page
    b.rect(44, 22, W - 88, 30, shift([126, 104, 58], tint)); // header
    for (let i = 0; i < 7; i++) b.rect(70, 76 + i * 26, i % 3 === 0 ? 300 : 220, 9, faint);
    b.rect(300, 212, 120, 44, [240, 242, 244]); // plate box
    b.rect(310, 226, 100, 8, ink);
    return encode(b);
  }

  if (kind === "selfie") {
    const b = new Bitmap(W, H, shift([205, 212, 220], tint));
    b.circle(240, 104, 54, shift([214, 182, 158], tint)); // face
    b.rect(160, 168, 160, 132, shift([58, 80, 112], tint)); // shoulders
    b.rect(292, 196, 120, 76, paper); // held card
    b.rect(300, 204, 40, 46, faint);
    for (let i = 0; i < 3; i++) b.rect(346, 206 + i * 14, 56, 6, ink);
    return encode(b);
  }

  // CNIC front / back and the driving licence all read as an ID card.
  const b = new Bitmap(W, H, shift([188, 196, 204], tint));
  b.rect(30, 26, W - 60, H - 52, paper);
  b.rect(30, 26, W - 60, 34, kind.startsWith("license") ? shift([32, 92, 84], tint) : shift([26, 58, 102], tint)); // header band
  if (kind === "nic_back" || kind === "license_back") {
    for (let i = 0; i < 5; i++) b.rect(58, 86 + i * 26, i % 2 ? 300 : 250, 10, faint);
    b.rect(58, 222, 150, 42, shift([170, 178, 186], tint)); // signature block
    for (let x = 240; x < 420; x += 7) b.rect(x, 222, 3, 42, ink); // barcode
  } else {
    b.rect(58, 84, 108, 132, shift([176, 184, 192], tint)); // photo box
    b.circle(112, 134, 30, shift([206, 176, 152], tint));
    b.rect(88, 170, 48, 46, shift([74, 94, 122], tint));
    for (let i = 0; i < 5; i++) b.rect(186, 90 + i * 26, i === 0 ? 200 : 150 - i * 12, 10, i === 0 ? ink : faint);
    b.rect(186, 224, 230, 12, faint);
  }
  return encode(b);
}

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const encode = (b: Bitmap) => b.toPng().toString("base64");
