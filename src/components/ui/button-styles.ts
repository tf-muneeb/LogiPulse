import { cn } from "@/lib/cn";

/* Shared by <Button> and by links styled as buttons. A plain module, so server components can call it. */
export type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "outline";
export type Size = "sm" | "md" | "lg" | "icon" | "icon-sm";

export const variants: Record<Variant, string> = {
  primary: "bg-ink text-bg hover:bg-ink/90 shadow-sm",
  accent: "bg-accent text-accent-ink hover:bg-accent-strong shadow-sm",
  secondary: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2 shadow-sm",
  outline: "bg-transparent text-ink border border-line-strong hover:bg-surface-2",
  ghost: "bg-transparent text-ink-2 hover:bg-surface-3 hover:text-ink",
  danger: "bg-urgent-soft text-urgent border border-urgent-line hover:bg-urgent hover:text-on-urgent",
};

export const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-5 text-[15px] gap-2",
  icon: "h-10 w-10",
  "icon-sm": "h-8 w-8",
};

export const base =
  "relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-[10px] font-medium transition-[background-color,border-color,color,transform,opacity] duration-150 active:scale-[0.98]";

/** Button look for elements that aren't <button>s, e.g. a Link (a link inside a button is invalid HTML). */
export function buttonStyles({ variant = "secondary", size = "md", className }: { variant?: Variant; size?: Size; className?: string } = {}) {
  return cn(base, variants[variant], sizes[size], className);
}
