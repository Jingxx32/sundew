"""Score one saved feedback run (from `run-feedback.ts`) against the golden dataset.

    npm run evals:score -- --label baseline --split dev
    npm run evals:score -- --label baseline --split dev --mistakes

A report counts as correct only when it passes both rules:

1. Place: it overlaps an expected error and marks at most MAX_EXTRA_WORDS words outside it,
   so marking a whole sentence does not count.
2. Fix: putting its correction back into the sentence gives the expected sentence.

Every other report is a false report. The error type is scored separately, on correct
reports only. A fix that differs from the expected one may still be right French, so it is
listed as "to review" until a person adds the sentence to `datasets/reviewed_fixes.json`.
"""

import argparse
import json
import re
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
MAX_EXTRA_WORDS = 2

CORRECT = "correct"
REVIEW = "to review"
NO_CHANGE = "no change"
NOT_IN_TEXT = "quote not in text"
NOT_AN_ERROR = "not an error"
TOO_WIDE = "marked too much"
WRONG_FIX = "wrong fix"
DUPLICATE = "duplicate"


def normalize(text):
    """Same sentence apart from apostrophe style and spacing."""
    return re.sub(r"' ", "'", " ".join(text.replace("\u2019", "'").split()))


def replace_span(text, start, end, new):
    return text[:start] + new + text[end:]


def overlaps(a, b, gap=0):
    """True when two spans share a character, or are at most `gap` characters apart."""
    return a["start"] < b["end"] + gap and b["start"] < a["end"] + gap


def extra_words(text, marked, expected):
    """How many words of `marked` lie completely outside `expected`."""
    return sum(
        1
        for word in re.finditer(r"\S+", text)
        if word.start() < marked["end"]
        and word.end() > marked["start"]
        and not (word.start() < expected["end"] and word.end() > expected["start"])
    )


def judge(case, report, reviewed, span):
    """Return (verdict, index of the expected error it is about or None)."""
    text = case["contentFr"]
    if normalize(report["original"]) == normalize(report["correction"]):
        return NO_CHANGE, None
    if span is None:
        return NOT_IN_TEXT, None

    fixed = normalize(replace_span(text, span["start"], span["end"], report["correction"]))
    expected = list(enumerate(case["expectedErrors"]))
    narrow = [(i, e) for i, e in expected if extra_words(text, span, e) <= MAX_EXTRA_WORDS]
    for i, e in narrow:
        # A missing word can be added from the word next to it: "acheter" -> "acheter une".
        if overlaps(span, e, gap=2) and fixed == normalize(
            replace_span(text, e["start"], e["end"], e["correction"])
        ):
            return CORRECT, i

    if not any(overlaps(span, e) for _, e in expected):
        return NOT_AN_ERROR, None
    placed = [i for i, e in narrow if overlaps(span, e)]
    if not placed:
        return TOO_WIDE, None
    decisions = reviewed.get(case["id"], {})
    if fixed in map(normalize, decisions.get("accepted", [])):
        return CORRECT, placed[0]
    if fixed in map(normalize, decisions.get("rejected", [])):
        return WRONG_FIX, placed[0]
    return REVIEW, placed[0]


def quote_span(report):
    """Where the model's own quote is, before the app cuts it to the change."""
    return report["quote"]["span"] if "quote" in report else report["locatedSpan"]


def score_row(case, row, reviewed=None):
    """Judge every report the model made on one case in one run."""
    reports, found = [], {}
    for report in row["errors"]:
        verdict, i = judge(case, report, reviewed or {}, report["locatedSpan"])
        if verdict == CORRECT:
            if i in found:
                verdict = DUPLICATE
            else:
                found[i] = report
        reports.append({**report, "verdict": verdict})

    expected = case["expectedErrors"]
    return {
        "caseId": case["id"],
        "clean": not expected,
        "expected": len(expected),
        "reports": reports,
        "missed": [e for i, e in enumerate(expected) if i not in found],
        "tp": len(found),
        "type_ok": sum(r["subcategory"] == expected[i]["subcategory"] for i, r in found.items()),
        "llm_place_ok": sum(r["llmSpan"] == quote_span(r) for r in found.values()),
    }


def ratio(part, whole):
    return part / whole if whole else None


def summarize(rows):
    """Add up the judged rows of one run."""
    tp = sum(r["tp"] for r in rows)
    expected = sum(r["expected"] for r in rows)
    reported = sum(len(r["reports"]) for r in rows)
    clean = [r for r in rows if r["clean"]]
    recall, precision = ratio(tp, expected), ratio(tp, reported)
    f1 = ratio(2 * tp, expected + reported)
    return {
        "tp": tp,
        "fp": reported - tp,
        "fn": expected - tp,
        "recall": (tp, expected, recall),
        "precision": (tp, reported, precision),
        "f1": (None, None, f1),
        "type": (sum(r["type_ok"] for r in rows), tp, ratio(sum(r["type_ok"] for r in rows), tp)),
        "llm_place": (
            sum(r["llm_place_ok"] for r in rows),
            tp,
            ratio(sum(r["llm_place_ok"] for r in rows), tp),
        ),
        "clean_flagged": (sum(bool(r["reports"]) for r in clean), len(clean), None),
        "verdicts": Counter(rep["verdict"] for r in rows for rep in r["reports"]),
    }


METRICS = [
    ("recall", "Recall: real errors found"),
    ("precision", "Precision: reports that are correct"),
    ("f1", "F1"),
    ("type", "Error type right, of the errors found"),
    ("llm_place", "Model's own offsets right, of the errors found"),
]


def percent(value):
    return "—" if value is None else f"{value:.0%}"


def report_markdown(label, split, meta, runs, failed, to_review):
    names = sorted(runs)
    cell = lambda m: percent(m[2]) if m[0] is None else f"{m[0]}/{m[1]} ({percent(m[2])})"
    lines = [
        f"# {label} · {split}",
        "",
        f"Model `{meta['model']}` · commit `{meta['commit']}` · {len(names)} runs · failed calls {failed}"
        + (f" · saved answers of `{meta['replayOf']}`, current code" if "replayOf" in meta else ""),
        "",
        "| | " + " | ".join(f"Run {n}" for n in names) + " | Average (lowest–highest) |",
        "|---" * (len(names) + 2) + "|",
    ]
    for key, title in METRICS:
        values = [runs[n][key][2] for n in names if runs[n][key][2] is not None]
        average = (
            f"**{percent(sum(values) / len(values))}** ({percent(min(values))}–{percent(max(values))})"
            if values
            else "—"
        )
        lines.append(f"| {title} | " + " | ".join(cell(runs[n][key]) for n in names) + f" | {average} |")
    flagged = [runs[n]["clean_flagged"] for n in names]
    lines.append(
        "| Correct texts wrongly flagged | "
        + " | ".join(f"{m[0]}/{m[1]}" for m in flagged)
        + f" | {sum(m[0] for m in flagged) / len(flagged):.1f} |"
    )
    lines += ["", "What happened to each report, all runs together:", ""]
    verdicts = sum((runs[n]["verdicts"] for n in names), Counter())
    lines += [f"- {verdict}: {count}" for verdict, count in verdicts.most_common()]
    if to_review:
        lines += ["", f"**Not final:** {to_review} reports still need a person to review the fix."]
    return "\n".join(lines) + "\n"


def read_jsonl(path):
    return [json.loads(line) for line in path.read_text("utf8").splitlines() if line.strip()]


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--label", required=True)
    parser.add_argument("--split", required=True, choices=["dev", "test"])
    parser.add_argument("--mistakes", action="store_true", help="list each wrong or missed item (dev only)")
    args = parser.parse_args()
    if args.mistakes and args.split == "test":
        parser.error("--mistakes is for dev only: reading test mistakes would turn test into dev")

    cases = {c["id"]: c for c in read_jsonl(HERE / "datasets" / "golden_v1.jsonl")}
    reviewed_path = HERE / "datasets" / "reviewed_fixes.json"
    reviewed = json.loads(reviewed_path.read_text("utf8")) if reviewed_path.exists() else {}
    rows = read_jsonl(HERE / "results" / "runs" / f"{args.label}.{args.split}.jsonl")

    judged, failed = {}, 0
    for row in rows:
        if row["failure"] is not None:
            failed += 1
            continue
        judged.setdefault(row["run"], []).append(score_row(cases[row["caseId"]], row, reviewed))
    if not judged:
        raise SystemExit("Every call failed, so there is nothing to score.")

    pending = {
        (r["caseId"], rep["original"], rep["correction"])
        for run in judged.values()
        for r in run
        for rep in r["reports"]
        if rep["verdict"] == REVIEW
    }
    runs = {n: summarize(run) for n, run in judged.items()}
    to_review = sum(run["verdicts"][REVIEW] for run in runs.values())
    print(report_markdown(args.label, args.split, rows[0], runs, failed, to_review))

    if pending:
        print("To review (is the corrected sentence right?):")
        for case_id, original, correction in sorted(pending):
            print(f"  {case_id}: {original!r} -> {correction!r}   in: {cases[case_id]['contentFr']}")
    if args.mistakes:
        for n in sorted(judged):
            for r in judged[n]:
                for rep in r["reports"]:
                    if rep["verdict"] != CORRECT:
                        print(f"run {n} {r['caseId']} [{rep['verdict']}] {rep['original']!r} -> {rep['correction']!r} ({rep['subcategory']})")
                for e in r["missed"]:
                    print(f"run {n} {r['caseId']} [missed] {e['original']!r} -> {e['correction']!r} ({e['subcategory']})")


if __name__ == "__main__":
    main()
