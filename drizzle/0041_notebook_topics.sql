ALTER TABLE "tcf_notes" ADD COLUMN "topic" text;--> statement-breakpoint
ALTER TABLE "tcf_notes" ADD COLUMN "source_document_id" text;--> statement-breakpoint
ALTER TABLE "tcf_notes" ADD CONSTRAINT "tcf_notes_source_document_id_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;