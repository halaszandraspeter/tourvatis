CREATE TYPE "public"."leg" AS ENUM('out', 'back');--> statement-breakpoint
CREATE TYPE "public"."return_mode" AS ENUM('mirror', 'custom');--> statement-breakpoint
CREATE TYPE "public"."seat_stop" AS ENUM('none', 'home', 'enroute');--> statement-breakpoint
CREATE TABLE "event_bundle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"leg" "leg" NOT NULL,
	"bundle_id" uuid NOT NULL,
	"event_car_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_car" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"leg" "leg" NOT NULL,
	"car_id" uuid NOT NULL,
	"driver_id" uuid,
	"seg_a_min" integer,
	"seg_b_min" integer,
	"route_note" text,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_seat" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_car_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"stop" "seat_stop" DEFAULT 'none' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"offset_min" integer
);
--> statement-breakpoint
ALTER TABLE "event" ADD COLUMN "return_mode" "return_mode" DEFAULT 'mirror' NOT NULL;--> statement-breakpoint
ALTER TABLE "route_cache" ADD COLUMN "extra" text;--> statement-breakpoint
ALTER TABLE "event_bundle" ADD CONSTRAINT "event_bundle_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_bundle" ADD CONSTRAINT "event_bundle_bundle_id_bundle_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_bundle" ADD CONSTRAINT "event_bundle_event_car_id_event_car_id_fk" FOREIGN KEY ("event_car_id") REFERENCES "public"."event_car"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_car" ADD CONSTRAINT "event_car_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_car" ADD CONSTRAINT "event_car_car_id_car_id_fk" FOREIGN KEY ("car_id") REFERENCES "public"."car"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_car" ADD CONSTRAINT "event_car_driver_id_person_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_seat" ADD CONSTRAINT "event_seat_event_car_id_event_car_id_fk" FOREIGN KEY ("event_car_id") REFERENCES "public"."event_car"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_seat" ADD CONSTRAINT "event_seat_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_bundle_leg_bundle_idx" ON "event_bundle" USING btree ("event_id","leg","bundle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_car_leg_car_idx" ON "event_car" USING btree ("event_id","leg","car_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_seat_car_person_idx" ON "event_seat" USING btree ("event_car_id","person_id");