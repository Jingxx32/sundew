CREATE TABLE "tcf_speaking_exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"mark" integer,
	"review" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "speaking_sessions" ADD COLUMN "exam_id" uuid;--> statement-breakpoint
ALTER TABLE "tcf_speaking_exams" ADD CONSTRAINT "tcf_speaking_exams_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tcf_speaking_exams_user_id_created_at_idx" ON "tcf_speaking_exams" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "speaking_sessions" ADD CONSTRAINT "speaking_sessions_exam_id_tcf_speaking_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."tcf_speaking_exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "speaking_sessions_exam_id_idx" ON "speaking_sessions" USING btree ("exam_id");