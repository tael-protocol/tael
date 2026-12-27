CREATE TABLE "action" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"input_schema" jsonb NOT NULL,
	"endpoint" text NOT NULL,
	"method" text DEFAULT 'POST' NOT NULL,
	"auth_kind" text DEFAULT 'none' NOT NULL,
	"auth_secret" text,
	"auth_header" text,
	"confirm" text DEFAULT 'always' NOT NULL,
	"threshold_field" text,
	"threshold_value" integer,
	"enabled" text DEFAULT 'on' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "action" ADD CONSTRAINT "action_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "action_workspace_idx" ON "action" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "action_workspace_name_idx" ON "action" USING btree ("workspace_id","name");