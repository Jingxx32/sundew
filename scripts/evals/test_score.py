"""npm run test:evals:score"""

from itertools import permutations

import pytest
from score import score_row, summarize

TEXT = "Dimanche, nous avons restés à la maison toute la journée."
CASE = {
    "id": "t1",
    "contentFr": TEXT,
    "expectedErrors": [
        {
            "start": 15,
            "end": 27,
            "original": "avons restés",
            "correction": "sommes restés",
            "subcategory": "auxiliary_choice",
        }
    ],
}


def report(original, correction, subcategory="auxiliary_choice", text=TEXT):
    start = text.find(original)
    span = {"start": start, "end": start + len(original)} if start >= 0 else None
    return {
        "original": original,
        "correction": correction,
        "subcategory": subcategory,
        "llmSpan": span or {"start": 0, "end": 0},
        "locatedSpan": span,
    }


def verdict(original, correction, reviewed=None):
    scored = score_row(CASE, {"errors": [report(original, correction)]}, reviewed)
    return scored["reports"][0]["verdict"]


@pytest.mark.parametrize(
    "original, correction, expected",
    [
        ("avons restés", "sommes restés", "correct"),
        ("avons", "sommes", "correct"),
        ("Dimanche, nous avons restés", "Dimanche, nous sommes restés", "correct"),
        ("avons restés", "avons resté", "to review"),
        ("avons restés", "avons restés", "no change"),
        ("à la maison", "chez nous", "not an error"),
        ("à", "dans", "not an error"),
        (TEXT, TEXT.replace("avons", "sommes"), "marked too much"),
        ("pas dans le texte", "autre chose", "quote not in text"),
    ],
)
def test_each_report_gets_the_right_verdict(original, correction, expected):
    assert verdict(original, correction) == expected


def test_a_reviewed_fix_counts_as_right_or_wrong():
    fixed = TEXT.replace("avons restés", "avons resté")
    assert verdict("avons restés", "avons resté", {"t1": {"accepted": [fixed]}}) == "correct"
    assert verdict("avons restés", "avons resté", {"t1": {"rejected": [fixed]}}) == "wrong fix"


def test_a_wrong_type_still_counts_as_found():
    scored = score_row(CASE, {"errors": [report("avons", "sommes", "verb_form")]})
    assert (scored["tp"], scored["type_ok"]) == (1, 0)


def test_the_models_own_offsets_are_scored_apart_from_the_corrected_ones():
    shifted = {**report("avons", "sommes"), "llmSpan": {"start": 16, "end": 21}}
    scored = score_row(CASE, {"errors": [shifted]})
    assert (scored["tp"], scored["llm_place_ok"]) == (1, 0)


def test_adding_a_missing_word_before_the_marked_noun_is_the_right_place():
    text = "Mon frère veut acheter voiture d'occasion."
    case = {
        "id": "t2",
        "contentFr": text,
        "expectedErrors": [
            {"start": 23, "end": 30, "original": "voiture", "correction": "une voiture", "subcategory": "article_omission"}
        ],
    }
    scored = score_row(case, {"errors": [report("acheter", "acheter une", "article_omission", text)]})
    assert scored["tp"] == 1


def test_order_of_reports_does_not_change_the_numbers():
    reports = [report("avons", "sommes"), report("avons restés", "sommes restés"), report("maison", "maison")]
    totals = [summarize([score_row(CASE, {"errors": list(p)})]) for p in permutations(reports)]
    assert all((t["tp"], t["fp"], t["fn"]) == (1, 2, 0) for t in totals)


def test_a_fix_that_ends_with_an_apostrophe_is_right():
    text = "Personne a répondu à mon message."
    case = {
        "id": "t4",
        "contentFr": text,
        "expectedErrors": [
            {
                "start": 0,
                "end": 18,
                "original": "Personne a répondu",
                "correction": "Personne n'a répondu",
                "subcategory": "negation_structure",
            }
        ],
    }
    scored = score_row(case, {"errors": [report("Personne", "Personne n'", "negation_structure", text)]})
    assert scored["tp"] == 1


def test_a_report_on_a_correct_text_is_a_false_positive():
    text = "Il est utile de lire tous les jours."
    case = {"id": "t3", "contentFr": text, "expectedErrors": []}

    scored = score_row(case, {"errors": [report("utile", "utile", text=text)]})
    totals = summarize([scored])

    assert (totals["tp"], totals["fp"], totals["fn"]) == (0, 1, 0)


def test_recall_and_precision_use_the_right_totals():
    # 10 real errors, 12 reports, 8 of them correct.
    row = {
        "tp": 8,
        "expected": 10,
        "reports": [{"verdict": "correct"}] * 8 + [{"verdict": "not an error"}] * 4,
        "clean": False,
        "type_ok": 8,
        "llm_place_ok": 8,
    }
    totals = summarize([row])

    assert (totals["tp"], totals["fp"], totals["fn"]) == (8, 4, 2)
    assert totals["recall"][2] == pytest.approx(0.8)
    assert totals["precision"][2] == pytest.approx(0.667, abs=0.001)
