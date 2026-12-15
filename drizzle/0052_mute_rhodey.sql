CREATE TABLE "tcf_writing_scenarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tache" integer NOT NULL,
	"key" text NOT NULL,
	"function" text NOT NULL,
	"theme" text NOT NULL,
	"register" text NOT NULL,
	"format" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tcf_writing_scenarios_tache_check" CHECK ("tcf_writing_scenarios"."tache" in (1, 2, 3))
);
--> statement-breakpoint
ALTER TABLE "tcf_writing_tasks" ADD COLUMN "scenario_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_writing_scenarios_tache_key_idx" ON "tcf_writing_scenarios" USING btree ("tache","key");--> statement-breakpoint
ALTER TABLE "tcf_writing_tasks" ADD CONSTRAINT "tcf_writing_tasks_scenario_id_tcf_writing_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."tcf_writing_scenarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tcf_writing_tasks_scenario_idx" ON "tcf_writing_tasks" USING btree ("scenario_id");