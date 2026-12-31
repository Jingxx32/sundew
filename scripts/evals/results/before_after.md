# Before and after: narrowing error highlights (2026-12-30)

**Problem.** The model often quoted a whole phrase when one word was wrong. The learner saw
"la collègue avec que je déjeune souvent" in red, and only "que" was wrong.

**Fix.** `narrowToChange` drops the words that are the same at both ends of the quote and its
correction. The prompt and the model did not change.

| Average of 3 runs (lowest–highest) | dev before | dev after | test before | test after |
|---|---|---|---|---|
| Recall | 92% (90–93%) | **95%** (93–97%) | 89% (87–93%) | **93%** (93–93%) |
| Precision | 94% (93–96%) | **98%** (96–100%) | 91% (87–93%) | **96%** (93–100%) |
| Correct reports, all runs | 80 of 85 | **83 of 85** | 40 of 44 | **42 of 44** |
| Reports that marked too much | 3 | **0** | 3 | **1** |
| Correct texts wrongly flagged, per run | 0 of 3 | 0 of 3 | 0 of 5 | 0 of 5 |

## How to read these numbers

- Before and after use the same saved model answers (`--replay baseline`), so the change comes
  from the code and not from the model answering differently.
- A report is correct when it marks the right place (at most 2 extra words) and its correction
  gives the right sentence. The rules were set before the first run.
- Differing corrections were reviewed by hand (`datasets/reviewed_fixes.json`). One scoring bug,
  a space after an apostrophe, was fixed after the first run and applies to every column.
- The sets are small: 30 dev and 20 test texts, mostly single sentences written for this test.
  The numbers do not show how grading works on full essays.
- Model: `moonshotai/Kimi-K3.1-Pro`. The model's own character offsets were right for about a
  third of the errors found on dev and a quarter on test; `locateErrorSpan` finds the rest.

## Still open (dev)

- "en dix minutes" for "dans dix minutes" is missed in every run.
- "nous avons restés" was once corrected to "resté" and once left unchanged ("restés").
