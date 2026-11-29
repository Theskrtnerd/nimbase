CREATE TYPE "public"."grant_kind" AS ENUM('workspace', 'user', 'team');--> statement-breakpoint
CREATE TYPE "public"."grant_level" AS ENUM('use', 'edit');--> statement-breakpoint
CREATE TABLE "skill_grant" (
	"skill_id" text NOT NULL,
	"kind" "grant_kind" NOT NULL,
	"subject_id" text NOT NULL,
	"level" "grant_level" NOT NULL,
	CONSTRAINT "skill_grant_skill_id_kind_subject_id_pk" PRIMARY KEY("skill_id","kind","subject_id")
);
--> statement-breakpoint
CREATE TABLE "team" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "team_workspace_id_name_unique" UNIQUE("workspace_id","name")
);
--> statement-breakpoint
CREATE TABLE "team_member" (
	"team_id" text NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "team_member_team_id_user_id_pk" PRIMARY KEY("team_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "agent_feedback" DROP CONSTRAINT "agent_feedback_workspace_id_workspace_id_fk";
--> statement-breakpoint
ALTER TABLE "membership" DROP CONSTRAINT "membership_workspace_id_workspace_id_fk";
--> statement-breakpoint
ALTER TABLE "skill" DROP CONSTRAINT "skill_workspace_id_workspace_id_fk";
--> statement-breakpoint
ALTER TABLE "skill_version" DROP CONSTRAINT "skill_version_skill_id_skill_id_fk";
--> statement-breakpoint
ALTER TABLE "skill_version_file" DROP CONSTRAINT "skill_version_file_version_id_skill_version_id_fk";
--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "invite_token" text;--> statement-breakpoint
ALTER TABLE "skill_grant" ADD CONSTRAINT "skill_grant_skill_id_skill_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_member" ADD CONSTRAINT "team_member_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_member" ADD CONSTRAINT "team_member_user_id_membership_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."membership"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_feedback" ADD CONSTRAINT "agent_feedback_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill" ADD CONSTRAINT "skill_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_version" ADD CONSTRAINT "skill_version_skill_id_skill_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_version_file" ADD CONSTRAINT "skill_version_file_version_id_skill_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."skill_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_invite_token_unique" UNIQUE("invite_token");