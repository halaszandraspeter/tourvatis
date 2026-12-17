CREATE TABLE "event_home_gear" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"bundle_id" uuid NOT NULL,
	"bring" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_home_gear" ADD CONSTRAINT "event_home_gear_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_home_gear" ADD CONSTRAINT "event_home_gear_bundle_id_bundle_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_home_gear_idx" ON "event_home_gear" USING btree ("event_id","bundle_id");