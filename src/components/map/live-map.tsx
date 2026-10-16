"use client";

import { MapTrifold } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/app/theme";
import { cn } from "@/lib/cn";
import { CITY, type LatLng } from "@/lib/geo";
import { loadGoogleMaps } from "./loader";
import { darkStyle, lightStyle } from "./styles";

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  kind: "rider" | "pickup" | "drop" | "me" | "order" | "zone";
  label?: string;
  priority?: "NORMAL" | "HIGH" | "URGENT";
  active?: boolean;
  dim?: boolean;
  size?: number;
  onClick?: () => void;
};

export type MapRoute = { id: string; path: LatLng[]; tone?: "ink" | "accent" | "muted"; dashed?: boolean };

type Props = {
  markers: MapMarker[];
  routes?: MapRoute[];
  circle?: { center: LatLng; radiusKm: number } | null;
  className?: string;
  /** Re-fit bounds when this key changes (defaults to marker ids). */
  fitKey?: string;
  padding?: number | { top: number; right: number; bottom: number; left: number };
  interactive?: boolean;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
type G = any;

export function LiveMap({ markers, routes = [], circle, className, fitKey, padding = 56, interactive = true }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<G>(null);
  const overlays = useRef(new Map<string, G>());
  const lines = useRef(new Map<string, G[]>());
  const circleRef = useRef<G>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const { resolved } = useTheme();
  const lastFit = useRef<string>("");

  // Init
  useEffect(() => {
    let cancelled = false;
    loadGoogleMaps()
      .then((google) => {
        if (cancelled || !el.current) return;
        map.current = new google.maps.Map(el.current, {
          center: CITY.center,
          zoom: 12,
          disableDefaultUI: true,
          zoomControl: interactive,
          gestureHandling: interactive ? "cooperative" : "none",
          clickableIcons: false,
          keyboardShortcuts: false,
          styles: document.documentElement.dataset.theme === "dark" ? darkStyle : lightStyle,
          backgroundColor: "transparent",
        });
        setReady(true);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [interactive]);

  // Theme
  useEffect(() => {
    if (ready) map.current.setOptions({ styles: resolved === "dark" ? darkStyle : lightStyle });
  }, [resolved, ready]);

  // Markers (diffed by id so moving riders animate instead of flicker)
  useEffect(() => {
    if (!ready) return;
    const google = (window as G).google;
    const seen = new Set<string>();
    for (const m of markers) {
      seen.add(m.id);
      const existing = overlays.current.get(m.id);
      if (existing) existing.update(m);
      else {
        const o = createHtmlMarker(google, m);
        o.setMap(map.current);
        overlays.current.set(m.id, o);
      }
    }
    for (const [id, o] of overlays.current) {
      if (!seen.has(id)) {
        o.setMap(null);
        overlays.current.delete(id);
      }
    }
  }, [markers, ready]);

  // Routes
  useEffect(() => {
    if (!ready) return;
    const google = (window as G).google;
    for (const ls of lines.current.values()) ls.forEach((l) => l.setMap(null));
    lines.current.clear();
    const css = getComputedStyle(document.documentElement);
    for (const r of routes) {
      if (r.path.length < 2) continue;
      const color = r.tone === "accent" ? css.getPropertyValue("--accent-strong") : r.tone === "muted" ? css.getPropertyValue("--faint") : css.getPropertyValue("--ink");
      const parts: G[] = [];
      if (!r.dashed) {
        parts.push(new google.maps.Polyline({ path: r.path, strokeColor: css.getPropertyValue("--surface"), strokeOpacity: 1, strokeWeight: 7, map: map.current, zIndex: 1 }));
        parts.push(new google.maps.Polyline({ path: r.path, strokeColor: color.trim(), strokeOpacity: 0.95, strokeWeight: 4, map: map.current, zIndex: 2 }));
      } else {
        parts.push(
          new google.maps.Polyline({
            path: r.path,
            strokeOpacity: 0,
            icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.9, strokeColor: color.trim(), scale: 2.5 }, offset: "0", repeat: "11px" }],
            map: map.current,
            zIndex: 1,
          }),
        );
      }
      lines.current.set(r.id, parts);
    }
  }, [routes, ready, resolved]);

  // Search radius
  useEffect(() => {
    if (!ready) return;
    const google = (window as G).google;
    circleRef.current?.setMap(null);
    circleRef.current = null;
    if (circle) {
      const css = getComputedStyle(document.documentElement);
      circleRef.current = new google.maps.Circle({
        center: circle.center,
        radius: circle.radiusKm * 1000,
        strokeColor: css.getPropertyValue("--accent-strong").trim(),
        strokeOpacity: 0.9,
        strokeWeight: 1.5,
        fillColor: css.getPropertyValue("--accent").trim(),
        fillOpacity: 0.07,
        clickable: false,
        map: map.current,
      });
    }
  }, [circle?.center.lat, circle?.center.lng, circle?.radiusKm, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fit bounds
  useEffect(() => {
    if (!ready) return;
    const key = fitKey ?? markers.map((m) => m.id).sort().join("|") + (circle ? `r${circle.radiusKm}` : "");
    if (key === lastFit.current) return;
    lastFit.current = key;
    const google = (window as G).google;
    const pts: LatLng[] = markers.filter((m) => m.kind !== "zone").map((m) => ({ lat: m.lat, lng: m.lng }));
    routes.forEach((r) => pts.push(...r.path.filter((_, i) => i % 8 === 0)));
    if (circle) {
      const d = circle.radiusKm / 111;
      pts.push({ lat: circle.center.lat + d, lng: circle.center.lng + d }, { lat: circle.center.lat - d, lng: circle.center.lng - d });
    }
    if (pts.length === 0) return;
    if (pts.length === 1) {
      map.current.panTo(pts[0]);
      map.current.setZoom(14);
      return;
    }
    const b = new google.maps.LatLngBounds();
    pts.forEach((p) => b.extend(p));
    map.current.fitBounds(b, padding);
  }, [markers, routes, circle, ready, fitKey, padding]);

  return (
    <div className={cn("relative overflow-hidden bg-surface-2", className)}>
      <div ref={el} className="absolute inset-0" />
      {!ready && !failed && <div className="skeleton absolute inset-0 rounded-none" />}
      {failed && (
        <div className="hairline-grid absolute inset-0 grid place-items-center">
          <div className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs text-muted shadow-sm">
            <MapTrifold size={14} /> Map unavailable. Distances still work.
          </div>
        </div>
      )}
    </div>
  );
}

function markerHtml(m: MapMarker) {
  const prio = m.priority === "URGENT" ? "var(--urgent)" : m.priority === "HIGH" ? "var(--high)" : "var(--ink)";
  switch (m.kind) {
    case "me":
    case "rider": {
      const self = m.kind === "me";
      return `<div style="position:relative;width:22px;height:22px;opacity:${m.dim ? 0.45 : 1}">
        ${self || m.active ? `<span style="position:absolute;inset:-8px;border-radius:999px;background:var(--accent);opacity:.35;animation:var(--animate-pulse-ring)"></span>` : ""}
        <span style="position:absolute;inset:0;border-radius:999px;background:${self ? "var(--accent)" : "var(--ink)"};border:3px solid var(--surface);box-shadow:var(--shadow-md)"></span>
        <span style="position:absolute;inset:7px;border-radius:999px;background:${self ? "var(--accent-ink)" : "var(--accent-on-ink)"}"></span>
        ${m.label ? `<span style="position:absolute;left:50%;top:-24px;transform:translateX(-50%);white-space:nowrap;font:600 11px var(--font-sans);padding:2px 7px;border-radius:999px;background:var(--surface);color:var(--ink);border:1px solid var(--line);box-shadow:var(--shadow-sm)">${escapeHtml(m.label)}</span>` : ""}
      </div>`;
    }
    case "pickup":
    case "drop": {
      const isPickup = m.kind === "pickup";
      return `<div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-14px)">
        <span style="display:flex;align-items:center;gap:5px;font:600 11px var(--font-sans);padding:4px 8px;border-radius:8px;background:${isPickup ? "var(--ink)" : "var(--surface)"};color:${isPickup ? "var(--bg)" : "var(--ink)"};border:1px solid ${isPickup ? "transparent" : "var(--line-strong)"};box-shadow:var(--shadow-md);white-space:nowrap">
          <span style="width:6px;height:6px;border-radius:${isPickup ? "999px" : "1px"};background:${isPickup ? "var(--accent-on-ink)" : "var(--ink)"}"></span>${escapeHtml(m.label ?? (isPickup ? "Pickup" : "Drop-off"))}
        </span>
        <span style="width:2px;height:8px;background:${isPickup ? "var(--ink)" : "var(--line-strong)"}"></span>
      </div>`;
    }
    case "zone": {
      const s = m.size ?? 40;
      return `<div style="width:${s}px;height:${s}px;border-radius:999px;background:${m.priority === "URGENT" ? "var(--urgent)" : "var(--accent)"};opacity:.16;filter:blur(3px)"></div>`;
    }
    default: {
      if (!m.label) {
        return `<div style="width:12px;height:12px;border-radius:999px;background:var(--surface);border:2.5px solid ${prio};box-shadow:var(--shadow-sm);opacity:${m.dim ? 0.5 : 1}"></div>`;
      }
      const active = m.active;
      return `<div style="display:flex;align-items:center;gap:4px;transform:translateY(-4px);font:600 10.5px var(--font-mono);padding:${active ? "4px 8px" : "3px 6px"};border-radius:999px;background:${active ? prio : "var(--surface)"};color:${active ? "var(--surface)" : prio};border:1.5px solid ${prio};box-shadow:var(--shadow-md);white-space:nowrap;opacity:${m.dim ? 0.5 : 1};transition:all .2s">
        ${m.label ? escapeHtml(m.label) : ""}
      </div>`;
    }
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function createHtmlMarker(google: G, initial: MapMarker) {
  class HtmlMarker extends google.maps.OverlayView {
    m: MapMarker;
    div: HTMLDivElement;
    pos: G;
    target: G = null;
    raf = 0;
    constructor(m: MapMarker) {
      super();
      this.m = m;
      this.pos = new google.maps.LatLng(m.lat, m.lng);
      this.div = document.createElement("div");
      this.div.style.position = "absolute";
      this.div.style.transform = "translate(-50%, -50%)";
      this.div.style.cursor = m.onClick ? "pointer" : "default";
      this.div.innerHTML = markerHtml(m);
      this.div.addEventListener("click", (e) => {
        e.stopPropagation();
        this.m.onClick?.();
      });
    }
    onAdd() {
      this.getPanes().overlayMouseTarget.appendChild(this.div);
    }
    draw() {
      const p = this.getProjection()?.fromLatLngToDivPixel(this.pos);
      if (!p) return;
      this.div.style.left = `${p.x}px`;
      this.div.style.top = `${p.y}px`;
      const z = this.m.kind === "me" ? 50 : this.m.kind === "rider" ? 40 : this.m.active ? 45 : this.m.kind === "zone" ? 1 : 10;
      this.div.style.zIndex = String(z);
    }
    onRemove() {
      cancelAnimationFrame(this.raf);
      this.div.remove();
    }
    update(m: MapMarker) {
      const html = markerHtml(m);
      if (html !== markerHtml(this.m)) this.div.innerHTML = html;
      const moved = m.lat !== this.m.lat || m.lng !== this.m.lng;
      this.m = m;
      if (moved) this.animateTo(m.lat, m.lng);
      else this.draw();
    }
    animateTo(lat: number, lng: number) {
      cancelAnimationFrame(this.raf);
      const from = { lat: this.pos.lat(), lng: this.pos.lng() };
      const start = performance.now();
      const dur = 900;
      const step = (t: number) => {
        const k = Math.min(1, (t - start) / dur);
        const e = 1 - Math.pow(1 - k, 3);
        this.pos = new google.maps.LatLng(from.lat + (lat - from.lat) * e, from.lng + (lng - from.lng) * e);
        this.draw();
        if (k < 1) this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    }
  }
  return new HtmlMarker(initial);
}
