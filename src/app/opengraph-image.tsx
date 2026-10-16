import { ImageResponse } from "next/og";
import { SITE } from "@/lib/site";

export const alt = `${SITE.name}: ${SITE.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Share card in the product's own look: dark ink, one lime accent, a route with a rider on it. */
export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#0b0c0f", padding: 72, color: "#eceef1" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 56, height: 56, borderRadius: 14, background: "#c6f13c", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#11150a" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12h4l3-7 4 14 3-7h4" />
            </svg>
          </div>
          <span style={{ fontSize: 34, fontWeight: 700, letterSpacing: -1 }}>{SITE.name}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <span style={{ fontSize: 72, fontWeight: 700, letterSpacing: -3, lineHeight: 1.04, maxWidth: 900 }}>Send it across the city. Watch it all the way.</span>
          <span style={{ fontSize: 30, color: "#8b919b" }}>Same-day courier in {SITE.city} · live tracking · proof of delivery</span>
        </div>
        <svg width="1056" height="60" viewBox="0 0 1056 60">
          <path d="M8 46 C 220 46, 300 12, 520 14 S 860 40, 1040 12" stroke="#23262d" strokeWidth="10" fill="none" strokeLinecap="round" />
          <path d="M8 46 C 220 46, 300 12, 520 14" stroke="#eceef1" strokeWidth="5" fill="none" strokeLinecap="round" />
          <circle cx="8" cy="46" r="9" fill="#0b0c0f" stroke="#eceef1" strokeWidth="4" />
          <circle cx="520" cy="14" r="12" fill="#c6f13c" />
          <rect x="1030" y="2" width="20" height="20" rx="4" fill="#eceef1" />
        </svg>
      </div>
    ),
    size,
  );
}
