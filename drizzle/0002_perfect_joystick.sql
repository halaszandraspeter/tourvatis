CREATE TABLE "event_person" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"attending" boolean DEFAULT true NOT NULL,
	"goes_direct" boolean DEFAULT false NOT NULL,
	"travel_mode" "travel_mode",
	"origin_address" text,
	"origin_lat" double precision,
	"origin_lng" double precision,
	"travel_min" integer,
	"travel_note" text
);
--> statement-breakpoint
CREATE TABLE "route_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"duration_sec" integer,
	"distance_m" integer,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "drive_out_min" integer;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "drive_back_min" integer;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "routes_computed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "routes_note" text;--> statement-breakpoint
ALTER TABLE "event_person" ADD CONSTRAINT "event_person_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_person" ADD CONSTRAINT "event_person_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_person_event_person_idx" ON "event_person" USING btree ("event_id","person_id");