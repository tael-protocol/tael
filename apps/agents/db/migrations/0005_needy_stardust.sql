ALTER TABLE "action" ADD COLUMN "audience" text DEFAULT 'identified' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "end_user_secret" text;