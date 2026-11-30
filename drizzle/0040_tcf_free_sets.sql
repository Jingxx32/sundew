DROP INDEX "tcf_sets_test_skill_idx";--> statement-breakpoint
ALTER TABLE "tcf_sets" ADD COLUMN "free" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "tcf_sets_skill_free_test_idx" ON "tcf_sets" USING btree ("skill","free","test_number");