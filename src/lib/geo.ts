export type LatLng = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371.0088;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance between two coordinates (Haversine formula), in km. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Lat/lng box that fully contains a circle of `radiusKm` around `center`.
 * Used as an index-friendly prefilter before the exact Haversine check.
 */
export function boundingBox(center: LatLng, radiusKm: number) {
  const dLat = radiusKm / 110.574;
  const dLng = radiusKm / (111.32 * Math.max(Math.cos(toRad(center.lat)), 0.01));
  return {
    minLat: center.lat - dLat,
    maxLat: center.lat + dLat,
    minLng: center.lng - dLng,
    maxLng: center.lng + dLng,
  };
}

/** Road distance is longer than the straight line; 1.32 is a typical urban detour factor. */
export const ROAD_FACTOR = 1.32;

/** Rough urban ETA for a rider without live traffic data. */
export function estimateMinutes(km: number, vehicle: "bike" | "car" | "van" = "bike") {
  const kmh = vehicle === "bike" ? 24 : vehicle === "car" ? 20 : 17;
  return Math.max(3, Math.round(((km * ROAD_FACTOR) / kmh) * 60));
}

export function formatKm(km: number) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** Point `t` (0–1) of the way from `a` to `b`. Linear is accurate enough over city distances. */
export function interpolate(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** Cumulative distance (km) at each point of a path; the last entry is its total length. */
export function pathDistances(path: LatLng[]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + haversineKm(path[i - 1], path[i]));
  return out;
}

/**
 * The coordinate `km` along a path, interpolated between its points. Walking by distance
 * rather than by index keeps a simulated drive at a constant speed even where a route's
 * points are dense (junctions) or sparse (motorway).
 */
export function pointAlongPath(path: LatLng[], cumulative: number[], km: number): LatLng {
  if (path.length === 0) throw new Error("pointAlongPath needs a non-empty path");
  const total = cumulative[cumulative.length - 1];
  if (km <= 0 || total === 0) return path[0];
  if (km >= total) return path[path.length - 1];
  let hi = 1;
  while (hi < cumulative.length - 1 && cumulative[hi] < km) hi++;
  const span = cumulative[hi] - cumulative[hi - 1];
  const t = span > 0 ? (km - cumulative[hi - 1]) / span : 0;
  return interpolate(path[hi - 1], path[hi], t);
}

/** Straight line between two points, used when no road route is available. */
export function straightPath(a: LatLng, b: LatLng, steps = 40): LatLng[] {
  return Array.from({ length: steps + 1 }, (_, i) => interpolate(a, b, i / steps));
}

/** Decode a Google encoded polyline into coordinates. */
export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0;
    shift = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

/** Karachi service area used for presets, seed data and the simulator. */
export const CITY = { name: "Karachi", center: { lat: 24.8607, lng: 67.0011 } };

export const AREAS: { name: string; lat: number; lng: number }[] = [
  { name: "Clifton Block 5", lat: 24.8138, lng: 67.0300 },
  { name: "DHA Phase 6", lat: 24.7959, lng: 67.0645 },
  { name: "Saddar", lat: 24.8556, lng: 67.0236 },
  { name: "PECHS Block 2", lat: 24.8695, lng: 67.0621 },
  { name: "Tariq Road", lat: 24.8728, lng: 67.0590 },
  { name: "Bahadurabad", lat: 24.8829, lng: 67.0697 },
  { name: "Gulshan-e-Iqbal Block 13", lat: 24.9204, lng: 67.0932 },
  { name: "Gulistan-e-Johar", lat: 24.9137, lng: 67.1269 },
  { name: "North Nazimabad Block H", lat: 24.9421, lng: 67.0383 },
  { name: "FB Area Block 16", lat: 24.9312, lng: 67.0712 },
  { name: "Korangi Industrial Area", lat: 24.8270, lng: 67.1170 },
  { name: "Shahrah-e-Faisal, Nursery", lat: 24.8619, lng: 67.0738 },
  { name: "II Chundrigar Road", lat: 24.8494, lng: 67.0071 },
  { name: "Malir Cantt", lat: 24.9441, lng: 67.1950 },
  { name: "Defence Phase 2 Ext", lat: 24.8296, lng: 67.0705 },
  { name: "NED University", lat: 24.9330, lng: 67.1110 },
  { name: "Lucky One Mall", lat: 24.9326, lng: 67.0872 },
  { name: "Dolmen Mall Clifton", lat: 24.8021, lng: 67.0300 },
  { name: "Jinnah International Airport", lat: 24.9008, lng: 67.1681 },
  { name: "Karachi Port Trust", lat: 24.8402, lng: 66.9873 },
];
