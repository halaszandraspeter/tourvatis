CREATE TYPE "public"."end_mode" AS ENUM('return', 'continue');--> statement-breakpoint
CREATE TYPE "public"."step_kind" AS ENUM('meet', 'load', 'drive_out', 'load_in', 'soundcheck', 'show', 'load_out', 'drive_back', 'unload', 'finish', 'custom');--> statement-breakpoint
CREATE TABLE "event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"venue_id" uuid,
	"template_id" uuid,
	"show_start" timestamp with time zone NOT NULL,
	"end_mode" "end_mode" DEFAULT 'return' NOT NULL,
	"preload_start" timestamp with time zone,
	"preload_duration_min" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "event_step" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"kind" "step_kind" NOT NULL,
	"label" text NOT NULL,
	"duration_min" integer DEFAULT 0 NOT NULL,
	"buffer_min" integer DEFAULT 0 NOT NULL,
	"pinned_at" timestamp with time zone,
	"skipped" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"end_mode" "end_mode" DEFAULT 'return' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "template_step" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"kind" "step_kind" NOT NULL,
	"label" text NOT NULL,
	"duration_min" integer DEFAULT 0 NOT NULL,
	"buffer_min" integer DEFAULT 0 NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_step" ADD CONSTRAINT "event_step_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_step" ADD CONSTRAINT "template_step_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE cascade ON UPDATE no action;