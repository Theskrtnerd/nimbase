ALTER TABLE "skill" ADD COLUMN "origin_version" integer;--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "origin_url" text;--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "origin_sha" text;--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "origin_version" text;