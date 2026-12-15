CREATE TYPE "public"."bundle_size" AS ENUM('small', 'medium', 'large');--> statement-breakpoint
CREATE TABLE "event_need" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"bundle_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gear_template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gear_template_bundle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"bundle_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "picture" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mime" text NOT NULL,
	"data" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bundle" ADD COLUMN "size" "bundle_size";--> statement-breakpoint
ALTER TABLE "bundle" ADD COLUMN "picture_id" uuid;--> statement-breakpoint
ALTER TABLE "car" ADD COLUMN "trunk_slots" integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE "car" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "car" ADD COLUMN "picture_id" uuid;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "picture_id" uuid;--> statement-breakpoint
ALTER TABLE "event_need" ADD CONSTRAINT "event_need_event_id_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_need" ADD CONSTRAINT "event_need_bundle_id_bundle_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gear_template_bundle" ADD CONSTRAINT "gear_template_bundle_template_id_gear_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."gear_template"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gear_template_bundle" ADD CONSTRAINT "gear_template_bundle_bundle_id_bundle_id_fk" FOREIGN KEY ("bundle_id") REFERENCES "public"."bundle"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_need_idx" ON "event_need" USING btree ("event_id","bundle_id");--> statement-breakpoint
CREATE UNIQUE INDEX "gear_template_bundle_idx" ON "gear_template_bundle" USING btree ("template_id","bundle_id");--> statement-breakpoint
ALTER TABLE "bundle" ADD CONSTRAINT "bundle_picture_id_picture_id_fk" FOREIGN KEY ("picture_id") REFERENCES "public"."picture"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "car" ADD CONSTRAINT "car_picture_id_picture_id_fk" FOREIGN KEY ("picture_id") REFERENCES "public"."picture"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_picture_id_picture_id_fk" FOREIGN KEY ("picture_id") REFERENCES "public"."picture"("id") ON DELETE set null ON UPDATE no action;