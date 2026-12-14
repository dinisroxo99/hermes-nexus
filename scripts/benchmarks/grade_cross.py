"""Rebuild two-module evidence, check native records when supplied, then apply and test validated edits."""
import argparse
import copy
import json
from pathlib import Path
import sqlite3
import subprocess

from cross_patches import evaluate_pair, verify_pair_controls
from cross_sessions import expected_runtime, inputs
from cross_study import BUDGET, FORMAT, NAMED_FORMAT, bindings, prepare, projects
from cross_upstream import diagnose
from edit_report import save_report
from edit_sessions import STRATEGIES
from edit_study import MODELS
from grade_edits import UsageError, clean_row, require, verify_native
from paired_hermes import sha
from paired_repositories import FAILURES, plan
from paired_repository_cases import unique_fields
from repository_report import measurement, total_tokens


def identical(left, right):
    return json.dumps(left, sort_keys=True, allow_nan=False) == json.dumps(right, sort_keys=True, allow_nan=False)


def verify_plan(report, named=False):
    size = report["cohort"]
    require(report["format"] == (NAMED_FORMAT if named else FORMAT) and size in MODELS, "unexpected_cross_format")
    require(all(report[key] == digest for key, digest in bindings(named).items()), "changed_cross_contract")
    scheduled = plan(projects(named), 1, True)
    rows = report["rows"]
    require(isinstance(rows, list) and len(rows) == len(scheduled), "invalid_trial_count")
    for row, expected in zip(rows, scheduled, strict=True):
        for key in ("project", "task", "arm", "revision", "repeat", "score"):
            require(identical(row[key], expected[key]), "unexpected_trial")
        require(row["execution"] in {"completed", "agent_error", "timeout", "trial_error", "unavailable",
                                     "worker_error"}, "unfinished_collection")
    require(identical(measurement(rows, STRATEGIES), report["measurement"]), "inconsistent_measurement")
    if any("sessionId" in row or row["execution"] != "unavailable" for row in rows):
        require(identical(report["runtime"], expected_runtime(size)), "unexpected_runtime")


def stable(observation):
    """Exclude clone-local IDs and wall time only. Keep both source hashes and every declared example."""
    data = copy.deepcopy(observation)
    data.pop("generationMs")
    brief = data["brief"]
    brief.pop("snapshotToken")
    brief["revision"].pop("worktreeId")
    brief["revision"].pop("repositoryId")
    brief["edge"]["witness"].pop("id")
    return data


def verify_row(row, size, observation, named=False):
    for key, value in inputs(size, row, observation, named).items():
        require(identical(row[key], value), "changed_" + key)
    tokens = row["evidenceTokens"]
    require(type(tokens) is int and 0 <= tokens <= BUDGET and (tokens == 0) == (row["arm"] == "baseline"),
            "invalid_evidence_budget")
    verify_activity(row)


def verify_activity(row):
    usage = row.get("usage") or {}
    if "sessionId" in usage or usage.get("status") == "present":
        require(usage.get("sessionId") == row["sessionId"], "incorrect_usage_session")
    if usage.get("status") == "present":
        require(all(type(n) is int and n >= 0 for n in usage["counters"].values()), "invalid_usage_counters")
    if row["execution"] == "completed" or "fixtureReadCalls" in row or "filesRead" in row:
        reads = row.get("fixtureReadCalls")
        require(type(reads) is int and reads == 0 and row.get("filesRead") == [], "unexpected_tool_activity")
    if row["execution"] == "completed":
        require(row.get("checkoutClean") is True, "unverified_session_checkout")
        require(identical(row["totalTokens"], total_tokens(row)), "inconsistent_token_total")


def verify_inputs(report, fresh, named=False):
    if all(row["execution"] == "unavailable" and "sessionId" not in row for row in report["rows"]):
        return
    require(set(report["observations"]) == set(fresh), "invalid_observation_set")
    for key, item in fresh.items():
        require(identical(stable(item), stable(report["observations"][key])), "changed_evidence")
    for row in report["rows"]:
        verify_row(row, report["cohort"], fresh[row["task"]], named)


def controls(args, fresh):
    directory = args.output / "references"
    directory.mkdir()
    results, trials = {}, {}
    for project in projects():
        for case in project["cases"]:
            task = case["id"]
            trial = dict(case, project=project["id"], revision=project["revision"], sourceSha256=fresh[task]["sourceSha256"])
            results[task] = verify_pair_controls(args.projects, trial, directory)
            trials[task] = trial
    return results, trials


def verified_row(sessions, raw, size):
    row = clean_row(raw)
    row["evidenceTokens"] = raw.get("evidenceTokens")
    row["totalTokens"] = total_tokens(row)
    row["nativeUsageVerified"] = verify_native(row, sessions, size) if "sessionId" in row else False
    row["nativeMessagesVerified"] = row["nativeUsageVerified"] and row["execution"] == "completed"
    if sessions and row["execution"] == "completed":
        require(row["nativeMessagesVerified"], "missing_native_snapshot")
    return row


def grade_row(args, trial, raw, size):
    row = verified_row(args.sessions, raw, size)
    if row["execution"] != "completed":
        return row
    try:
        row.update(evaluate_pair(args.projects, trial, row.get("answer"), args.output / "patches"))
    except FAILURES as error:
        reason = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        row.update(agentExecution="completed", execution="grading_error", error=reason, score="not_evaluated")
        if reason == "outside_edit_grant":
            row["outsideGrant"] = True
    return row


def contract_results(rows):
    results = {}
    for arm in STRATEGIES:
        group = [row for row in rows if row["arm"] == arm and row.get("checks")]
        results[arm] = {"tested": len(group)}
        for key in ("acceptance", "regression", "caller"):
            checks = [r["checks"][key] for r in group]
            results[arm][key] = {
                "patchesFailed": sum(bool(c["failed"]) for c in checks),
                "passed": sum(c["passed"] for c in checks),
                "total": sum(c["total"] for c in checks),
            }
    return results


def grade(args):
    raw = args.proposals.read_bytes()
    proposals = json.loads(raw, object_pairs_hook=unique_fields)
    verify_plan(proposals)
    fresh = {}
    for project in projects():
        fresh.update(prepare(args.projects, project))
    verify_inputs(proposals, fresh)
    args.output.mkdir(mode=0o700)
    (args.output / "patches").mkdir()
    verified, trials = controls(args, fresh)
    keys = ("cohort", "nexusBaseRevision", "implementationSha256", "runtime", "observations")
    report = {key: proposals[key] for key in keys}
    report.update(bindings(), format="nexus-cross-results-v1", proposalsSha256=sha(raw), controls=verified,
                  unmeasured=["human_interventions", "runtime_retries", "host_confinement", "full_upstream_suite"])
    rows = [grade_row(args, trials[r["task"]], r, proposals["cohort"]) for r in proposals["rows"]]
    report["rows"] = rows
    report["contracts"] = contract_results(rows)
    if args.tools:
        diagnose(args, trials, report)
    save_report(report, args.output)
    return 0 if report["measurement"]["status"] == "complete" else 2


def grading_cli(description, run):
    parser = argparse.ArgumentParser(description=description)
    for name in ("proposals", "projects", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--sessions", type=Path, help="verify retained private SQLite records")
    parser.add_argument("--tools", type=Path, help="parent of pinned Mocha and internmap node_modules")
    args = parser.parse_args()
    args.projects = args.projects.resolve()
    if args.tools:
        args.tools = args.tools.resolve()
    try:
        return run(args)
    except (ValueError, KeyError, TypeError, OSError, RuntimeError, subprocess.SubprocessError,
            sqlite3.Error, UsageError) as error:
        reason = str(error) if type(error) in (ValueError, RuntimeError) else type(error).__name__
        raise SystemExit("Cannot verify cross-module evaluation: " + reason)


def main():
    return grading_cli(__doc__, grade)


if __name__ == "__main__":
    raise SystemExit(main())
