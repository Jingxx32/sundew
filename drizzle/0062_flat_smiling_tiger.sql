CREATE TYPE "public"."vocab_deck_rating" AS ENUM('again', 'hard', 'good', 'easy');--> statement-breakpoint
CREATE TABLE "vocab_deck_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"deck_entry_id" uuid NOT NULL,
	"rating" "vocab_deck_rating" NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_vocab_deck_progress" ADD COLUMN "stability" double precision;--> statement-breakpoint
ALTER TABLE "user_vocab_deck_progress" ADD COLUMN "difficulty" double precision;--> statement-breakpoint
ALTER TABLE "vocab_deck_reviews" ADD CONSTRAINT "vocab_deck_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vocab_deck_reviews" ADD CONSTRAINT "vocab_deck_reviews_deck_entry_id_vocab_deck_entries_id_fk" FOREIGN KEY ("deck_entry_id") REFERENCES "public"."vocab_deck_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vocab_deck_reviews_user_time_idx" ON "vocab_deck_reviews" USING btree ("user_id","reviewed_at");