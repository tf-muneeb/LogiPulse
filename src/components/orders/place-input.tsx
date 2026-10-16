"use client";

import { Crosshair, MapPin, X } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/client/api";
import { AREAS } from "@/lib/geo";

export type Place = { address: string; lat: number; lng: number };
type Suggestion = { placeId?: string; main: string; secondary: string; place?: Place };

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Address search backed by Google Places (via our server proxy) with keyboard
 * navigation, "use my location", and Karachi presets when the box is empty.
 */
export function PlaceInput({
  id,
  value,
  onChange,
  placeholder,
  kind,
  invalid,
}: {
  id: string;
  value: Place | null;
  onChange: (p: Place | null) => void;
  placeholder: string;
  kind: "pickup" | "drop";
  invalid?: boolean;
}) {
  const listId = useId();
  const [text, setText] = useState(value?.address ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Places session token groups keystrokes + the final details call into one billed session.
  const session = useRef("");
  const token = () => (session.current ||= Math.random().toString(36).slice(2));
  const wrap = useRef<HTMLDivElement>(null);
  const q = useDebounced(text.trim(), 220);

  // Follow the selected place when it changes from outside (swap, GPS, preset).
  const [synced, setSynced] = useState(value?.address);
  if (value?.address !== synced) {
    setSynced(value?.address);
    setText(value?.address ?? "");
  }

  const { data: remote, isFetching } = useQuery({
    queryKey: ["places", q],
    queryFn: () => api<{ items: Suggestion[] }>(`/api/places/autocomplete?q=${encodeURIComponent(q)}&session=${token()}`).then((r) => r.items),
    enabled: open && q.length >= 2 && q !== value?.address,
    staleTime: 60_000,
  });

  const suggestions: Suggestion[] = useMemo(() => {
    if (q.length < 2 || q === value?.address) {
      return AREAS.slice(0, 7).map((a) => ({ main: a.name, secondary: "Karachi", place: { address: `${a.name}, Karachi`, lat: a.lat, lng: a.lng } }));
    }
    const local = AREAS.filter((a) => a.name.toLowerCase().includes(q.toLowerCase())).map((a) => ({
      main: a.name,
      secondary: "Karachi",
      place: { address: `${a.name}, Karachi`, lat: a.lat, lng: a.lng },
    }));
    return [...(remote ?? []), ...local].slice(0, 7);
  }, [q, remote, value?.address]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  async function choose(s: Suggestion) {
    setOpen(false);
    setError(null);
    if (s.place) {
      onChange(s.place);
      return;
    }
    setResolving(true);
    setText(s.main);
    try {
      const { place } = await api<{ place: Place }>(`/api/places/details?id=${encodeURIComponent(s.placeId!)}&session=${token()}`);
      session.current = "";
      onChange(place);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setResolving(false);
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setError("Location isn't available in this browser.");
    setResolving(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          const { place } = await api<{ place: { address: string } }>(`/api/places/reverse?lat=${lat}&lng=${lng}`);
          onChange({ address: place.address, lat, lng });
        } catch {
          onChange({ address: `Current location (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng });
        } finally {
          setResolving(false);
        }
      },
      () => {
        setResolving(false);
        setError("Location permission was denied. Search for the address instead.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  return (
    <div ref={wrap} className="relative">
      <div
        className={cn(
          "flex h-11 items-center gap-2.5 rounded-[10px] border bg-surface pr-1.5 pl-3 shadow-sm transition-[border-color,box-shadow]",
          "focus-within:border-ink/40 focus-within:shadow-[var(--ring)]",
          invalid ? "border-urgent" : "border-line hover:border-line-strong",
        )}
      >
        <span className={cn("h-2.5 w-2.5 shrink-0", kind === "pickup" ? "rounded-full border-[2.5px] border-ink" : "rounded-[3px] bg-ink")} />
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={invalid}
          autoComplete="off"
          value={text}
          placeholder={placeholder}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
            if (value) onChange(null);
          }}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, suggestions.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && suggestions[active]) {
              e.preventDefault();
              void choose(suggestions[active]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-faint"
        />
        {(resolving || isFetching) && <Spinner className="text-faint" />}
        {text && !resolving && (
          <button type="button" aria-label="Clear" onClick={() => { setText(""); onChange(null); setOpen(true); }} className="grid h-8 w-8 place-items-center rounded-lg text-faint hover:bg-surface-3 hover:text-ink">
            <X size={14} />
          </button>
        )}
        {kind === "pickup" && (
          <button type="button" onClick={useMyLocation} title="Use my current location" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink">
            <Crosshair size={17} />
          </button>
        )}
      </div>
      {error && <p className="mt-1.5 text-xs text-urgent">{error}</p>}
      {open && suggestions.length > 0 && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-[calc(100%+6px)] z-20 overflow-hidden rounded-[12px] border border-line bg-surface p-1 shadow-lg">
          {q.length < 2 && <li className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-faint">Popular in Karachi</li>}
          {suggestions.map((s, i) => (
            <li
              key={(s.placeId ?? s.main) + i}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(s)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-[8px] px-2.5 py-2", i === active && "bg-surface-3")}
            >
              <MapPin size={16} className="shrink-0 text-faint" />
              <span className="min-w-0">
                <span className="block truncate text-[13.5px] text-ink">{s.main}</span>
                {s.secondary && <span className="block truncate text-xs text-muted">{s.secondary}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
