CREATE TABLE "weather_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"data" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
