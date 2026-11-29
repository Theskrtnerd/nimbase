CREATE TABLE "stack" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stack_workspace_id_name_unique" UNIQUE("workspace_id","name")
);
--> statement-breakpoint
CREATE TABLE "stack_grant" (
	"stack_id" text NOT NULL,
	"kind" "grant_kind" NOT NULL,
	"subject_id" text NOT NULL,
	"level" "grant_level" NOT NULL,
	CONSTRAINT "stack_grant_stack_id_kind_subject_id_pk" PRIMARY KEY("stack_id","kind","subject_id")
);
--> statement-breakpoint
CREATE TABLE "stack_skill" (
	"stack_id" text NOT NULL,
	"skill_id" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "stack_skill_stack_id_skill_id_pk" PRIMARY KEY("stack_id","skill_id"),
	CONSTRAINT "stack_skill_stack_id_position_unique" UNIQUE("stack_id","position")
);
--> statement-breakpoint
ALTER TABLE "skill" ADD COLUMN "link" text;--> statement-breakpoint
ALTER TABLE "stack" ADD CONSTRAINT "stack_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stack" ADD CONSTRAINT "stack_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stack_grant" ADD CONSTRAINT "stack_grant_stack_id_stack_id_fk" FOREIGN KEY ("stack_id") REFERENCES "public"."stack"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stack_skill" ADD CONSTRAINT "stack_skill_stack_id_stack_id_fk" FOREIGN KEY ("stack_id") REFERENCES "public"."stack"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stack_skill" ADD CONSTRAINT "stack_skill_skill_id_skill_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill" ADD CONSTRAINT "skill_link_unique" UNIQUE("link");