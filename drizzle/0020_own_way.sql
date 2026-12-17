ALTER TABLE "event_car" ADD COLUMN "own_way" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "event_person" ADD COLUMN "there_step_id" uuid;--> statement-breakpoint
ALTER TABLE "event_person" ADD COLUMN "back_step_id" uuid;--> statement-breakpoint
ALTER TABLE "event_person" ADD CONSTRAINT "event_person_there_step_id_event_step_id_fk" FOREIGN KEY ("there_step_id") REFERENCES "public"."event_step"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_person" ADD CONSTRAINT "event_person_back_step_id_event_step_id_fk" FOREIGN KEY ("back_step_id") REFERENCES "public"."event_step"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Straight to the venue = own way on the last move into the venue before the concert.
UPDATE "event_person" ep SET "there_step_id" = (
  SELECT s."id" FROM "event_step" s
  WHERE s."event_id" = ep."event_id" AND s."kind" = 'move' AND s."move_to" = 'venue'
    AND s."sort" < COALESCE((SELECT min(x."sort") FROM "event_step" x WHERE x."event_id" = ep."event_id" AND x."kind" = 'show'), 2147483647)
  ORDER BY s."sort" DESC LIMIT 1)
WHERE ep."goes_direct";
--> statement-breakpoint
-- Home straight from the venue = own way on the first move leaving the venue after the concert.
UPDATE "event_person" ep SET "back_step_id" = (
  SELECT s."id" FROM "event_step" s
  WHERE s."event_id" = ep."event_id" AND s."kind" = 'move' AND s."move_from" = 'venue'
    AND s."sort" > COALESCE((SELECT min(x."sort") FROM "event_step" x WHERE x."event_id" = ep."event_id" AND x."kind" = 'show'), -1)
  ORDER BY s."sort" LIMIT 1)
WHERE ep."home_direct";
--> statement-breakpoint
-- A way of travelling chosen and no car on the gathering (or, without one, the first trip): own way there.
UPDATE "event_person" ep SET "there_step_id" = g."id"
FROM (
  SELECT DISTINCT ON (s."event_id") s."event_id", s."id" FROM "event_step" s
  WHERE s."kind" = 'move' AND (s."move_from" = 'homes' OR s."move_to" = 'venue')
  ORDER BY s."event_id", (s."move_from" = 'homes') DESC, s."sort"
) g
WHERE g."event_id" = ep."event_id" AND ep."there_step_id" IS NULL AND ep."travel_mode" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "event_car" c LEFT JOIN "event_seat" se ON se."event_car_id" = c."id"
    WHERE c."step_id" = g."id" AND (c."driver_id" = ep."person_id" OR se."person_id" = ep."person_id"));
--> statement-breakpoint
-- The same for going home.
UPDATE "event_person" ep SET "back_step_id" = d."id"
FROM (
  SELECT DISTINCT ON (s."event_id") s."event_id", s."id" FROM "event_step" s
  WHERE s."kind" = 'move' AND s."move_to" = 'homes'
  ORDER BY s."event_id", s."sort" DESC
) d
WHERE d."event_id" = ep."event_id" AND ep."back_step_id" IS NULL AND ep."travel_mode" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "event_car" c LEFT JOIN "event_seat" se ON se."event_car_id" = c."id"
    WHERE c."step_id" = d."id" AND (c."driver_id" = ep."person_id" OR se."person_id" = ep."person_id"));
