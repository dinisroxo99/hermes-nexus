"""Summarize format feasibility separately from executable acceptance."""
from calibration_sessions import ARMS, ONCE_ARMS, schedule
from edit_study import MODELS
from paired_metrics import distribution


def summarize(rows, arms=ARMS):
    results = {}
    for arm in arms:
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
        if arms == ONCE_ARMS:
            probes = [r["checks"]["invocation"] for r in tested]
            results[arm].update(invocationChecks=sum(c["total"] for c in probes),
                                invocationFailures=sum(len(c["failed"]) for c in probes),
                                providerRegressions=sum(bool(r["checks"]["regression"]["failed"]) for r in tested))
    return results


def complete(report, once=False):
    size = report["cohort"]
    expected = schedule(size, once)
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


def once_pairs(rows):
    observed = {(r["task"], r["arm"]): r for r in rows if r["execution"] == "completed"}
    pairs = [(r, observed[task, "once"]) for (task, arm), r in observed.items()
             if arm == "named" and (task, "once") in observed]
    deltas = [b["totalTokens"] - a["totalTokens"] for a, b in pairs
              if a.get("totalTokens") is not None and b.get("totalTokens") is not None]
    return {
        "pairs": len(pairs),
        "onceWins": sum(a["score"] != "pass" and b["score"] == "pass" for a, b in pairs),
        "onceLosses": sum(a["score"] == "pass" and b["score"] != "pass" for a, b in pairs),
        "onceCallDelta": sum((b["requiredCall"] is True) - (a["requiredCall"] is True) for a, b in pairs),
        "onceTestedDelta": sum(("checks" in b) - ("checks" in a) for a, b in pairs),
        "totalTokenDelta": distribution(deltas),
    }


def compare_once(reports):
    """Apply the predeclared rule to the two verified caller calibration reports."""
    if sorted(r["cohort"] for r in reports) != sorted(MODELS) or not all(complete(r, True) for r in reports):
        return {"selection": "incomplete"}
    by_model = {r["cohort"]: once_pairs(r["rows"]) for r in reports}
    strict = [summarize(r["rows"], ONCE_ARMS)["once"] for r in reports]
    retained = all(m["callPreserved"] == m["planned"] and m["invocationFailures"] == 0 for m in strict)
    gain = retained and sum(m["onceCallDelta"] for m in by_model.values()) > 0
    win = any(m["onceWins"] for m in by_model.values())
    loss = any(m["onceLosses"] for m in by_model.values())
    return {"selection": "once" if gain and win and not loss else "named",
            "feasibilityGain": gain, "byModel": by_model}
