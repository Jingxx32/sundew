CREATE TABLE "tcf_speaking_scenarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tache" integer NOT NULL,
	"key" text NOT NULL,
	"category" text NOT NULL,
	"tag" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tcf_speaking_scenarios_tache_check" CHECK ("tcf_speaking_scenarios"."tache" in (2, 3))
);
--> statement-breakpoint
ALTER TABLE "tcf_speaking_tasks" ADD COLUMN "scenario_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_speaking_scenarios_tache_key_idx" ON "tcf_speaking_scenarios" USING btree ("tache","key");--> statement-breakpoint
ALTER TABLE "tcf_speaking_tasks" ADD CONSTRAINT "tcf_speaking_tasks_scenario_id_tcf_speaking_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."tcf_speaking_scenarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tcf_speaking_tasks_scenario_idx" ON "tcf_speaking_tasks" USING btree ("scenario_id");