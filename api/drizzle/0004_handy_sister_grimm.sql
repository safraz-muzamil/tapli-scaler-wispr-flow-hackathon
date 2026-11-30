CREATE TABLE "server_beats" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"boot" text NOT NULL,
	"reqs" integer DEFAULT 0 NOT NULL,
	"errors" integer DEFAULT 0 NOT NULL,
	"avg_ms" integer DEFAULT 0 NOT NULL,
	"p95_ms" integer DEFAULT 0 NOT NULL,
	"max_ms" integer DEFAULT 0 NOT NULL,
	"db_ms" integer DEFAULT 0 NOT NULL,
	"lag_ms" integer DEFAULT 0 NOT NULL,
	"mem_mb" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX "server_beats_at" ON "server_beats" USING btree ("at");