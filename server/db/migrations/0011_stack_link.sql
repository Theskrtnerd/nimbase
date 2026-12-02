ALTER TABLE "stack" ADD COLUMN "link" text;--> statement-breakpoint
ALTER TABLE "stack" ADD CONSTRAINT "stack_link_unique" UNIQUE("link");