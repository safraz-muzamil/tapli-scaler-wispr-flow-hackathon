ALTER TABLE "clients" ADD COLUMN "call_again_date" date;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "call_again_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "repeat_after_months" integer DEFAULT 6 NOT NULL;