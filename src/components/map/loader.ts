"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
let promise: Promise<any> | null = null;

/** Loads the Maps JavaScript API once per page, shared by every map on screen. */
export function loadGoogleMaps(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  const w = window as any;
  if (w.google?.maps?.OverlayView) return Promise.resolve(w.google);
  if (promise) return promise;
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
  if (!key) return Promise.reject(new Error("NEXT_PUBLIC_GOOGLE_MAPS_KEY missing"));
  promise = new Promise((resolve, reject) => {
    w.__lpMapsReady = () => resolve(w.google);
    w.gm_authFailure = () => reject(new Error("Google Maps auth failed"));
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${key}&v=weekly&loading=async&callback=__lpMapsReady`;
    s.async = true;
    s.onerror = () => {
      promise = null;
      reject(new Error("Google Maps failed to load"));
    };
    document.head.appendChild(s);
  });
  return promise;
}
