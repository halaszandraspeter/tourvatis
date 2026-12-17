ALTER TABLE "person" ADD COLUMN "comes_by_default" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Same as before: members come to new events, crew are added by hand.
UPDATE "person" SET "comes_by_default" = ("role" = 'member');
