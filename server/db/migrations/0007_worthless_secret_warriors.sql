ALTER TABLE "skill" DROP CONSTRAINT "skill_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "skill_version" DROP CONSTRAINT "skill_version_author_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "stack" DROP CONSTRAINT "stack_created_by_user_id_fk";
--> statement-breakpoint
ALTER TABLE "agent_feedback" ALTER COLUMN "agent_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "skill" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "skill_version" ALTER COLUMN "author_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "stack" ALTER COLUMN "created_by" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "join_domain" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "public_links" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "skill" ADD CONSTRAINT "skill_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_version" ADD CONSTRAINT "skill_version_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stack" ADD CONSTRAINT "stack_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_join_domain_unique" UNIQUE("join_domain");