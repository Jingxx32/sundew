ALTER TABLE "tcf_writing_coach_messages" ADD COLUMN "suggestions" jsonb;--> statement-breakpoint
ALTER TABLE "tcf_writing_coach_sessions" ADD COLUMN "article" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- Backfill: sessions saved before this change kept the article as idea_map.parts[].draft (one per part).
-- idea_map is left untouched so code deployed before this migration keeps working; new code strips drafts on read.
UPDATE "tcf_writing_coach_sessions" s
SET "article" = COALESCE((
  SELECT jsonb_agg(jsonb_build_object(
           'id', gen_random_uuid()::text,
           'partId', p.part->>'id',
           'text', btrim(p.part->>'draft'),
           'suggestionId', NULL
         ) ORDER BY p.ord)
  FROM jsonb_array_elements(s."idea_map"->'parts') WITH ORDINALITY AS p(part, ord)
  WHERE btrim(COALESCE(p.part->>'draft', '')) <> ''
), '[]'::jsonb)
WHERE s."idea_map" IS NOT NULL AND jsonb_typeof(s."idea_map"->'parts') = 'array';
