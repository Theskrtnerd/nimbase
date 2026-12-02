CREATE TABLE "stack_state" (
	"stack_id" text NOT NULL,
	"user_id" text NOT NULL,
	"on" boolean,
	CONSTRAINT "stack_state_stack_id_user_id_pk" PRIMARY KEY("stack_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "stack" ADD COLUMN "default_on" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "stack" ALTER COLUMN "default_on" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "stack_grant" ADD COLUMN "shared_by" text;--> statement-breakpoint
ALTER TABLE "stack_state" ADD CONSTRAINT "stack_state_stack_id_stack_id_fk" FOREIGN KEY ("stack_id") REFERENCES "public"."stack"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stack_state" ADD CONSTRAINT "stack_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stack_grant" ADD CONSTRAINT "stack_grant_shared_by_user_id_fk" FOREIGN KEY ("shared_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;