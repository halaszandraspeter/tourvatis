ALTER TABLE "bundle" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "event_seat" ADD COLUMN "stop_address" text;--> statement-breakpoint
ALTER TABLE "event_seat" ADD COLUMN "stop_lat" double precision;--> statement-breakpoint
ALTER TABLE "event_seat" ADD COLUMN "stop_lng" double precision;--> statement-breakpoint
ALTER TABLE "bundle" ADD CONSTRAINT "bundle_owner_id_person_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;