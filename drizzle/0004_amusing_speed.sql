CREATE TYPE "public"."location_type" AS ENUM('practice_room', 'car', 'person_home');--> statement-breakpoint
CREATE TYPE "public"."move_source" AS ENUM('event', 'manual');--> statement-breakpoint
CREATE TABLE "bundle_move" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bundle_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"to_type" "location_type" NOT NULL,
	"to_car_id" uuid,
	"to_person_id" uuid,
	"source" "move_source" NOT NULL,
	"event_id" uuid,
	"note" text,
	"by_person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bundle_move" ADD CONSTRAINT "bundle_move_bundle_id_bundle_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_move" ADD CONSTRAINT "bundle_move_to_car_id_car_id_fk" FOREIGN KEY ("to_car_id") REFERENCES "public"."car"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_move" ADD CONSTRAINT "bundle_move_to_person_id_person_id_fk" FOREIGN KEY ("to_person_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_move" ADD CONSTRAINT "bundle_move_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_move" ADD CONSTRAINT "bundle_move_by_person_id_person_id_fk" FOREIGN KEY ("by_person_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;