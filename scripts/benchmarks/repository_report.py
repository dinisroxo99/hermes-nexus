"""Persist paired engineering outcomes separately from deterministic retrieval diagnostics."""
import csv
from collections import Counter
from itertools import combinations
import os

from paired_hermes import save
from paired_metrics import METRICS, contrasts, distribution, summarize, value

ARMS = ("baseline", "nexus", "compact")


def total_tokens(row):
    prompt = value(row, "prompt_tokens")
    output = value(row, "output_tokens")
    return prompt + output if prompt is not None and output is not None else None


def paired_outcomes(rows, left, right):
    groups = {}
    for row in rows:
        if row["execution"] == "completed":
            groups.setdefault((row["task"], row["repeat"]), {})[row["arm"]] = row
    counts = {"wins": 0, "losses": 0, "bothPassed": 0, "bothFailed": 0}
    deltas = []
    for group in groups.values():
        if left not in group or right not in group:
            continue
        a, b = group[left], group[right]
        passed = a["score"] == "pass", b["score"] == "pass"
        outcome = {(True, False): "losses", (False, True): "wins",
                   (True, True): "bothPassed", (False, False): "bothFailed"}[passed]
        counts[outcome] += 1
        first, second = total_tokens(a), total_tokens(b)
        if first is not None and second is not None:
            deltas.append(second - first)
    return {**counts, "scoredPairs": sum(counts.values()), "totalTokenDelta": distribution(deltas)}


def retrieval_summary(cases, key="retrieval"):
    observed = [c[key] for c in cases if c.get(key) is not None]
    hits = sum(r["hits"] for r in observed)
    returned = hits + sum(len(r["unexpected"]) for r in observed)
    expected = hits + sum(len(r["missing"]) for r in observed)
    return {"planned": len(cases), "observed": len(observed), "exact": sum(r["exact"] for r in observed),
            "hits": hits, "returned": returned, "expected": expected,
            "precision": hits / returned if returned else None, "recall": hits / expected if expected else None}


def summarize_trials(rows, arms):
    summary = summarize(rows, compact=True)
    if "adaptive" in arms:
        summary["scores"]["adaptive"] = dict(Counter(r["score"] for r in rows if r["arm"] == "adaptive"))
        for arm in ARMS:
            summary["pairedAdaptiveMinus" + arm.capitalize()] = contrasts(rows, arm, "adaptive")
    summary["outcomes"] = {}
    for arm in arms:
        samples = [r for r in rows if r["arm"] == arm]
        scored = [r for r in samples if r["execution"] == "completed"]
        passed = sum(r["score"] == "pass" for r in scored)
        summary["outcomes"][arm] = {
            "planned": len(samples), "scored": len(scored), "passed": passed,
            "firstAttemptSuccessRate": passed / len(scored) if scored else None,
            "notEvaluated": len(samples) - len(scored),
            "executions": dict(Counter(r["execution"] for r in samples))
        }
    summary["pairedOutcomes"] = {f"{b} minus {a}": paired_outcomes(rows, a, b) for a, b in combinations(arms, 2)}
    return summary


def measurement(rows, expected_arms):
    groups = {}
    for row in rows:
        arms = groups.setdefault((row["task"], row["repeat"]), set())
        if row["execution"] == "completed" and (value(row, "api_call_count") or 0) > 0:
            arms.add(row["arm"])
    observed = sum(arms == set(expected_arms) for arms in groups.values())
    status = "complete" if groups and observed == len(groups) else "partial" if observed else "unavailable"
    if any(row["execution"] in ("pending", "running") for row in rows):
        status = "in_progress"
    return {"expectedGroups": len(groups), "observedGroups": observed, "status": status}


def markdown(report):
    r = report["retrieval"]
    lines = ["# Repository evaluation", "", f"Manifest SHA-256 `{report['manifestSha256']}`", "",
             f"Retrieval observed {r['observed']}/{r['planned']} cases with {r['exact']} exact path sets.",
             f"Matched {r['hits']} of {r['expected']} expected paths across {r['returned']} returned paths.", "",
             "| Project | Task | Producer | Hits | Missing | Unexpected |", "|---|---|---|---:|---:|---:|"]
    for case in report["cases"]:
        evidence = case.get("evidence", {})
        score = case.get("retrieval")
        status = evidence.get("status", "unavailable")
        details = f"{score['hits']} | {len(score['missing'])} | {len(score['unexpected'])}" if score else "— | — | —"
        lines.append(f"| {case['project']} | {case['task']} | {status} | {details} |")
    m = report["measurement"]
    if report["adaptive"]:
        a = report["adaptiveRetrieval"]
        lines += ["", f"Static import briefs matched {a['hits']}/{a['expected']} paths "
                  f"with {a['exact']}/{a['observed']} exact sets and {a['returned']} returned paths."]
    lines += ["", "## Hermes outcomes", "", f"Measurement `{m['status']}`", ""]
    if report["rows"]:
        lines += [f"Measured groups {m['observedGroups']}/{m['expectedGroups']}.",
                  "", "| Arm | Planned | Scored | Passed | Unscored |", "|---|---:|---:|---:|---:|"]
        for arm, s in report["summary"]["outcomes"].items():
            lines.append(f"| {arm} | {s['planned']} | {s['scored']} | {s['passed']} | {s['notEvaluated']} |")
        lines += ["", "| Contrast | Pairs | Wins | Losses | Median total token delta (n) |",
                  "|---|---:|---:|---:|---:|"]
        for name, pair in report["summary"]["pairedOutcomes"].items():
            delta = pair["totalTokenDelta"]
            tokens = f"{delta['median']} ({delta['count']})" if delta else "—"
            lines.append(f"| {name} | {pair['scoredPairs']} | {pair['wins']} | {pair['losses']} | {tokens} |")
        incomplete = [r for r in report["rows"] if r["execution"] != "completed"]
        if incomplete:
            lines += ["", "| Task | Arm | Execution |", "|---|---|---|"]
            lines.extend(f"| {r['task']} | {r['arm']} | {r['execution']} |" for r in incomplete)
    lines += ["", "Each scored session has one attempt. Missing usage stays unknown.",
              "Retrieval measures matching paths. Task success requires an independently scored answer.", ""]
    return "\n".join(lines)


def persist(report, folder):
    arms = ARMS + ("adaptive",) if report["adaptive"] else ARMS
    report["retrieval"] = retrieval_summary(report["cases"])
    if report["adaptive"]:
        report["adaptiveRetrieval"] = retrieval_summary(report["cases"], "adaptiveRetrieval")
    report["summary"] = summarize_trials(report["rows"], arms)
    report["measurement"] = measurement(report["rows"], arms) if report["rows"] else {"status": "not_requested"}
    save(report, folder / "result.json")
    (folder / "report.md.tmp").write_text(markdown(report), encoding="utf-8")
    os.replace(folder / "report.md.tmp", folder / "report.md")
    if report["rows"]:
        fields = ["project", "task", "repeat", "arm", "execution", "score", "turnApiCalls", "checkoutClean"]
        keys = [*fields, "total_tokens", *METRICS]
        with (folder / "sessions.csv.tmp").open("w", newline="", encoding="utf-8") as file:
            writer = csv.DictWriter(file, fieldnames=keys)
            writer.writeheader()
            for row in report["rows"]:
                writer.writerow({**{k: row.get(k) for k in fields}, "total_tokens": total_tokens(row),
                                 **{k: value(row, k) for k in METRICS}})
        os.replace(folder / "sessions.csv.tmp", folder / "sessions.csv")
