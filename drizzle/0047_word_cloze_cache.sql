ALTER TABLE "user_vocabulary" ADD COLUMN "cloze_fr" text;--> statement-breakpoint
ALTER TABLE "user_vocabulary" ADD COLUMN "cloze_answer" text;--> statement-breakpoint
ALTER TABLE "user_vocabulary" ADD COLUMN "cloze_en" text;--> statement-breakpoint
ALTER TABLE "user_vocabulary" ADD COLUMN "cloze_gloss" text;--> statement-breakpoint
ALTER TABLE "user_vocabulary" ADD COLUMN "cloze_same_word" boolean;--> statement-breakpoint
ALTER TABLE "user_vocabulary" ADD COLUMN "cloze_at" timestamp with time zone;