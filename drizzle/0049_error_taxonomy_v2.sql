-- Retire 8 error-taxonomy leaves (2026-12 revision): move stored keys to their
-- replacements, dedupe writing-task targets in order, and drop the retired rules.
-- Map: src/lib/taxonomy.ts RETIRED_SUBCATEGORIES.
UPDATE "errors" SET
  "category" = CASE "subcategory"
    WHEN 'adjective_position' THEN 'Syntax'
    ELSE "category" END,
  "subcategory" = CASE "subcategory"
    WHEN 'conjugation_present' THEN 'verb_form'
    WHEN 'conjugation_passe_compose' THEN 'verb_form'
    WHEN 'article_noun_mismatch' THEN 'determiner_form'
    WHEN 'adjective_position' THEN 'word_order'
    WHEN 'stressed_pronoun' THEN 'pronoun_form'
    WHEN 'anglicism' THEN 'translation_interference'
    WHEN 'cedilla' THEN 'accent'
    WHEN 'liaison_elision' THEN 'elision' END
WHERE "subcategory" IN ('conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision');
--> statement-breakpoint
UPDATE "errors" SET "rule_id" = CASE "rule_id"
    WHEN 'conjugation_present' THEN 'verb_form'
    WHEN 'conjugation_passe_compose' THEN 'verb_form'
    WHEN 'article_noun_mismatch' THEN 'determiner_form'
    WHEN 'adjective_position' THEN 'word_order'
    WHEN 'stressed_pronoun' THEN 'pronoun_form'
    WHEN 'anglicism' THEN 'translation_interference'
    WHEN 'cedilla' THEN 'accent'
    WHEN 'liaison_elision' THEN 'elision' END
WHERE "rule_id" IN ('conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision');
--> statement-breakpoint
UPDATE "writing_tasks" wt SET "target_grammar" = (
  SELECT coalesce(jsonb_agg(k ORDER BY first_pos), '[]'::jsonb) FROM (
    SELECT CASE e.value
        WHEN 'conjugation_present' THEN 'verb_form'
        WHEN 'conjugation_passe_compose' THEN 'verb_form'
        WHEN 'article_noun_mismatch' THEN 'determiner_form'
        WHEN 'adjective_position' THEN 'word_order'
        WHEN 'stressed_pronoun' THEN 'pronoun_form'
        WHEN 'anglicism' THEN 'translation_interference'
        WHEN 'cedilla' THEN 'accent'
        WHEN 'liaison_elision' THEN 'elision'
        ELSE e.value END AS k,
      min(e.ord) AS first_pos
    FROM jsonb_array_elements_text(wt."target_grammar") WITH ORDINALITY AS e(value, ord)
    GROUP BY 1
  ) s)
WHERE wt."target_grammar" ?| array['conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision'];
--> statement-breakpoint
DELETE FROM "rules" WHERE "id" IN ('conjugation_present','conjugation_passe_compose','article_noun_mismatch','adjective_position','stressed_pronoun','anglicism','cedilla','liaison_elision');
