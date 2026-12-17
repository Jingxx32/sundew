CREATE TYPE "public"."vocab_deck_status" AS ENUM('learning', 'known', 'mastered');--> statement-breakpoint
CREATE TABLE "user_vocab_deck_progress" (
	"user_id" uuid NOT NULL,
	"deck_entry_id" uuid NOT NULL,
	"status" "vocab_deck_status" DEFAULT 'learning' NOT NULL,
	"box" integer DEFAULT 1 NOT NULL,
	"due_at" timestamp with time zone,
	"review_count" integer DEFAULT 0 NOT NULL,
	"lapse_count" integer DEFAULT 0 NOT NULL,
	"last_reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_vocab_deck_progress_user_id_deck_entry_id_pk" PRIMARY KEY("user_id","deck_entry_id")
);
--> statement-breakpoint
CREATE TABLE "vocab_deck_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"level" "tcf_level" NOT NULL,
	"rank" integer NOT NULL,
	"pack_number" integer NOT NULL,
	"listening_count" integer DEFAULT 0 NOT NULL,
	"reading_count" integer DEFAULT 0 NOT NULL,
	"total_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_vocab_deck_progress" ADD CONSTRAINT "user_vocab_deck_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_vocab_deck_progress" ADD CONSTRAINT "user_vocab_deck_progress_deck_entry_id_vocab_deck_entries_id_fk" FOREIGN KEY ("deck_entry_id") REFERENCES "public"."vocab_deck_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vocab_deck_entries" ADD CONSTRAINT "vocab_deck_entries_entry_id_dictionary_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."dictionary_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_vocab_deck_progress_user_status_due_idx" ON "user_vocab_deck_progress" USING btree ("user_id","status","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "vocab_deck_entries_entry_id_idx" ON "vocab_deck_entries" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "vocab_deck_entries_level_rank_idx" ON "vocab_deck_entries" USING btree ("level","rank");--> statement-breakpoint
CREATE INDEX "vocab_deck_entries_level_pack_idx" ON "vocab_deck_entries" USING btree ("level","pack_number");