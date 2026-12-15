-- How long the gathering at the practice room lasts, for every event (was a per-step duration).
ALTER TABLE "settings" ADD COLUMN "gather_min" integer DEFAULT 10 NOT NULL;
