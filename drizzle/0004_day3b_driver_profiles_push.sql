CREATE TYPE "public"."document_kind" AS ENUM('profile_photo', 'nic_front', 'nic_back', 'license_front', 'license_back', 'vehicle_photo', 'vehicle_registration', 'selfie');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('verification.submitted', 'verification.approved', 'verification.rejected', 'order.created', 'order.accepted', 'order.arrived', 'order.picked_up', 'order.delivered', 'order.cancelled', 'order.message', 'order.rated');--> statement-breakpoint
CREATE TABLE "device_tokens" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"failure_count" integer DEFAULT 0 NOT NULL,
	"disabled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"title" varchar(120) NOT NULL,
	"body" text NOT NULL,
	"link" text NOT NULL,
	"order_id" integer,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"pushed_at" timestamp with time zone,
	"push_result" varchar(40),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rider_documents" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"rider_id" uuid NOT NULL,
	"kind" "document_kind" NOT NULL,
	"public_id" text NOT NULL,
	"format" varchar(12) NOT NULL,
	"bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "legal_name" varchar(120);--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "cnic_number" varchar(20);--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "license_number" varchar(32);--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "license_expiry" date;--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "vehicle_make" varchar(40);--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "vehicle_model" varchar(40);--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "vehicle_color" varchar(24);--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "vehicle_year" integer;--> statement-breakpoint
ALTER TABLE "riders" ADD COLUMN "profile_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rider_documents" ADD CONSTRAINT "rider_documents_rider_id_users_id_fk" FOREIGN KEY ("rider_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "device_tokens_token_uq" ON "device_tokens" USING btree ("token");--> statement-breakpoint
CREATE INDEX "device_tokens_user_idx" ON "device_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rider_documents_kind_uq" ON "rider_documents" USING btree ("rider_id","kind");