"""Descriptive paired edit metrics. Keep proposal failures, tested patches and controls distinct."""
import csv

from edit_sessions import STRATEGIES
from paired_hermes import save
from paired_metrics import METRICS, value
from repository_report import measurement, summarize_trials, total_tokens


def edit_summary(rows):
    summary = summarize_trials(rows, STRATEGIES)
    for arm, result in summary["outcomes"].items():
        scope = [r["outsideGrant"] for r in rows if r["arm"] == arm and r.get("outsideGrant") is not None]
        graded = [row for row in rows if row["arm"] == arm and row.get("checks")]
        regressed = sum(row["regressed"] for row in graded)
        result.update(patchesTested=len(graded), regressions=regressed,
                      regressionRate=regressed / len(graded) if graded else None,
                      scopeChecks=len(scope), outsideGrant=sum(scope) if scope else None)
    return summary


def response_table(responses):
    tasks = ", ".join(responses["matchedTasks"]) or "none"
    lines = ["", "Common tasks with measured usage in all four arms are " + tasks + ".",
             "Format, syntax and call counts cover all scored replies. Fixed calls have no editable alias.", "",
             "| Arm | Format | Syntax | Alias retained | Alias unknown | Fixed calls | Matched passes | Matched tokens |",
             "|---|---:|---:|---:|---:|---:|---:|---:|"]
    for arm, values in responses["arms"].items():
        counts = [f"{values[k]}/{values['scored']}" for k in ("formatValid", "syntaxValid")]
        counts.append(f"{values['aliasKept']}/{values['aliasTrials']}" if values["aliasTrials"] else "n/a")
        for key in ("aliasUnknown", "fixedCallTrials", "matchedPasses", "matchedTokens"):
            counts.append(str(values[key]) if values[key] is not None else "unknown")
        lines.append("| " + arm + " | " + " | ".join(counts) + " |")
    return lines


def markdown(report):
    lines = ["# Paired code changes", "", f"Source record SHA-256 `{report['proposalsSha256']}`", "",
             "| Task | Baseline | Full | Compact | Adaptive |", "|---|---|---|---|---|"]
    groups = {}
    for row in report["rows"]:
        key = (row["task"], row["repeat"])
        outcome = row["score"] if row["execution"] == "completed" else row["execution"]
        groups.setdefault(key, {})[row["arm"]] = outcome
    for (task, repeat), results in groups.items():
        lines.append(f"| {task} ({repeat}) | " + " | ".join(results[a] for a in STRATEGIES) + " |")
    lines += ["", "| Arm | Planned | Scored | Tested patches | Passed | Regressions | Unscored |",
              "|---|---:|---:|---:|---:|---:|---:|"]
    for arm, result in report["summary"]["outcomes"].items():
        fields = ("planned", "scored", "patchesTested", "passed", "regressions", "notEvaluated")
        lines.append("| " + arm + " | " + " | ".join(str(result[k]) for k in fields) + " |")
    if "contracts" in report:
        lines += ["", "A patch can fail multiple groups. Only tested patches enter this table.", "",
                  "| Arm | Tested | Missed change | Provider regressions | Caller regressions |",
                  "|---|---:|---:|---:|---:|"]
        for arm, group in report["contracts"].items():
            failures = [group[key]["patchesFailed"] for key in ("acceptance", "regression", "caller")]
            lines.append(f"| {arm} | {group['tested']} | " + " | ".join(map(str, failures)) + " |")
    if "responses" in report:
        lines += response_table(report["responses"])
    lines += ["", "| Difference | Scored pairs | Wins | Losses | Median total token delta (n) |",
              "|---|---:|---:|---:|---:|"]
    for key, result in report["summary"]["pairedOutcomes"].items():
        delta = result["totalTokenDelta"]
        text = f"{delta['median']} ({delta['count']})" if delta else "unknown"
        lines.append(f"| {key} | {result['scoredPairs']} | {result['wins']} | {result['losses']} | {text} |")
    lines += ["", "Pass requires the new behavior and the preserved contracts. Invalid and unchanged answers fail.",
              "Requested contract changes may replace selected upstream expectations.",
              "Reference controls do not enter model scores. Only tested patches have regression observations.", ""]
    return "\n".join(lines)


def save_report(report, directory):
    rows = report["rows"]
    report["summary"] = edit_summary(rows)
    report["measurement"] = measurement(rows, STRATEGIES)
    save(report, directory / "result.json")
    (directory / "report.md").write_text(markdown(report), encoding="utf-8")
    fields = ["project", "task", "repeat", "arm", "execution", "score", "regressed", "outsideGrant",
              "patchSha256", "validationSeconds", "turnApiCalls"]
    if "responses" in report:
        fields.extend(["formatValid", "syntaxValid", "callBinding", "requiredCall", "evidenceTokens"])
    with (directory / "edits.csv").open("x", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=[*fields, *METRICS, "total_tokens"])
        writer.writeheader()
        for row in rows:
            writer.writerow({**{k: row.get(k) for k in fields}, **{k: value(row, k) for k in METRICS},
                             "total_tokens": total_tokens(row)})
