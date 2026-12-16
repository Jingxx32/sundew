CREATE TABLE "tcf_writing_coach_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"role" "tcf_tutor_role" NOT NULL,
	"content" text NOT NULL,
	"part_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tcf_writing_coach_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"tcf_writing_task_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"raw_ideas" text DEFAULT '' NOT NULL,
	"idea_map" jsonb,
	"turn_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tcf_writing_coach_sessions_status_check" CHECK ("tcf_writing_coach_sessions"."status" in ('active', 'completed', 'abandoned'))
);
--> statement-breakpoint
ALTER TABLE "tcf_writing_coach_messages" ADD CONSTRAINT "tcf_writing_coach_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_coach_messages" ADD CONSTRAINT "tcf_writing_coach_messages_session_id_tcf_writing_coach_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."tcf_writing_coach_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_coach_sessions" ADD CONSTRAINT "tcf_writing_coach_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tcf_writing_coach_sessions" ADD CONSTRAINT "tcf_writing_coach_sessions_tcf_writing_task_id_tcf_writing_tasks_id_fk" FOREIGN KEY ("tcf_writing_task_id") REFERENCES "public"."tcf_writing_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tcf_writing_coach_messages_session_time_idx" ON "tcf_writing_coach_messages" USING btree ("session_id","created_at");--> statement-breakpoint
CREATE INDEX "tcf_writing_coach_sessions_user_task_idx" ON "tcf_writing_coach_sessions" USING btree ("user_id","tcf_writing_task_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_writing_coach_sessions_active_idx" ON "tcf_writing_coach_sessions" USING btree ("user_id","tcf_writing_task_id") WHERE "tcf_writing_coach_sessions"."status" = 'active';