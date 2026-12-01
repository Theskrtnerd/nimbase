CREATE TABLE "github_installation" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"account" text NOT NULL,
	"connected_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "github_repo" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"installation_id" text NOT NULL,
	"repo_id" text NOT NULL,
	"full_name" text NOT NULL,
	"default_branch" text NOT NULL,
	"last_sha" text,
	"synced_at" timestamp with time zone,
	"problems" text,
	"connected_by" text NOT NULL,
	CONSTRAINT "github_repo_workspace_id_repo_id_unique" UNIQUE("workspace_id","repo_id")
);
--> statement-breakpoint
ALTER TABLE "skill" ADD COLUMN "repo_id" text;--> statement-breakpoint
ALTER TABLE "skill" ADD COLUMN "origin_url" text;--> statement-breakpoint
ALTER TABLE "skill" ADD COLUMN "origin_sha" text;--> statement-breakpoint
ALTER TABLE "skill" ADD COLUMN "folder" text;--> statement-breakpoint
ALTER TABLE "skill" ADD COLUMN "tree_sha" text;--> statement-breakpoint
ALTER TABLE "skill_version" ADD COLUMN "commit_sha" text;--> statement-breakpoint
ALTER TABLE "skill_version" ADD COLUMN "commit_url" text;--> statement-breakpoint
ALTER TABLE "skill_version" ADD COLUMN "commit_author" text;--> statement-breakpoint
ALTER TABLE "github_installation" ADD CONSTRAINT "github_installation_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_installation" ADD CONSTRAINT "github_installation_connected_by_user_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_repo" ADD CONSTRAINT "github_repo_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_repo" ADD CONSTRAINT "github_repo_installation_id_github_installation_id_fk" FOREIGN KEY ("installation_id") REFERENCES "public"."github_installation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_repo" ADD CONSTRAINT "github_repo_connected_by_user_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill" ADD CONSTRAINT "skill_repo_id_github_repo_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."github_repo"("id") ON DELETE set null ON UPDATE no action;