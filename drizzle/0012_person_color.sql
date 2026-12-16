-- Colours belong to people now; a car shows its owner's colour.
ALTER TABLE "person" ADD COLUMN IF NOT EXISTS "color" text;--> statement-breakpoint
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'car' AND column_name = 'color') THEN
		UPDATE "person" p SET "color" = c."color"
		FROM (SELECT DISTINCT ON ("owner_id") "owner_id", "color" FROM "car" WHERE "color" IS NOT NULL ORDER BY "owner_id", "created_at") c
		WHERE p."id" = c."owner_id" AND p."color" IS NULL;
		ALTER TABLE "car" DROP COLUMN "color";
	END IF;
END $$;
