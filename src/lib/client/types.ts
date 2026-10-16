import type { OrderDTO } from "@/server/orders";
import type { LiveEvent } from "@/server/events";
import type { adminOverview, activityFeed, ridersWithLoad, customersWithLoad, riderEarnings } from "@/server/stats";
import type { getMe } from "@/server/users";
import type { riderRatings } from "@/server/ratings";
import type { getVerification, riderApplication } from "@/server/verification";
import type { ScoreBreakdown } from "@/lib/domain";

export type Order = OrderDTO;
export type OrderDetail = OrderDTO & { timeline: LiveEvent[] };
export type NearbyOrder = OrderDTO & { pickupDistanceKm: number; waitingMin: number; score: ScoreBreakdown };
export type Me = Awaited<ReturnType<typeof getMe>>;
export type Overview = Awaited<ReturnType<typeof adminOverview>>;
export type FeedItem = Awaited<ReturnType<typeof activityFeed>>[number];
export type RiderRow = Awaited<ReturnType<typeof ridersWithLoad>>[number];
export type CustomerRow = Awaited<ReturnType<typeof customersWithLoad>>[number];
export type Earnings = Awaited<ReturnType<typeof riderEarnings>>;
export type RiderRatings = Awaited<ReturnType<typeof riderRatings>>;
export type Verification = Awaited<ReturnType<typeof getVerification>>;
export type AdminVerification = Awaited<ReturnType<typeof riderApplication>>;
export type OrderRating = { stars: number; comment: string | null; at: string };

export type AppNotification = {
  id: number;
  type: string;
  title: string;
  body: string;
  link: string;
  orderId: number | null;
  readAt: string | null;
  pushedAt: string | null;
  createdAt: string;
};
export type NotificationFeed = { items: AppNotification[]; unread: number };
export type DeviceSummary = {
  pushConfigured: boolean;
  devices: { id: number; userAgent: string | null; createdAt: string; lastSeenAt: string; disabled: boolean; failureCount: number; tokenPreview: string }[];
};
export type { LiveEvent };

export type ChatMessage = {
  id: number;
  body: string;
  kind: "text" | "system";
  senderId: string | null;
  senderName: string | null;
  senderRole: string | null;
  createdAt: string;
  readAt: string | null;
};

export type Quote = {
  distanceKm: number;
  etaMin: number;
  fare: number;
  options: Record<"NORMAL" | "HIGH" | "URGENT", number>;
  surge: number;
  demand: { pending: number; onlineRiders: number };
};

export type RouteInfo = { distanceKm: number; durationMin: number; path: { lat: number; lng: number }[] } | null;
