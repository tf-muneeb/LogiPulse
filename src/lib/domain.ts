/**
 * Shared, framework-free domain rules. Imported by both the server (enforcement)
 * and the client (display), so the two can never disagree.
 */
import type { DocumentKind, OrderStatus, PackageSize, Priority, VerificationStatus } from "@/db/schema";

export type { OrderStatus, Priority, PackageSize, VerificationStatus, DocumentKind };

export const STATUSES: OrderStatus[] = ["PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED", "CANCELLED"];
export const PRIORITIES: Priority[] = ["URGENT", "HIGH", "NORMAL"];
export const ACTIVE_STATUSES: OrderStatus[] = ["ACCEPTED", "PICKED_UP", "IN_TRANSIT"];
export const OPEN_STATUSES: OrderStatus[] = ["PENDING", ...ACTIVE_STATUSES];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Pending",
  ACCEPTED: "Rider assigned",
  PICKED_UP: "Picked up",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export const PRIORITY_LABEL: Record<Priority, string> = { NORMAL: "Normal", HIGH: "High", URGENT: "Urgent" };

/** Rider-driven transitions. Anything not listed here is rejected by the server. */
export const RIDER_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  ACCEPTED: "PICKED_UP",
  PICKED_UP: "IN_TRANSIT",
  IN_TRANSIT: "DELIVERED",
};

export const RIDER_ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  ACCEPTED: "Confirm pickup",
  PICKED_UP: "Start delivery",
  IN_TRANSIT: "Complete delivery",
};

/** Progress index used by timelines and progress bars (cancelled = -1). */
export function statusStep(s: OrderStatus) {
  return s === "CANCELLED" ? -1 : ["PENDING", "ACCEPTED", "PICKED_UP", "IN_TRANSIT", "DELIVERED"].indexOf(s);
}

export const MAX_ACTIVE_JOBS_PER_RIDER = 3;
/** Share of each fare the rider keeps. */
export const RIDER_SHARE = 0.8;
export const riderEarning = (fare: number) => fare * RIDER_SHARE;

export const orderCode = (id: number) => `LP-${1000 + id}`;
const MAX_ORDER_ID = 2_147_483_647; // Postgres serial

/** "LP-1042" (any case, dash optional) or a bare numeric id. Null for anything that can't be an order. */
export function parseOrderCode(code: string): number | null {
  const s = code.trim();
  const m = /^LP-?(\d{1,10})$/i.exec(s);
  const n = m ? Number(m[1]) - 1000 : /^\d{1,10}$/.test(s) ? Number(s) : 0;
  return n > 0 && n <= MAX_ORDER_ID ? n : null;
}

/** Shareable public tracking path. The key is an HMAC issued by the server. */
export const trackingPath = (code: string, key: string) => `/track/${code}?k=${encodeURIComponent(key)}`;

// ---------------------------------------------------------------------------
// Driver onboarding: profile + document check before a rider may work
// ---------------------------------------------------------------------------
/** Photographs operations must see before a driver can be approved. */
export const REQUIRED_DOCS: DocumentKind[] = ["profile_photo", "nic_front", "nic_back", "license_front", "license_back", "vehicle_photo"];
/** Helpful, not blocking: a driver can submit without these. */
export const OPTIONAL_DOCS: DocumentKind[] = ["vehicle_registration", "selfie"];
export const ALL_DOCS: DocumentKind[] = [...REQUIRED_DOCS, ...OPTIONAL_DOCS];

const DOC_LABEL: Record<DocumentKind, string> = {
  profile_photo: "Profile photo",
  nic_front: "CNIC front",
  nic_back: "CNIC back",
  license_front: "Driving licence front",
  license_back: "Driving licence back",
  vehicle_photo: "Vehicle with number plate",
  vehicle_registration: "Vehicle registration book",
  selfie: "Selfie holding your CNIC",
};

const DOC_HINT: Record<DocumentKind, string> = {
  profile_photo: "A clear head-and-shoulders photo. Customers see this one.",
  nic_front: "All four corners visible, no glare on the hologram.",
  nic_back: "The side with your address and expiry date.",
  license_front: "The side with your photo and licence number.",
  license_back: "The side with the vehicle categories you may drive.",
  vehicle_photo: "Stand back far enough that the number plate is readable.",
  vehicle_registration: "The registration book page showing the number plate.",
  selfie: "Your face and your CNIC in the same frame.",
};

export const docLabel = (k: DocumentKind) => DOC_LABEL[k];
export const docHint = (k: DocumentKind) => DOC_HINT[k];
export const isDocRequired = (k: DocumentKind) => REQUIRED_DOCS.includes(k);

export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  unverified: "Profile incomplete",
  pending: "Awaiting approval",
  verified: "Approved",
  rejected: "Rejected",
};

/** The text fields a driver profile needs before it can be submitted. */
export type DriverProfile = {
  legalName: string | null;
  phone: string | null;
  cnicNumber: string | null;
  licenseNumber: string | null;
  licenseExpiry: string | null;
  vehicle: string | null;
  vehicleMake: string | null;
  vehicleModel: string | null;
  vehicleColor: string | null;
  vehicleYear: number | null;
  plate: string | null;
};

export const PROFILE_FIELD_LABEL: Record<keyof DriverProfile, string> = {
  legalName: "Full legal name",
  phone: "Phone number",
  cnicNumber: "CNIC number",
  licenseNumber: "Driving licence number",
  licenseExpiry: "Licence expiry date",
  vehicle: "Vehicle type",
  vehicleMake: "Vehicle make",
  vehicleModel: "Vehicle model",
  vehicleColor: "Vehicle colour",
  vehicleYear: "Manufacturing year",
  plate: "Number plate",
};

export const PROFILE_FIELDS = Object.keys(PROFILE_FIELD_LABEL) as (keyof DriverProfile)[];

/** CNIC as printed on the card: 00000-0000000-0. */
export const CNIC_PATTERN = /^\d{5}-\d{7}-\d$/;
export const VEHICLE_YEAR_MIN = 1980;
export const vehicleYearMax = (now = new Date()) => now.getFullYear() + 1;

/** Which required profile fields are still blank. */
export function missingProfileFields(p: Partial<DriverProfile>): (keyof DriverProfile)[] {
  return PROFILE_FIELDS.filter((f) => {
    const v = p[f];
    return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
  });
}

/** A licence that has run out makes a driver ineligible, approved or not. */
export function licenseExpired(expiry: string | null | undefined, now = new Date()) {
  if (!expiry) return false;
  const end = new Date(`${expiry}T23:59:59`);
  return Number.isFinite(end.getTime()) && end.getTime() < now.getTime();
}

export function licenseExpiringSoon(expiry: string | null | undefined, days = 30, now = new Date()) {
  if (!expiry || licenseExpired(expiry, now)) return false;
  const end = new Date(`${expiry}T23:59:59`).getTime();
  return end - now.getTime() < days * 86_400_000;
}

// ---------------------------------------------------------------------------
// Ratings: a published average that resists a single bad (or lucky) first review
// ---------------------------------------------------------------------------
/** Each rider starts out credited with PRIOR_WEIGHT reviews at PRIOR_RATING. */
export const RATING_PRIOR = { weight: 5, value: 4.6 };
export const MIN_STARS = 1;
export const MAX_STARS = 5;

export function blendedRating(sumStars: number, count: number) {
  const avg = (RATING_PRIOR.value * RATING_PRIOR.weight + sumStars) / (RATING_PRIOR.weight + count);
  return Math.round(avg * 100) / 100;
}

export const STAR_LABEL: Record<number, string> = {
  1: "Bad",
  2: "Poor",
  3: "Okay",
  4: "Good",
  5: "Excellent",
};

// ---------------------------------------------------------------------------
// Pricing (PKR)
// ---------------------------------------------------------------------------
export const PRICING = {
  base: 120,
  perKm: 38,
  size: { S: 0, M: 70, L: 180 } satisfies Record<PackageSize, number>,
  priority: { NORMAL: 1, HIGH: 1.25, URGENT: 1.6 } satisfies Record<Priority, number>,
  minFare: 180,
};

export function quoteFare(opts: { distanceKm: number; size: PackageSize; priority: Priority; surge: number }) {
  const raw =
    (PRICING.base + PRICING.perKm * opts.distanceKm * 1.32 + PRICING.size[opts.size]) *
    PRICING.priority[opts.priority] *
    opts.surge;
  return Math.max(PRICING.minFare, Math.round(raw / 10) * 10);
}

/** Surge from live demand (open requests) vs supply (online riders). */
export function computeSurge(pending: number, onlineRiders: number) {
  const ratio = pending / Math.max(onlineRiders, 1);
  if (ratio <= 1.2) return 1;
  return Math.min(1.8, Math.round((1 + (ratio - 1.2) * 0.18) * 20) / 20);
}

// ---------------------------------------------------------------------------
// Dispatch Brain: explainable score that blends distance, priority and waiting time.
// ---------------------------------------------------------------------------
export const SCORE_WEIGHTS = { distance: 0.45, priority: 0.4, wait: 0.15 };
const PRIORITY_VALUE: Record<Priority, number> = { NORMAL: 0.15, HIGH: 0.6, URGENT: 1 };

export type ScoreBreakdown = {
  total: number;
  distance: number;
  priority: number;
  wait: number;
};

export function dispatchScore(distanceKm: number, priority: Priority, waitingMin: number): ScoreBreakdown {
  // Closeness decays smoothly: 0 km = 1, 3 km ≈ 0.47, 8 km ≈ 0.13.
  const d = Math.exp(-distanceKm / 4);
  const p = PRIORITY_VALUE[priority];
  const w = Math.min(waitingMin / 25, 1);
  const distance = d * SCORE_WEIGHTS.distance * 100;
  const prio = p * SCORE_WEIGHTS.priority * 100;
  const wait = w * SCORE_WEIGHTS.wait * 100;
  return {
    total: Math.round(distance + prio + wait),
    distance: Math.round(distance),
    priority: Math.round(prio),
    wait: Math.round(wait),
  };
}

// ---------------------------------------------------------------------------
// Peak Hours auto-escalation + SLA targets (minutes waiting for a rider)
// ---------------------------------------------------------------------------
export const ESCALATION = {
  normalToHighMin: 12,
  highToUrgentMin: 20,
};

export const PICKUP_SLA_MIN: Record<Priority, number> = { URGENT: 6, HIGH: 12, NORMAL: 25 };

export function slaState(priority: Priority, waitingMin: number): "ok" | "risk" | "breached" {
  const sla = PICKUP_SLA_MIN[priority];
  if (waitingMin >= sla) return "breached";
  if (waitingMin >= sla * 0.7) return "risk";
  return "ok";
}
