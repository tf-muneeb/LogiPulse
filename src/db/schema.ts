import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["customer", "rider", "admin"]);
export const userStatusEnum = pgEnum("user_status", ["active", "suspended"]);
export const vehicleEnum = pgEnum("vehicle", ["bike", "car", "van"]);
export const orderStatusEnum = pgEnum("order_status", [
  "PENDING",
  "ACCEPTED",
  "PICKED_UP",
  "IN_TRANSIT",
  "DELIVERED",
  "CANCELLED",
]);
// Day 2: Peak Hours. One enum + one column on the existing orders table.
export const priorityEnum = pgEnum("priority", ["NORMAL", "HIGH", "URGENT"]);
export const packageSizeEnum = pgEnum("package_size", ["S", "M", "L"]);
export const messageKindEnum = pgEnum("message_kind", ["text", "system"]);
// Rider onboarding: a rider can only go online once operations has checked their documents.
export const verificationStatusEnum = pgEnum("verification_status", ["unverified", "pending", "verified", "rejected"]);
export const documentKindEnum = pgEnum("document_kind", [
  "profile_photo",
  "nic_front",
  "nic_back",
  "license_front",
  "license_back",
  "vehicle_photo",
  "vehicle_registration",
  "selfie",
]);
export const notificationTypeEnum = pgEnum("notification_type", [
  "verification.submitted",
  "verification.approved",
  "verification.rejected",
  "order.created",
  "order.accepted",
  "order.arrived",
  "order.picked_up",
  "order.delivered",
  "order.cancelled",
  "order.message",
  "order.rated",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 80 }).notNull(),
    email: varchar("email", { length: 160 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    role: roleEnum("role").notNull(),
    phone: varchar("phone", { length: 24 }),
    status: userStatusEnum("status").notNull().default("active"),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`), index("users_role_idx").on(t.role)],
);

export const riders = pgTable(
  "riders",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    vehicle: vehicleEnum("vehicle").notNull().default("bike"),
    plate: varchar("plate", { length: 20 }),
    isOnline: boolean("is_online").notNull().default(false),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    locationAt: timestamp("location_at", { withTimezone: true }),
    rating: real("rating").notNull().default(4.8),
    ratingCount: integer("rating_count").notNull().default(0),
    completedCount: integer("completed_count").notNull().default(0),
    // Document check. Riders start "unverified" and can't go online or accept jobs until verified.
    verificationStatus: verificationStatusEnum("verification_status").notNull().default("unverified"),
    verificationNote: text("verification_note"),
    verificationSubmittedAt: timestamp("verification_submitted_at", { withTimezone: true }),
    verificationReviewedAt: timestamp("verification_reviewed_at", { withTimezone: true }),
    verificationReviewedBy: uuid("verification_reviewed_by"),

    // Driver profile, collected once during onboarding and checked by operations.
    legalName: varchar("legal_name", { length: 120 }),
    cnicNumber: varchar("cnic_number", { length: 20 }),
    licenseNumber: varchar("license_number", { length: 32 }),
    licenseExpiry: date("license_expiry"),
    vehicleMake: varchar("vehicle_make", { length: 40 }),
    vehicleModel: varchar("vehicle_model", { length: 40 }),
    vehicleColor: varchar("vehicle_color", { length: 24 }),
    vehicleYear: integer("vehicle_year"),
    profileUpdatedAt: timestamp("profile_updated_at", { withTimezone: true }),
  },
  (t) => [index("riders_online_idx").on(t.isOnline), index("riders_verification_idx").on(t.verificationStatus)],
);

/**
 * Identity and vehicle documents a rider uploads during onboarding. The image itself lives
 * in Cloudinary as a private ("authenticated") asset — only its id is stored here, and the
 * bytes are streamed back through an authorized route. One row per kind, so re-uploading a
 * document replaces it.
 */
export const riderDocuments = pgTable(
  "rider_documents",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    riderId: uuid("rider_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: documentKindEnum("kind").notNull(),
    publicId: text("public_id").notNull(),
    format: varchar("format", { length: 12 }).notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("rider_documents_kind_uq").on(t.riderId, t.kind)],
);

/**
 * Web-push registrations. One row per browser/device; the unique token is what FCM
 * addresses. A token FCM reports as gone is disabled rather than deleted, so a device that
 * comes back with the same token is simply re-enabled.
 */
export const deviceTokens = pgTable(
  "device_tokens",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    failureCount: integer("failure_count").notNull().default(0),
    disabledAt: timestamp("disabled_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("device_tokens_token_uq").on(t.token), index("device_tokens_user_idx").on(t.userId)],
);

/**
 * The notification record, written before anything is sent. The in-app bell reads this table,
 * so a person who had push disabled still sees what happened; `pushedAt` records whether the
 * device copy went out.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull(),
    title: varchar("title", { length: 120 }).notNull(),
    body: text("body").notNull(),
    link: text("link").notNull(),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    pushedAt: timestamp("pushed_at", { withTimezone: true }),
    pushResult: varchar("push_result", { length: 40 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id),
    riderId: uuid("rider_id").references(() => users.id),
    status: orderStatusEnum("status").notNull().default("PENDING"),
    priority: priorityEnum("priority").notNull().default("NORMAL"),

    pickupAddress: text("pickup_address").notNull(),
    pickupLat: doublePrecision("pickup_lat").notNull(),
    pickupLng: doublePrecision("pickup_lng").notNull(),
    dropAddress: text("drop_address").notNull(),
    dropLat: doublePrecision("drop_lat").notNull(),
    dropLng: doublePrecision("drop_lng").notNull(),

    packageSize: packageSizeEnum("package_size").notNull().default("S"),
    weightKg: real("weight_kg").notNull().default(1),
    notes: text("notes"),
    recipientName: varchar("recipient_name", { length: 80 }).notNull(),
    recipientPhone: varchar("recipient_phone", { length: 24 }).notNull(),

    distanceKm: real("distance_km").notNull(),
    fare: numeric("fare", { precision: 10, scale: 2, mode: "number" }).notNull(),
    surge: real("surge").notNull().default(1),
    deliveryOtp: varchar("delivery_otp", { length: 6 }).notNull(),
    // Optimistic concurrency token, bumped on every write.
    version: integer("version").notNull().default(0),

    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    pickedUpAt: timestamp("picked_up_at", { withTimezone: true }),
    inTransitAt: timestamp("in_transit_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    escalatedAt: timestamp("escalated_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // Smart Nearby Pickup: bounding-box prefilter only scans open requests.
    index("orders_pending_geo_idx")
      .on(t.pickupLat, t.pickupLng)
      .where(sql`${t.status} = 'PENDING'`),
    index("orders_status_priority_idx").on(t.status, t.priority),
    index("orders_customer_idx").on(t.customerId, t.createdAt),
    index("orders_rider_idx").on(t.riderId, t.status),
    index("orders_created_idx").on(t.createdAt),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id").references(() => users.id),
    kind: messageKindEnum("kind").notNull().default("text"),
    body: text("body").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_order_idx").on(t.orderId, t.id)],
);

/**
 * Customer's rating of the rider, one per delivered order. `riders.rating` is the
 * published average these roll up into.
 */
export const ratings = pgTable(
  "ratings",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    riderId: uuid("rider_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stars: integer("stars").notNull(),
    comment: text("comment"),
    ...timestamps,
  },
  (t) => [uniqueIndex("ratings_order_uq").on(t.orderId), index("ratings_rider_idx").on(t.riderId)],
);

/**
 * Append-only log of everything that happens to an order.
 * Drives the live stream (cursor = id), order timelines and the admin activity feed.
 */
export const orderEvents = pgTable(
  "order_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 40 }).notNull(),
    actorId: uuid("actor_id"),
    // Who may see this event on the live stream.
    customerId: uuid("customer_id"),
    riderId: uuid("rider_id"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId, t.id)],
);

export const idempotencyKeys = pgTable("idempotency_keys", {
  key: varchar("key", { length: 80 }).primaryKey(),
  userId: uuid("user_id").notNull(),
  orderId: integer("order_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Rider = typeof riders.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Rating = typeof ratings.$inferSelect;
export type RiderDocument = typeof riderDocuments.$inferSelect;
export type DeviceToken = typeof deviceTokens.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type OrderEvent = typeof orderEvents.$inferSelect;
export type Role = (typeof roleEnum.enumValues)[number];
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type Priority = (typeof priorityEnum.enumValues)[number];
export type PackageSize = (typeof packageSizeEnum.enumValues)[number];
export type VerificationStatus = (typeof verificationStatusEnum.enumValues)[number];
export type DocumentKind = (typeof documentKindEnum.enumValues)[number];
export type NotificationType = (typeof notificationTypeEnum.enumValues)[number];
