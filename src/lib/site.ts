/** Public site identity, used by metadata, structured data and the marketing pages. */
export const SITE = {
  name: "LogiPulse",
  tagline: "Courier and last-mile delivery, live across Karachi",
  description:
    "Book a same-day courier in Karachi, watch your rider move on a live map and confirm every handover with a one-time code. One live system for customers, riders and operations.",
  /** Absolute origin for canonical URLs and Open Graph. Set NEXT_PUBLIC_SITE_URL in production. */
  url: (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, ""),
  /** Shown in the footer only when configured, so the site never advertises an inbox nobody reads. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || null,
  city: "Karachi",
  credit: "SENTEC · The Engineer's Code 2026 · The Web Forces",
};
