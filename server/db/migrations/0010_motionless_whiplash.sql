ALTER TABLE "github_repo" ADD COLUMN "selection" text;--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "repo_id" text;--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "folder" text;--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "problems" text;--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stack" ADD CONSTRAINT "stack_repo_id_github_repo_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."github_repo"("id") ON DELETE set null ON UPDATE no action;