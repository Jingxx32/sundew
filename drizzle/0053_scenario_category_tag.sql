-- Scenario labels become per-Tâche category/tag; register and format exist for Tâche 1 only.
ALTER TABLE "tcf_writing_scenarios" RENAME COLUMN "function" TO "category";--> statement-breakpoint
ALTER TABLE "tcf_writing_scenarios" RENAME COLUMN "theme" TO "tag";--> statement-breakpoint
ALTER TABLE "tcf_writing_scenarios" ALTER COLUMN "register" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "tcf_writing_scenarios" ALTER COLUMN "format" DROP NOT NULL;
