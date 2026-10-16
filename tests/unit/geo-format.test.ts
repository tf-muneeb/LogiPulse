import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AREAS, boundingBox, decodePolyline, estimateMinutes, formatKm, haversineKm } from "@/lib/geo";
import { clock, hueFrom, initials, minutesBetween, pkr, timeAgo, waitLabel } from "@/lib/format";

const near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (±${tol})`);

describe("haversine", () => {
  it("is zero for the same point and symmetric", () => {
    const a = { lat: 24.8556, lng: 67.0236 };
    const b = { lat: 24.8138, lng: 67.03 };
    assert.equal(haversineKm(a, a), 0);
    assert.equal(haversineKm(a, b), haversineKm(b, a));
  });
  it("matches known distances", () => {
    near(haversineKm({ lat: 24.8556, lng: 67.0236 }, { lat: 24.8138, lng: 67.03 }), 4.69, 0.05); // Saddar → Clifton
    near(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }), 111.2, 0.2); // one degree at the equator
    near(haversineKm({ lat: 51.5074, lng: -0.1278 }, { lat: 48.8566, lng: 2.3522 }), 343.5, 1.5); // London → Paris
  });
  it("handles antipodes without NaN", () => {
    near(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 180 }), Math.PI * 6371.0088, 1);
  });
});

describe("bounding box prefilter", () => {
  it("contains every point of the circle (no false negatives for the SQL prefilter)", () => {
    for (const c of [AREAS[0], { lat: 60, lng: 10 }, { lat: -33.9, lng: 18.4 }]) {
      for (const r of [0.5, 5, 25]) {
        const box = boundingBox(c, r);
        for (let deg = 0; deg < 360; deg += 7.5) {
          // Walk out along a bearing to ~radius and check it is inside.
          const rad = (deg * Math.PI) / 180;
          const p = { lat: c.lat + (Math.cos(rad) * r * 0.999) / 110.574, lng: c.lng + (Math.sin(rad) * r * 0.999) / (111.32 * Math.cos((c.lat * Math.PI) / 180)) };
          if (haversineKm(c, p) > r) continue;
          assert.ok(p.lat >= box.minLat && p.lat <= box.maxLat && p.lng >= box.minLng && p.lng <= box.maxLng, `${deg}° r=${r}`);
        }
      }
    }
  });
  it("stays finite near the poles", () => {
    const b = boundingBox({ lat: 89.999, lng: 0 }, 10);
    assert.ok(Object.values(b).every(Number.isFinite));
  });
});

describe("polyline + display helpers", () => {
  it("decodes Google's reference polyline", () => {
    const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    assert.deepEqual(pts, [
      { lat: 38.5, lng: -120.2 },
      { lat: 40.7, lng: -120.95 },
      { lat: 43.252, lng: -126.453 },
    ]);
    assert.deepEqual(decodePolyline(""), []);
  });
  it("formats distances", () => {
    assert.equal(formatKm(0.42), "420 m");
    assert.equal(formatKm(3.456), "3.5 km");
    assert.equal(formatKm(12.6), "13 km");
  });
  it("estimates at least 3 minutes and slower vehicles take longer", () => {
    assert.equal(estimateMinutes(0), 3);
    assert.ok(estimateMinutes(10, "van") > estimateMinutes(10, "bike"));
  });
});

describe("format", () => {
  const now = Date.parse("2026-10-15T12:00:00Z");
  const ago = (s: number) => new Date(now - s * 1000).toISOString();
  it("timeAgo buckets", () => {
    assert.equal(timeAgo(ago(10), now), "just now");
    assert.equal(timeAgo(ago(-60), now), "just now"); // clock skew: future times never go negative
    assert.equal(timeAgo(ago(5 * 60), now), "5 min ago");
    assert.equal(timeAgo(ago(3 * 3600), now), "3 h ago");
    assert.equal(timeAgo(ago(26 * 3600), now), "yesterday");
    assert.equal(timeAgo(ago(5 * 86400), now), "5 days ago");
    assert.equal(timeAgo(new Date(now - 60_000), now), "1 min ago");
  });
  it("waitLabel", () => {
    assert.equal(waitLabel(0.4), "new");
    assert.equal(waitLabel(7.9), "7m");
    assert.equal(waitLabel(135), "2h 15m");
  });
  it("initials ignore extra whitespace and cap at two letters", () => {
    assert.equal(initials("sana mirza"), "SM");
    assert.equal(initials("  Kamran   Ali  Khan "), "KA");
    assert.equal(initials("Ayesha"), "A");
    assert.equal(initials(""), "");
  });
  it("money, minutes, clock", () => {
    assert.equal(pkr(1234.4), "Rs 1,234");
    assert.equal(minutesBetween(null, ago(0)), null);
    assert.equal(minutesBetween(ago(600), ago(0)), 10);
    assert.equal(minutesBetween(ago(0), ago(600)), 0);
    assert.equal(clock(null), "");
  });
  it("avatar hue is stable and in range", () => {
    for (const n of ["A", "Sana Mirza", "x".repeat(500)]) {
      const h = hueFrom(n);
      assert.ok(h >= 0 && h < 360);
      assert.equal(hueFrom(n), h);
    }
  });
});
