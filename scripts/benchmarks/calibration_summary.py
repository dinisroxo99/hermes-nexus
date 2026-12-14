"""Summarize format feasibility separately from executable acceptance."""
from calibration_sessions import ARMS, schedule
from edit_study import MODELS


def summarize(rows):
    results = {}
    for arm in ARMS:
        cohort = [r for r in rows if r["arm"] == arm]
        scored = [r for r in cohort if r["execution"] == "completed"]
        tokens = [r.get("totalTokens") for r in scored]
        tested = [r for r in scored if "checks" in r]
        results[arm] = {
            "planned": len(cohort),
            "scored": len(scored),
            "formatValid": sum(r["formatValid"] for r in scored),
            "syntaxValid": sum(r["syntaxValid"] for r in scored),
            "callPreserved": sum(r["requiredCall"] is True for r in scored),
            "callUnknown": sum(r["requiredCall"] is None for r in scored),
            "tested": len(tested),
            "callerRegressions": sum(bool(r["checks"]["caller"]["failed"]) for r in tested),
            "passed": sum(r["score"] == "pass" for r in scored),
            "totalTokens": sum(tokens) if tokens and None not in tokens else None,
        }
    return results


def complete(report):
    size = report["cohort"]
    expected = schedule(size)
    keys = [(r["task"], r["arm"]) for r in expected]
    rows = report["rows"]
    if not report["complete"] or keys != [(r["task"], r["arm"]) for r in rows]:
        return False
    if any(row["execution"] != "completed" for row in rows):
        return False
    for task, _ in keys:
        controls = report["controls"].get(task, {})
        if not {"original", "callerOnly", "providerOnly", "reference"}.issubset(controls):
            return False
        if controls.get("reference", {}).get("score") != "pass":
            return False
    return True


def compare(reports):
    """Apply the predeclared selection rule only to complete, independently graded cohorts."""
    if sorted(r["cohort"] for r in reports) != sorted(MODELS) or not all(complete(r) for r in reports):
        return {"selection": "incomplete"}
    pairs = []
    for report in reports:
        rows = {(r["task"], r["arm"]): r for r in report["rows"]}
        for task, arm in rows:
            if arm == "lines":
                pairs.append((rows[task, "lines"], rows[task, "named"]))
    by_model = {r["cohort"]: summarize(r["rows"]) for r in reports}
    delta = sum(("checks" in named) - ("checks" in lines) for lines, named in pairs)
    wins = sum(a["score"] != "pass" and b["score"] == "pass" for a, b in pairs)
    losses = sum(a["score"] == "pass" and b["score"] != "pass" for a, b in pairs)
    no_drop = all(m["named"]["passed"] >= m["lines"]["passed"] for m in by_model.values())
    selection = "named" if delta > 0 and not losses and no_drop else "lines"
    return {"selection": selection, "pairs": len(pairs), "namedTestedDelta": delta,
            "namedWins": wins, "namedLosses": losses,
            "feasibilityOnly": not any(r["score"] == "pass" for pair in pairs for r in pair)}
