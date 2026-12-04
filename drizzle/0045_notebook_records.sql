ALTER TABLE "tcf_notes" ALTER COLUMN "front" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tcf_notes" ALTER COLUMN "back" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tcf_notes" ADD COLUMN "body" text;--> statement-breakpoint
ALTER TABLE "tcf_notes" ADD COLUMN "dictionary_entry_id" uuid;--> statement-breakpoint
ALTER TABLE "tcf_notes" ADD COLUMN "sentence" text;--> statement-breakpoint
ALTER TABLE "tcf_notes" ADD CONSTRAINT "tcf_notes_dictionary_entry_id_dictionary_entries_id_fk" FOREIGN KEY ("dictionary_entry_id") REFERENCES "public"."dictionary_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
UPDATE "tcf_notes" SET "body" = concat_ws(E'\n\n', "front", "back") WHERE "body" IS NULL;
