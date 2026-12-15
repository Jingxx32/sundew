CREATE TABLE "tcf_writing_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"set_id" uuid,
	"status" text DEFAULT 'in_progress' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"submission1_id" text,
	"submission2_id" text,
	"submission3_id" text,
	"score" integer,
	"nclc" integer,
	"score_reason" text,
	CONSTRAINT "tcf_writing_attempts_status_check" CHECK ("tcf_writing_attempts"."status" in ('in_progress', 'grading', 'scoring', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "tcf_writing_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"task1_id" uuid NOT NULL,
	"task2_id" uuid NOT NULL,
	"task3_id" uuid NOT NULL,
	"month" text NOT NULL,
	"number" integer NOT NULL,
	"free" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tcf_writing_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tache" integer NOT NULL,
	"prompt_fr" text NOT NULL,
	"title" text,
	"document1" text,
	"document2" text,
	"translation_en" jsonb,
	"last_seen" text NOT NULL,
	"times_seen" integer NOT NULL,
	"months_seen" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tcf_writing_tasks_tache_check" CHECK ("tcf_writing_tasks"."tache" in (1, 2, 3))
);
--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "exam_review" jsonb;--> statement-breakpoint
ALTER TABLE "writing_tasks" ADD COLUMN "tcf_writing_task_id" uuid;--> statement-breakpoint
ALTER TABLE "tcf_writing_attempts" ADD CONSTRAINT "tcf_writing_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_attempts" ADD CONSTRAINT "tcf_writing_attempts_set_id_tcf_writing_sets_id_fk" FOREIGN KEY ("set_id") REFERENCES "public"."tcf_writing_sets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_attempts" ADD CONSTRAINT "tcf_writing_attempts_submission1_id_submissions_id_fk" FOREIGN KEY ("submission1_id") REFERENCES "public"."submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_attempts" ADD CONSTRAINT "tcf_writing_attempts_submission2_id_submissions_id_fk" FOREIGN KEY ("submission2_id") REFERENCES "public"."submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_attempts" ADD CONSTRAINT "tcf_writing_attempts_submission3_id_submissions_id_fk" FOREIGN KEY ("submission3_id") REFERENCES "public"."submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_sets" ADD CONSTRAINT "tcf_writing_sets_task1_id_tcf_writing_tasks_id_fk" FOREIGN KEY ("task1_id") REFERENCES "public"."tcf_writing_tasks"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_sets" ADD CONSTRAINT "tcf_writing_sets_task2_id_tcf_writing_tasks_id_fk" FOREIGN KEY ("task2_id") REFERENCES "public"."tcf_writing_tasks"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_sets" ADD CONSTRAINT "tcf_writing_sets_task3_id_tcf_writing_tasks_id_fk" FOREIGN KEY ("task3_id") REFERENCES "public"."tcf_writing_tasks"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tcf_writing_attempts_user_set_idx" ON "tcf_writing_attempts" USING btree ("user_id","set_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_writing_sets_tasks_idx" ON "tcf_writing_sets" USING btree ("task1_id","task2_id","task3_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_writing_sets_month_number_idx" ON "tcf_writing_sets" USING btree ("month","number");--> statement-breakpoint
CREATE INDEX "tcf_writing_tasks_tache_last_seen_idx" ON "tcf_writing_tasks" USING btree ("tache","last_seen");--> statement-breakpoint
ALTER TABLE "writing_tasks" ADD CONSTRAINT "writing_tasks_tcf_writing_task_id_tcf_writing_tasks_id_fk" FOREIGN KEY ("tcf_writing_task_id") REFERENCES "public"."tcf_writing_tasks"("id") ON DELETE set null ON UPDATE no action;