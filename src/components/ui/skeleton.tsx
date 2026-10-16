import { cn } from "@/lib/cn";

/** `inline` renders a <span>, for placeholders inside text elements (<p>, headings), where a <div> is invalid HTML and breaks hydration. */
export function Skeleton({ className, inline }: { className?: string; inline?: boolean }) {
  if (inline) return <span className={cn("skeleton inline-block h-4 align-middle", className)} aria-hidden />;
  return <div className={cn("skeleton h-4", className)} aria-hidden />;
}
