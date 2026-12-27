CREATE TABLE "rate_window" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"reset_at" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rate_window_key_idx" ON "rate_window" USING btree ("key","window_start");--> statement-breakpoint
CREATE INDEX "rate_window_reset_idx" ON "rate_window" USING btree ("reset_at");