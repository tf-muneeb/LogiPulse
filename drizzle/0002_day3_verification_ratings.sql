CREATE TYPE "public"."document_kind" AS ENUM('nic_front', 'nic_back', 'license', 'vehicle_photo', 'selfie');--> statement-breakpoint
CREATE TYPE "public"."verification_status" AS ENUM('unverified', 'pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TABLE "ratings" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"customer_id" uuid NOT NULL,
	"rider_id" uuid NOT NULL,
	"stars" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rider_documents" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"rider_id" uuid NOT NULL,
	"kind" "document_kind" NOT NULL,
	"mime" varchar(40) NOT NULL,
	"bytes" integer NOT NULL,
	"data" text NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "rating_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "verification_status" "verification_status" DEFAULT 'unverified' NOT NULL;--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "verification_note" text;--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "verification_submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "verification_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "verification_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_customer_id_users_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_rider_id_users_id_fk" FOREIGN KEY ("rider_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rider_documents" ADD CONSTRAINT "rider_documents_rider_id_users_id_fk" FOREIGN KEY ("rider_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ratings_order_uq" ON "ratings" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "ratings_rider_idx" ON "ratings" USING btree ("rider_id");--> statement-breakpoint
CREATE UNIQUE INDEX "rider_documents_kind_uq" ON "rider_documents" USING btree ("rider_id","kind");--> statement-breakpoint
CREATE INDEX "riders_verification_idx" ON "riders" USING btree ("verification_status");--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_stars_range" CHECK ("stars" between 1 and 5);--> statement-breakpoint
-- Riders that existed before the document check was introduced stay able to work.
UPDATE "riders" SET "verification_status" = 'verified', "verification_reviewed_at" = now() WHERE "verification_status" = 'unverified';
