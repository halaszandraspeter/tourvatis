CREATE TYPE "public"."start_mode" AS ENUM('practice_room', 'previous_event', 'custom');--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "start_mode" "start_mode" DEFAULT 'practice_room' NOT NULL;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "previous_event_id" uuid;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "start_address" text;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "start_lat" double precision;--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "start_lng" double precision;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_previous_event_id_event_id_fk" FOREIGN KEY ("previous_event_id") REFERENCES "public"."event"("id") ON DELETE set null ON UPDATE no action;