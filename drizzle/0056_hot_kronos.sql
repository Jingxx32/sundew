DROP INDEX "tcf_notes_user_source_message";--> statement-breakpoint
CREATE INDEX "tcf_notes_user_source_message" ON "tcf_notes" USING btree ("user_id","source_message_id");