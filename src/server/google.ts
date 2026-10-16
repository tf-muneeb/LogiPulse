import "server-only";
import { CITY, decodePolyline, type LatLng } from "@/lib/geo";
import { errors } from "./http";

/**
 * Server-side proxy for Google Places + Directions.
 * The key never reaches the browser, and responses are cached per instance
 * (autocomplete for 10 min, details/routes for 1 h) to cut cost and latency.
 */
const cache = new Map<string, { at: number; ttl: number; value: unknown }>();

async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), ttl: ttlMs, value });
  if (cache.size > 5000) cache.delete(cache.keys().next().value!);
  return value;
}

function key() {
  const k = process.env.GOOGLE_PLACES_API_KEY;
  if (!k) throw errors.badRequest("Address search is not configured.");
  return k;
}

async function call(path: string, params: Record<string, string>) {
  const url = new URL(`https://maps.googleapis.com/maps/api/${path}/json`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("key", key());
  // A maps outage, a disabled API or a slow answer is their failure, not a crash in ours:
  // it becomes a 503 the client can explain, never an unhandled 500.
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  } catch (err) {
    console.error("[google]", path, "request failed", (err as Error).name);
    throw errors.upstream("Address lookup timed out. Type the address manually or try again.");
  }
  if (!res.ok) {
    console.error("[google]", path, "HTTP", res.status);
    throw errors.upstream("Address lookup is temporarily unavailable. Type the address manually.");
  }
  const json = await res.json();
  if (json.status !== "OK" && json.status !== "ZERO_RESULTS") {
    console.error("[google]", path, json.status, json.error_message);
    throw errors.badRequest("Address lookup is temporarily unavailable.");
  }
  return json;
}

export type PlaceSuggestion = { placeId: string; main: string; secondary: string };

export function autocomplete(input: string, session?: string, near?: LatLng) {
  const loc = near ?? CITY.center;
  return cached(`ac:${input.toLowerCase()}:${loc.lat.toFixed(2)},${loc.lng.toFixed(2)}`, 600_000, async () => {
    const json = await call("place/autocomplete", {
      input,
      components: "country:pk",
      location: `${loc.lat},${loc.lng}`,
      radius: "40000",
      ...(session ? { sessiontoken: session } : {}),
    });
    return (json.predictions ?? []).slice(0, 6).map(
      (p: { place_id: string; structured_formatting?: { main_text?: string; secondary_text?: string }; description: string }) => ({
        placeId: p.place_id,
        main: p.structured_formatting?.main_text ?? p.description,
        secondary: p.structured_formatting?.secondary_text ?? "",
      }),
    ) as PlaceSuggestion[];
  });
}

export function placeDetails(placeId: string, session?: string) {
  return cached(`pd:${placeId}`, 3_600_000, async () => {
    const json = await call("place/details", {
      place_id: placeId,
      fields: "geometry,formatted_address,name",
      ...(session ? { sessiontoken: session } : {}),
    });
    const r = json.result;
    if (!r?.geometry) throw errors.notFound("Place");
    const name: string = r.name ?? "";
    const formatted: string = r.formatted_address ?? name;
    return {
      address: formatted.startsWith(name) ? formatted : `${name}, ${formatted}`,
      lat: r.geometry.location.lat as number,
      lng: r.geometry.location.lng as number,
    };
  });
}

export function reverseGeocode(p: LatLng) {
  return cached(`rg:${p.lat.toFixed(4)},${p.lng.toFixed(4)}`, 3_600_000, async () => {
    const json = await call("geocode", { latlng: `${p.lat},${p.lng}` });
    const first = json.results?.[0];
    return { address: (first?.formatted_address as string) ?? `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` };
  });
}

export function route(from: LatLng, to: LatLng) {
  const k = `rt:${from.lat.toFixed(4)},${from.lng.toFixed(4)}>${to.lat.toFixed(4)},${to.lng.toFixed(4)}`;
  return cached(k, 3_600_000, async () => {
    const json = await call("directions", {
      origin: `${from.lat},${from.lng}`,
      destination: `${to.lat},${to.lng}`,
      mode: "driving",
      departure_time: "now",
    });
    const r = json.routes?.[0];
    if (!r) return null;
    const leg = r.legs?.[0];
    return {
      distanceKm: (leg?.distance?.value ?? 0) / 1000,
      durationMin: Math.round((leg?.duration_in_traffic?.value ?? leg?.duration?.value ?? 0) / 60),
      path: decodePolyline(r.overview_polyline?.points ?? ""),
    };
  });
}
