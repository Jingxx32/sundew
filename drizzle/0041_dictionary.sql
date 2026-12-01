CREATE TABLE "dictionary_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lemma" text NOT NULL,
	"pos" text NOT NULL,
	"etymology" integer DEFAULT 0 NOT NULL,
	"gender" text,
	"ipa" text,
	"audio" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"senses" jsonb NOT NULL,
	"synonyms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"derived" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tcf_first_level" "tcf_level",
	"tcf_question_count" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'wiktionary' NOT NULL,
	"ai_extras" jsonb,
	"ai_model" text,
	"ai_filled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dictionary_forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form" text NOT NULL,
	"entry_id" uuid NOT NULL,
	"description" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dictionary_forms" ADD CONSTRAINT "dictionary_forms_entry_id_dictionary_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."dictionary_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dictionary_entries_lemma_pos_etym" ON "dictionary_entries" USING btree ("lemma","pos","etymology");--> statement-breakpoint
CREATE INDEX "dictionary_entries_lemma" ON "dictionary_entries" USING btree ("lemma");--> statement-breakpoint
CREATE UNIQUE INDEX "dictionary_forms_form_entry_desc" ON "dictionary_forms" USING btree ("form","entry_id","description");--> statement-breakpoint
CREATE INDEX "dictionary_forms_form" ON "dictionary_forms" USING btree ("form");