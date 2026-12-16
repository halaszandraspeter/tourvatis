-- XL size, items vs containers, container contents, half-seat boot sizes.
ALTER TYPE "public"."bundle_size" ADD VALUE IF NOT EXISTS 'xlarge';--> statement-breakpoint
CREATE TYPE "public"."gear_kind" AS ENUM('item', 'container');--> statement-breakpoint
ALTER TABLE "bundle" ADD COLUMN "kind" "gear_kind" DEFAULT 'item' NOT NULL;--> statement-breakpoint
ALTER TABLE "car" ALTER COLUMN "trunk_slots" SET DATA TYPE double precision;--> statement-breakpoint
CREATE TABLE "bundle_content" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"container_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
ALTER TABLE "bundle_content" ADD CONSTRAINT "bundle_content_container_id_bundle_id_fk" FOREIGN KEY ("container_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bundle_content" ADD CONSTRAINT "bundle_content_item_id_bundle_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bundle_content_idx" ON "bundle_content" USING btree ("container_id","item_id");--> statement-breakpoint
-- The old free-text content lines become real items inside their bundle, which becomes a container.
CREATE TEMP TABLE "_old_items" AS
	SELECT bi."bundle_id", bi."name", bi."sort", b."home", b."home_person_id", gen_random_uuid() AS "new_id"
	FROM "bundle_item" bi JOIN "bundle" b ON b."id" = bi."bundle_id";--> statement-breakpoint
INSERT INTO "bundle" ("id", "name", "kind", "home", "home_person_id")
	SELECT "new_id", "name", 'item', "home", "home_person_id" FROM "_old_items";--> statement-breakpoint
INSERT INTO "bundle_content" ("container_id", "item_id", "sort")
	SELECT "bundle_id", "new_id", "sort" FROM "_old_items";--> statement-breakpoint
UPDATE "bundle" SET "kind" = 'container' WHERE "id" IN (SELECT "bundle_id" FROM "_old_items");--> statement-breakpoint
DROP TABLE "_old_items";--> statement-breakpoint
DROP TABLE "bundle_item" CASCADE;
