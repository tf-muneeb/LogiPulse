"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { AREAS, haversineKm, type LatLng } from "@/lib/geo";

export type PositionSource = "saved" | "gps" | "area" | "sim";

type Ctx = {
  position: LatLng | null;
  source: PositionSource;
  label: string;
  gpsError: string | null;
  setArea: (name: string) => void;
  startGps: () => void;
  setSimulated: (p: LatLng | null) => void;
};

const RiderLocationCtx = createContext<Ctx | null>(null);
export function useRiderLocation() {
  const c = useContext(RiderLocationCtx);
  if (!c) throw new Error("useRiderLocation must be used inside RiderLocationProvider");
  return c;
}

const KEY = "lp-rider-location";

function nearestAreaName(p: LatLng) {
  let best = AREAS[0];
  let d = Infinity;
  for (const a of AREAS) {
    const k = haversineKm(a, p);
    if (k < d) {
      d = k;
      best = a;
    }
  }
  return d < 3 ? `Near ${best.name}` : `${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}`;
}

/**
 * The rider's position drives Smart Nearby Pickup. It comes from live GPS,
 * a chosen service area (handy indoors / for demos), or a simulated drive,
 * and is pushed to the server (throttled) so customers see the rider move.
 */
export function RiderLocationProvider({ children }: { children: ReactNode }) {
  const { data: me } = useMe();
  const [position, setPosition] = useState<LatLng | null>(null);
  const [source, setSource] = useState<PositionSource>("saved");
  const [label, setLabel] = useState("Locating");
  const [gpsError, setGpsError] = useState<string | null>(null);
  const watch = useRef<number | null>(null);
  const lastPush = useRef<{ at: number; p: LatLng } | null>(null);
  const preSim = useRef<{ p: LatLng | null; source: PositionSource; label: string } | null>(null);
  // `setSimulated` must keep the same identity for the whole drive: a simulator effect that
  // depends on it would otherwise tear down and restart its timer on every position it reports,
  // leaving the rider stuck at the first point of the route.
  const latest = useRef({ position, source, label });
  useEffect(() => {
    latest.current = { position, source, label };
  });

  const stopGps = () => {
    if (watch.current != null) navigator.geolocation?.clearWatch(watch.current);
    watch.current = null;
  };

  const setArea = useCallback((name: string) => {
    const a = AREAS.find((x) => x.name === name);
    if (!a) return;
    stopGps();
    setPosition({ lat: a.lat, lng: a.lng });
    setSource("area");
    setLabel(a.name);
    setGpsError(null);
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode: "area", name }));
    } catch {}
  }, []);

  const startGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsError("GPS isn't available in this browser.");
      return;
    }
    stopGps();
    setGpsError(null);
    setLabel("Locating");
    watch.current = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPosition(p);
        setSource("gps");
        setLabel(`GPS · ${nearestAreaName(p)}`);
      },
      (err) => {
        setGpsError(err.code === err.PERMISSION_DENIED ? "Location permission denied. Pick your area instead." : "Couldn't get a GPS fix. Pick your area instead.");
        stopGps();
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    );
    try {
      localStorage.setItem(KEY, JSON.stringify({ mode: "gps" }));
    } catch {}
  }, []);

  const setSimulated = useCallback((p: LatLng | null) => {
    const now = latest.current;
    if (p) {
      if (!preSim.current) preSim.current = { p: now.position, source: now.source, label: now.label };
      stopGps();
      setPosition(p);
      setSource("sim");
      setLabel(`Simulated · ${nearestAreaName(p)}`);
    } else if (preSim.current) {
      // Keep the rider where the simulation left them, but restore the label mode.
      setSource("area");
      setLabel(now.position ? nearestAreaName(now.position) : preSim.current.label);
      preSim.current = null;
    }
  }, []);

  // Initial position: remembered preference, else last known position from the server.
  // Runs once on mount because it reads localStorage, which only exists in the browser.
  useEffect(() => {
    if (position || !me) return;
    let pref: { mode: string; name?: string } | null = null;
    try {
      pref = JSON.parse(localStorage.getItem(KEY) ?? "null");
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrating from browser-only storage
    if (pref?.mode === "gps") return startGps();
    if (pref?.mode === "area" && pref.name) return setArea(pref.name);
    const r = me.rider;
    if (r?.lat != null && r?.lng != null) {
      setPosition({ lat: r.lat, lng: r.lng });
      setSource("saved");
      setLabel(nearestAreaName({ lat: r.lat, lng: r.lng }));
    } else setArea("Saddar");
  }, [me, position, setArea, startGps]);

  // Push position to the server: at most every 2.5 s, and only when it moved > 15 m.
  // A throttled update is sent once the window passes, so the last position (e.g. arriving
  // at the drop-off at the end of a simulated drive) is never lost.
  useEffect(() => {
    if (!position) return;
    const push = () => {
      const last = lastPush.current;
      if (last && haversineKm(last.p, position) < 0.015) return;
      lastPush.current = { at: Date.now(), p: position };
      void api("/api/rider/location", { method: "PUT", json: position }).catch(() => {});
    };
    const wait = lastPush.current ? 2500 - (Date.now() - lastPush.current.at) : 0;
    if (wait <= 0) {
      push();
      return;
    }
    const t = setTimeout(push, wait);
    return () => clearTimeout(t);
  }, [position]);

  useEffect(() => () => stopGps(), []);

  return (
    <RiderLocationCtx.Provider value={{ position, source, label, gpsError, setArea, startGps, setSimulated }}>{children}</RiderLocationCtx.Provider>
  );
}
