# narrowed · dev

Model `moonshotai/Kimi-K3.1-Pro` · commit `ec55286` · 3 runs · failed calls 0 · saved answers of `baseline`, current code

| | Run 1 | Run 2 | Run 3 | Average (lowest–highest) |
|---|---|---|---|---|
| Recall: real errors found | 28/29 (97%) | 28/29 (97%) | 27/29 (93%) | **95%** (93%–97%) |
| Precision: reports that are correct | 28/28 (100%) | 28/29 (97%) | 27/28 (96%) | **98%** (96%–100%) |
| F1 | 98% | 97% | 95% | **97%** (95%–98%) |
| Error type right, of the errors found | 27/28 (96%) | 27/28 (96%) | 26/27 (96%) | **96%** (96%–96%) |
| Model's own offsets right, of the errors found | 11/28 (39%) | 10/28 (36%) | 7/27 (26%) | **34%** (26%–39%) |
| Correct texts wrongly flagged | 0/3 | 0/3 | 0/3 | 0.0 |

What happened to each report, all runs together:

- correct: 83
- no change: 1
- wrong fix: 1

# narrowed · test

Model `moonshotai/Kimi-K3.1-Pro` · commit `ec55286` · 3 runs · failed calls 0 · saved answers of `baseline`, current code

| | Run 1 | Run 2 | Run 3 | Average (lowest–highest) |
|---|---|---|---|---|
| Recall: real errors found | 14/15 (93%) | 14/15 (93%) | 14/15 (93%) | **93%** (93%–93%) |
| Precision: reports that are correct | 14/15 (93%) | 14/15 (93%) | 14/14 (100%) | **96%** (93%–100%) |
| F1 | 93% | 93% | 97% | **94%** (93%–97%) |
| Error type right, of the errors found | 13/14 (93%) | 13/14 (93%) | 13/14 (93%) | **93%** (93%–93%) |
| Model's own offsets right, of the errors found | 3/14 (21%) | 4/14 (29%) | 4/14 (29%) | **26%** (21%–29%) |
| Correct texts wrongly flagged | 0/5 | 0/5 | 0/5 | 0.0 |

What happened to each report, all runs together:

- correct: 42
- wrong fix: 1
- marked too much: 1

