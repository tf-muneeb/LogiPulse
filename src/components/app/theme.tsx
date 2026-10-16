"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  parseThemeMode,
  resolveTheme,
  SYSTEM_DARK_QUERY,
  THEME_COLOR,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type ThemeMode,
} from "@/lib/theme";

export { themeScript } from "@/lib/theme";
export type { ThemeMode, ResolvedTheme };

// Used when storage is blocked (some private modes), so the choice still holds for this tab.
let memoryMode: ThemeMode = "system";

function readMode(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === null ? memoryMode : parseThemeMode(stored);
  } catch {
    return memoryMode;
  }
}

function readResolved(): ResolvedTheme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/** Applies a mode to <html> and the browser chrome. `instant` skips colour transitions for a crisp switch. */
function applyTheme(mode: ThemeMode, instant = false) {
  const root = document.documentElement;
  const resolved = resolveTheme(mode, window.matchMedia(SYSTEM_DARK_QUERY).matches);
  if (instant) root.classList.add("theme-switching");
  root.dataset.theme = resolved;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLOR[resolved]));
  if (instant) requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
}

// One set of window listeners for the whole app, attached while anything uses the theme.
const listeners = new Set<() => void>();
let detach: (() => void) | null = null;
const notify = () => listeners.forEach((l) => l());

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (!detach) {
    const mq = window.matchMedia(SYSTEM_DARK_QUERY);
    const onSystemChange = () => {
      if (readMode() === "system") applyTheme("system");
      notify();
    };
    // Another tab changed the theme: follow it.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_STORAGE_KEY && e.key !== null) return;
      applyTheme(readMode(), true);
      notify();
    };
    mq.addEventListener("change", onSystemChange);
    window.addEventListener("storage", onStorage);
    detach = () => {
      mq.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && detach) {
      detach();
      detach = null;
    }
  };
}

export function useTheme() {
  const mode = useSyncExternalStore(subscribe, readMode, () => "system" as ThemeMode);
  const resolved = useSyncExternalStore(subscribe, readResolved, () => "light" as ResolvedTheme);
  const setMode = useCallback((m: ThemeMode) => {
    memoryMode = m;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, m);
    } catch {}
    applyTheme(m, true);
    notify();
  }, []);
  const toggle = useCallback(() => setMode(readResolved() === "dark" ? "light" : "dark"), [setMode]);
  return { mode, resolved, setMode, toggle };
}

/** Mounted once at the root: keeps following the OS and other tabs on every page, even ones without theme controls. */
export function ThemeSync() {
  useTheme();
  useEffect(() => applyTheme(readMode()), []);
  return null;
}
