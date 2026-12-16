-- XL size, items vs containers, container contents, half-seat boot sizes.
-- Written to be safe to re-run: an earlier attempt may have applied part of it.
ALTER TYPE "public"."bundle_size" ADD VALUE IF NOT EXISTS 'xlarge';--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."gear_kind" AS ENUM('item', 'container');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
ALTER TABLE "bundle" ADD COLUMN IF NOT EXISTS "kind" "gear_kind" DEFAULT 'item' NOT NULL;--> statement-breakpoint
ALTER TABLE "car" ALTER COLUMN "trunk_slots" SET DATA TYPE double precision;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bundle_content" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"container_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "bundle_content" ADD CONSTRAINT "bundle_content_container_id_bundle_id_fk" FOREIGN KEY ("container_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "bundle_content" ADD CONSTRAINT "bundle_content_item_id_bundle_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bundle_content_idx" ON "bundle_content" USING btree ("container_id","item_id");--> statement-breakpoint
-- The old free-text content lines become real items inside their bundle, which becomes a
-- container. One statement, so it is all-or-nothing even without a surrounding transaction.
DO $$ BEGIN
	IF to_regclass('public.bundle_item') IS NOT NULL THEN
		ALTER TABLE "bundle_item" ADD COLUMN IF NOT EXISTS "new_id" uuid DEFAULT gen_random_uuid() NOT NULL;
		INSERT INTO "bundle" ("id", "name", "kind", "home", "home_person_id")
			SELECT bi."new_id", bi."name", 'item', b."home", b."home_person_id"
			FROM "bundle_item" bi JOIN "bundle" b ON b."id" = bi."bundle_id";
		INSERT INTO "bundle_content" ("container_id", "item_id", "sort")
			SELECT bi."bundle_id", bi."new_id", bi."sort" FROM "bundle_item" bi;
		UPDATE "bundle" SET "kind" = 'container' WHERE "id" IN (SELECT "bundle_id" FROM "bundle_item");
		DROP TABLE "bundle_item" CASCADE;
	END IF;
END $$;
