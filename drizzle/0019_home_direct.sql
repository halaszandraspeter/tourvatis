ALTER TABLE "event_person" ADD COLUMN "home_direct" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Until now "goes direct" covered both ways: keep that for existing events.
UPDATE "event_person" SET "home_direct" = "goes_direct";
