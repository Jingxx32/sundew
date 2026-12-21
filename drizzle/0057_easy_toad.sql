CREATE TABLE "tcf_speaking_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"signature" text NOT NULL,
	"task2_ids" jsonb NOT NULL,
	"task3_ids" jsonb NOT NULL,
	"month" text NOT NULL,
	"months_seen" jsonb NOT NULL,
	"number" integer NOT NULL,
	"free" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tcf_speaking_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tache" integer NOT NULL,
	"prompt_fr" text NOT NULL,
	"translation_en" text,
	"last_seen" text NOT NULL,
	"times_seen" integer NOT NULL,
	"months_seen" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tcf_speaking_tasks_tache_check" CHECK ("tcf_speaking_tasks"."tache" in (1, 2, 3))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_speaking_sets_signature_idx" ON "tcf_speaking_sets" USING btree ("signature");--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_speaking_sets_month_number_idx" ON "tcf_speaking_sets" USING btree ("month","number");--> statement-breakpoint
CREATE INDEX "tcf_speaking_tasks_tache_last_seen_idx" ON "tcf_speaking_tasks" USING btree ("tache","last_seen");