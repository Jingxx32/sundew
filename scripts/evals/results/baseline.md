# baseline · dev

Model `moonshotai/Kimi-K3.1-Pro` · commit `ec55286` · 3 runs · failed calls 0

| | Run 1 | Run 2 | Run 3 | Average (lowest–highest) |
|---|---|---|---|---|
| Recall: real errors found | 27/29 (93%) | 27/29 (93%) | 26/29 (90%) | **92%** (90%–93%) |
| Precision: reports that are correct | 27/28 (96%) | 27/29 (93%) | 26/28 (93%) | **94%** (93%–96%) |
| F1 | 95% | 93% | 91% | **93%** (91%–95%) |
| Error type right, of the errors found | 26/27 (96%) | 26/27 (96%) | 25/26 (96%) | **96%** (96%–96%) |
| Model's own offsets right, of the errors found | 11/27 (41%) | 10/27 (37%) | 7/26 (27%) | **35%** (27%–41%) |
| Correct texts wrongly flagged | 0/3 | 0/3 | 0/3 | 0.0 |

What happened to each report, all runs together:

- correct: 80
- marked too much: 3
- no change: 1
- wrong fix: 1

# baseline · test

Model `moonshotai/Kimi-K3.1-Pro` · commit `ec55286` · 3 runs · failed calls 0

| | Run 1 | Run 2 | Run 3 | Average (lowest–highest) |
|---|---|---|---|---|
| Recall: real errors found | 13/15 (87%) | 14/15 (93%) | 13/15 (87%) | **89%** (87%–93%) |
| Precision: reports that are correct | 13/15 (87%) | 14/15 (93%) | 13/14 (93%) | **91%** (87%–93%) |
| F1 | 87% | 93% | 90% | **90%** (87%–93%) |
| Error type right, of the errors found | 13/13 (100%) | 13/14 (93%) | 13/13 (100%) | **98%** (93%–100%) |
| Model's own offsets right, of the errors found | 3/13 (23%) | 4/14 (29%) | 4/13 (31%) | **27%** (23%–31%) |
| Correct texts wrongly flagged | 0/5 | 0/5 | 0/5 | 0.0 |

What happened to each report, all runs together:

- correct: 40
- marked too much: 3
- wrong fix: 1

