-- Moves: steps become move / pack / soundcheck / show / custom; cars, seats and gear belong to a
-- move step instead of a leg; own travel is stored per move. Existing data is converted:
--   meet → move homes → practice room (people), drive_out → move practice room → venue (both),
--   drive_back → move venue → practice room (both), finish → move practice room → homes (people),
--   load / load_in / load_out / unload → pack.
-- Home pickups / drop-offs of the old legs become cars on the gathering / going-home moves.

CREATE TYPE "public"."move_place" AS ENUM('homes', 'practice_room', 'venue', 'custom');--> statement-breakpoint
CREATE TYPE "public"."move_cargo" AS ENUM('people', 'gear', 'both');--> statement-breakpoint

-- ---------- steps ----------
ALTER TABLE "event_step" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "template_step" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "move_from" "move_place";--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "move_to" "move_place";--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "cargo" "move_cargo";--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "place_address" text;--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "place_lat" double precision;--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "place_lng" double precision;--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "computed_min" integer;--> statement-breakpoint
ALTER TABLE "event_step" ADD COLUMN "manifest_own" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "template_step" ADD COLUMN "move_from" "move_place";--> statement-breakpoint
ALTER TABLE "template_step" ADD COLUMN "move_to" "move_place";--> statement-breakpoint
ALTER TABLE "template_step" ADD COLUMN "cargo" "move_cargo";--> statement-breakpoint

UPDATE "event_step" SET "move_from" = 'homes', "move_to" = 'practice_room', "cargo" = 'people', "manifest_own" = true WHERE "kind" = 'meet';--> statement-breakpoint
UPDATE "event_step" SET "move_from" = 'practice_room', "move_to" = 'venue', "cargo" = 'both', "manifest_own" = true WHERE "kind" = 'drive_out';--> statement-breakpoint
UPDATE "event_step" SET "move_from" = 'venue', "move_to" = 'practice_room', "cargo" = 'both' WHERE "kind" = 'drive_back';--> statement-breakpoint
UPDATE "event_step" SET "move_from" = 'practice_room', "move_to" = 'homes', "cargo" = 'people' WHERE "kind" = 'finish';--> statement-breakpoint
UPDATE "event_step" SET "label" = 'Hazaindulás' WHERE "kind" = 'finish' AND "label" = 'Vége';--> statement-breakpoint
UPDATE "template_step" SET "label" = 'Hazaindulás' WHERE "kind" = 'finish' AND "label" = 'Vége';--> statement-breakpoint
UPDATE "event_step" s SET "manifest_own" = (e."return_mode" = 'custom') FROM "event" e WHERE s."event_id" = e."id" AND s."kind" IN ('drive_back', 'finish');--> statement-breakpoint
UPDATE "event_step" s SET "computed_min" = e."drive_out_min" FROM "event" e WHERE s."event_id" = e."id" AND s."kind" = 'drive_out';--> statement-breakpoint
UPDATE "event_step" s SET "computed_min" = e."drive_back_min" FROM "event" e WHERE s."event_id" = e."id" AND s."kind" = 'drive_back';--> statement-breakpoint
UPDATE "template_step" SET "move_from" = 'homes', "move_to" = 'practice_room', "cargo" = 'people' WHERE "kind" = 'meet';--> statement-breakpoint
UPDATE "template_step" SET "move_from" = 'practice_room', "move_to" = 'venue', "cargo" = 'both' WHERE "kind" = 'drive_out';--> statement-breakpoint
UPDATE "template_step" SET "move_from" = 'venue', "move_to" = 'practice_room', "cargo" = 'both' WHERE "kind" = 'drive_back';--> statement-breakpoint
UPDATE "template_step" SET "move_from" = 'practice_room', "move_to" = 'homes', "cargo" = 'people' WHERE "kind" = 'finish';--> statement-breakpoint
UPDATE "event_step" SET "kind" = CASE WHEN "kind" IN ('meet', 'drive_out', 'drive_back', 'finish') THEN 'move' WHEN "kind" IN ('load', 'load_in', 'load_out', 'unload') THEN 'pack' ELSE "kind" END;--> statement-breakpoint
UPDATE "template_step" SET "kind" = CASE WHEN "kind" IN ('meet', 'drive_out', 'drive_back', 'finish') THEN 'move' WHEN "kind" IN ('load', 'load_in', 'load_out', 'unload') THEN 'pack' ELSE "kind" END;--> statement-breakpoint
DROP TYPE "public"."step_kind";--> statement-breakpoint
CREATE TYPE "public"."step_kind" AS ENUM('move', 'pack', 'soundcheck', 'show', 'custom');--> statement-breakpoint
ALTER TABLE "event_step" ALTER COLUMN "kind" SET DATA TYPE "public"."step_kind" USING "kind"::"public"."step_kind";--> statement-breakpoint
ALTER TABLE "template_step" ALTER COLUMN "kind" SET DATA TYPE "public"."step_kind" USING "kind"::"public"."step_kind";--> statement-breakpoint

-- Events that have cars but no matching travel step get one (outbound first, return last).
INSERT INTO "event_step" ("event_id", "kind", "label", "duration_min", "buffer_min", "move_from", "move_to", "cargo", "manifest_own", "sort")
SELECT DISTINCT c."event_id", 'move'::"step_kind", 'Utazás a helyszínre', 60, 15, 'practice_room'::"move_place", 'venue'::"move_place", 'both'::"move_cargo", true, -1
FROM "event_car" c
WHERE c."leg" = 'out' AND NOT EXISTS (
  SELECT 1 FROM "event_step" s WHERE s."event_id" = c."event_id" AND s."move_from" = 'practice_room' AND s."move_to" = 'venue'
);--> statement-breakpoint
INSERT INTO "event_step" ("event_id", "kind", "label", "duration_min", "buffer_min", "move_from", "move_to", "cargo", "manifest_own", "sort")
SELECT DISTINCT c."event_id", 'move'::"step_kind", 'Utazás vissza', 60, 15, 'venue'::"move_place", 'practice_room'::"move_place", 'both'::"move_cargo", true, 1000
FROM "event_car" c
WHERE c."leg" = 'back' AND NOT EXISTS (
  SELECT 1 FROM "event_step" s WHERE s."event_id" = c."event_id" AND s."move_from" = 'venue' AND s."move_to" = 'practice_room'
);--> statement-breakpoint

-- ---------- own travel per move ----------
CREATE TABLE "person_move" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"step_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"travel_min" integer,
	"travel_note" text
);--> statement-breakpoint
ALTER TABLE "person_move" ADD CONSTRAINT "person_move_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_move" ADD CONSTRAINT "person_move_step_id_event_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."event_step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_move" ADD CONSTRAINT "person_move_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "person_move_step_person_idx" ON "person_move" USING btree ("step_id","person_id");--> statement-breakpoint
INSERT INTO "person_move" ("event_id", "step_id", "person_id", "travel_min", "travel_note")
SELECT ep."event_id", s."id", ep."person_id", ep."travel_min", ep."travel_note"
FROM "event_person" ep
JOIN "event_step" s ON s."event_id" = ep."event_id" AND s."move_from" = 'homes' AND s."move_to" = 'practice_room'
WHERE ep."travel_min" IS NOT NULL OR ep."travel_note" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "event_person" DROP COLUMN "travel_min";--> statement-breakpoint
ALTER TABLE "event_person" DROP COLUMN "travel_note";--> statement-breakpoint

-- ---------- cars per move ----------
ALTER TABLE "event_car" ADD COLUMN "step_id" uuid;--> statement-breakpoint
ALTER TABLE "event_car" ADD COLUMN "route_min" integer;--> statement-breakpoint
-- The old one-car-per-leg rule must go before home pickups are copied onto the gathering / going-home moves.
DROP INDEX "event_car_leg_car_idx";--> statement-breakpoint
UPDATE "event_car" c SET "step_id" = (
  SELECT s."id" FROM "event_step" s
  WHERE s."event_id" = c."event_id"
    AND s."move_from" = (CASE c."leg" WHEN 'out' THEN 'practice_room' ELSE 'venue' END)::"move_place"
    AND s."move_to" = (CASE c."leg" WHEN 'out' THEN 'venue' ELSE 'practice_room' END)::"move_place"
  ORDER BY s."sort" LIMIT 1
);--> statement-breakpoint
-- Home pickups (outbound) become cars on the gathering move …
INSERT INTO "event_car" ("event_id", "leg", "step_id", "car_id", "driver_id", "sort")
SELECT c."event_id", 'out', g."id", c."car_id", c."driver_id", c."sort"
FROM "event_car" c
JOIN "event_step" g ON g."event_id" = c."event_id" AND g."move_from" = 'homes' AND g."move_to" = 'practice_room'
WHERE c."leg" = 'out' AND EXISTS (SELECT 1 FROM "event_seat" x WHERE x."event_car_id" = c."id" AND x."stop" = 'home');--> statement-breakpoint
INSERT INTO "event_seat" ("event_car_id", "person_id", "stop", "sort")
SELECT nc."id", x."person_id", 'home', x."sort"
FROM "event_seat" x
JOIN "event_car" c ON c."id" = x."event_car_id" AND c."leg" = 'out'
JOIN "event_step" g ON g."event_id" = c."event_id" AND g."move_from" = 'homes' AND g."move_to" = 'practice_room'
JOIN "event_car" nc ON nc."step_id" = g."id" AND nc."car_id" = c."car_id"
WHERE x."stop" = 'home';--> statement-breakpoint
-- … and home drop-offs (return) cars on the going-home move.
INSERT INTO "event_car" ("event_id", "leg", "step_id", "car_id", "driver_id", "sort")
SELECT c."event_id", 'back', h."id", c."car_id", c."driver_id", c."sort"
FROM "event_car" c
JOIN "event_step" h ON h."event_id" = c."event_id" AND h."move_from" = 'practice_room' AND h."move_to" = 'homes'
WHERE c."leg" = 'back' AND c."step_id" IS DISTINCT FROM h."id" AND EXISTS (SELECT 1 FROM "event_seat" x WHERE x."event_car_id" = c."id" AND x."stop" = 'home');--> statement-breakpoint
INSERT INTO "event_seat" ("event_car_id", "person_id", "stop", "sort")
SELECT nc."id", x."person_id", 'home', x."sort"
FROM "event_seat" x
JOIN "event_car" c ON c."id" = x."event_car_id" AND c."leg" = 'back'
JOIN "event_step" h ON h."event_id" = c."event_id" AND h."move_from" = 'practice_room' AND h."move_to" = 'homes'
JOIN "event_car" nc ON nc."step_id" = h."id" AND nc."car_id" = c."car_id"
WHERE x."stop" = 'home' AND c."step_id" IS DISTINCT FROM h."id";--> statement-breakpoint
-- On the band moves those people now simply ride along from the practice room.
UPDATE "event_seat" x SET "stop" = 'none'
FROM "event_car" c
JOIN "event_step" s ON s."id" = c."step_id"
WHERE x."event_car_id" = c."id" AND x."stop" = 'home' AND s."move_from" <> 'homes' AND s."move_to" <> 'homes';--> statement-breakpoint
UPDATE "event_seat" SET "offset_min" = NULL;--> statement-breakpoint
DELETE FROM "event_car" WHERE "step_id" IS NULL;--> statement-breakpoint

-- ---------- gear per move ----------
ALTER TABLE "event_bundle" ADD COLUMN "step_id" uuid;--> statement-breakpoint
UPDATE "event_bundle" b SET "step_id" = c."step_id" FROM "event_car" c WHERE b."event_car_id" = c."id";--> statement-breakpoint
DELETE FROM "event_bundle" WHERE "step_id" IS NULL;--> statement-breakpoint
DROP INDEX "event_bundle_leg_bundle_idx";--> statement-breakpoint
ALTER TABLE "event_bundle" DROP COLUMN "leg";--> statement-breakpoint
ALTER TABLE "event_bundle" ALTER COLUMN "step_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "event_bundle" ADD CONSTRAINT "event_bundle_step_id_event_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."event_step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_bundle_step_bundle_idx" ON "event_bundle" USING btree ("step_id","bundle_id");--> statement-breakpoint

ALTER TABLE "event_car" DROP COLUMN "leg";--> statement-breakpoint
ALTER TABLE "event_car" DROP COLUMN "seg_a_min";--> statement-breakpoint
ALTER TABLE "event_car" DROP COLUMN "seg_b_min";--> statement-breakpoint
ALTER TABLE "event_car" ALTER COLUMN "step_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "event_car" ALTER COLUMN "car_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "event_car" ADD CONSTRAINT "event_car_step_id_event_step_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."event_step"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_car_step_car_idx" ON "event_car" USING btree ("step_id","car_id");--> statement-breakpoint

-- ---------- event ----------
ALTER TABLE "event" DROP COLUMN "drive_out_min";--> statement-breakpoint
ALTER TABLE "event" DROP COLUMN "drive_back_min";--> statement-breakpoint
ALTER TABLE "event" DROP COLUMN "return_mode";--> statement-breakpoint
DROP TYPE "public"."return_mode";--> statement-breakpoint
DROP TYPE "public"."leg";
