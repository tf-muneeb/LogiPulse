/**
 * Theme rules shared by the pre-paint script and the React hook, so first paint
 * and hydrated UI always agree. Framework-free so it can be unit tested.
 */
export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "lp-theme";
export const THEME_MODES: ThemeMode[] = ["light", "dark", "system"];
export const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";

/** Browser chrome (address bar) colour per theme. Must match --bg in globals.css. */
export const THEME_COLOR: Record<ResolvedTheme, string> = { light: "#f1f2f4", dark: "#0b0c0f" };

/** Anything unknown or missing (first visit, tampered storage) means "follow the system". */
export function parseThemeMode(value: unknown): ThemeMode {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function resolveTheme(mode: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  if (mode === "system") return systemPrefersDark ? "dark" : "light";
  return mode;
}

/**
 * Inline, render-blocking script: sets data-theme before first paint (no flash of the wrong
 * theme) and points the browser's theme-color at the chosen theme rather than the OS one.
 */
export const themeScript = `(function(){var d=document.documentElement;function c(r){var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)m[i].setAttribute('content',r==='dark'?'${THEME_COLOR.dark}':'${THEME_COLOR.light}')}try{var m=localStorage.getItem('${THEME_STORAGE_KEY}');if(m!=='light'&&m!=='dark')m='system';var r=m==='system'?(matchMedia('${SYSTEM_DARK_QUERY}').matches?'dark':'light'):m;d.dataset.theme=r;c(r);document.addEventListener('DOMContentLoaded',function(){c(d.dataset.theme)})}catch(e){d.dataset.theme='light'}})()`;
