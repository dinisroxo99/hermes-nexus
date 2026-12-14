"""Reconstruct paired format prompts and grade two-file patches in offline, disposable checkouts."""
import argparse
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile

from calibration_sessions import ARMS, FORMAT, ORACLE, bindings, calibration_runtime, prepare, schedule, tasks
from calibration_summary import summarize
from check_edit_upstream import verify_tools
from cross_patches import apply_edits, check_scope, measure_pair, partial_control, record_patch, score_pair
from cross_upstream import observe
from edit_patches import environment
from edit_study import MODELS
from grade_cross import identical, verify_activity
from grade_edits import UsageError, require, verify_native
from paired_hermes import HERE, save, sha
from paired_repositories import FAILURES
from paired_repository_cases import checkout, unique_fields
from repository_report import measurement, total_tokens

REFERENCES = {"d3-transpose": "null\nresult ?? empty",
              "ramda-isnil": "x == null || x === ''\n!result || x === ''"}


def verify_schedule(raw):
    size = raw["cohort"]
    require(raw["format"] == FORMAT and size in MODELS, "wrong_calibration")
    require(all(raw[k] == v for k, v in bindings().items()), "changed_calibration_contract")
    rows = raw["rows"]
    expected = schedule(size)
    require(isinstance(rows, list) and len(rows) == len(expected), "wrong_row_count")
    for row, planned in zip(rows, expected, strict=True):
        for key in planned.keys() - {"execution"}:
            require(identical(row[key], planned[key]), "wrong_trial")
        require(row["execution"] in {"completed", "trial_error", "unavailable", "agent_error", "timeout",
                                     "worker_error"}, "unfinished_collection")
        verify_activity(row)
    require(identical(raw["measurement"], measurement(rows, ARMS)), "invalid_measurement")
    if any(row["execution"] != "unavailable" for row in rows):
        require(identical(raw["runtime"], calibration_runtime(size)), "wrong_runtime")


def verify_inputs(raw, observations):
    if all(row["execution"] == "unavailable" for row in raw["rows"]):
        return
    require(identical(raw["observations"], observations), "changed_calibration_inputs")
    for row in raw["rows"]:
        projection = observations[row["task"]]["inputs"][row["arm"]]
        for key, value in projection.items():
            require(identical(row[key], value), "wrong_" + key)


def parse(case, arm, answer):
    payload = {"edits": case["edits"], "format": arm, "answer": answer}
    result = subprocess.run(["node", str(HERE / "calibration-parse.mjs")], cwd=HERE, env=environment(),
                            input=json.dumps(payload), text=True, timeout=12, capture_output=True, check=True)
    return json.loads(result.stdout)


def evaluate(args, case, parsed, directory):
    result = {k: parsed[k] for k in ("formatValid", "syntaxValid", "requiredCall")}
    if parsed["status"] != "proposed":
        return dict(result, score=parsed["status"], filesModified=[], regressed=None)
    with tempfile.TemporaryDirectory(prefix="calibration-grade-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(args.projects / case["project"], work, case["revision"])
        expected, patch = apply_edits(work, case, parsed["expressions"])
        checks = measure_pair(work, case["id"], ORACLE)
        check_scope(work, case, expected)
    result.update(score_pair(checks), filesModified=list(expected), patchSha256=record_patch(directory, patch),
                  editedSha256={p: sha(s.encode()) for p, s in expected.items()}, outsideGrant=False)
    if args.tools:
        result["upstream"] = observe(args, case, parsed["pair"], result["patchSha256"])
    return result


def controls(args, case):
    parsed = parse(case, "lines", REFERENCES[case["id"]])
    provider, caller = parsed["expressions"]
    result = {}
    for key, changes in (("original", [None, None]), ("providerOnly", [provider, None]), ("callerOnly", [None, caller])):
        result[key] = partial_control(args.projects, case, changes, ORACLE)
    require(result["original"]["acceptance"]["passed"] == 0
            and score_pair(result["original"])["score"] == "acceptance_failed", "bad_original")
    first = result["providerOnly"]
    require(not first["acceptance"]["failed"] and not first["regression"]["failed"]
            and first["caller"]["failed"], "bad_provider_control")
    require(result["callerOnly"]["acceptance"]["passed"] == 0, "bad_caller_control")
    result["reference"] = evaluate(args, case, parsed, args.output / "references")
    require(result["reference"]["score"] == "pass", "bad_reference")
    if args.tools:
        result["originalUpstream"] = observe(args, case)
    return result


def grade_row(args, case, raw, size):
    verified = verify_native(raw, args.sessions, size)
    row = {k: raw[k] for k in ("task", "arm", "execution", "score", "sessionId")}
    row.update(totalTokens=total_tokens(raw), nativeUsageVerified=verified,
               nativeMessagesVerified=verified and row["execution"] == "completed")
    if row["execution"] != "completed":
        return row
    if args.sessions:
        require(verified, "missing_native_snapshot")
    try:
        parsed = parse(case, row["arm"], raw.get("answer"))
        row.update(evaluate(args, case, parsed, args.output / "patches"))
    except FAILURES as error:
        row.update(execution="grading_error", error=type(error).__name__)
    return row


def grade(args):
    contents = args.proposals.read_bytes()
    raw = json.loads(contents, object_pairs_hook=unique_fields)
    verify_schedule(raw)
    cases = {case["id"]: case for case in tasks()}
    observations = {task: prepare(args.projects, case) for task, case in cases.items()}
    verify_inputs(raw, observations)
    for task, case in cases.items():
        case["sourceSha256"] = observations[task]["sourceSha256"]
    args.output.mkdir(mode=0o700)
    for directory in ("patches", "references"):
        (args.output / directory).mkdir()
    result = dict(format="nexus-calibration-outcomes-v1", cohort=raw["cohort"], proposalsSha256=sha(contents))
    if args.tools:
        result["upstreamTools"] = verify_tools(args.tools)
    result["controls"] = {task: controls(args, case) for task, case in cases.items()}
    result["rows"] = [grade_row(args, cases[r["task"]], r, raw["cohort"]) for r in raw["rows"]]
    result["summary"] = summarize(result["rows"])
    result["complete"] = (raw["measurement"]["status"] == "complete"
                          and all(r["execution"] == "completed" for r in result["rows"]))
    save(result, args.output / "result.json")
    return 0 if result["complete"] else 2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("proposals", "projects", "output", "sessions", "tools"):
        parser.add_argument("--" + name, type=Path, required=name not in {"sessions", "tools"})
    args = parser.parse_args()
    args.projects = args.projects.resolve()
    if args.tools:
        args.tools = args.tools.resolve()
    try:
        return grade(args)
    except (*FAILURES, KeyError, TypeError, sqlite3.Error, UsageError) as error:
        reason = str(error) if type(error) in (ValueError, RuntimeError) else type(error).__name__
        raise SystemExit("Cannot verify calibration: " + reason)


if __name__ == "__main__":
    raise SystemExit(main())
