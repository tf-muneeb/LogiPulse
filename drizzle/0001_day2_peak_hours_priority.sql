CREATE TYPE "public"."priority" AS ENUM('NORMAL', 'HIGH', 'URGENT');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "priority" "priority" DEFAULT 'NORMAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "escalated_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "orders_status_priority_idx" ON "orders" USING btree ("status","priority");