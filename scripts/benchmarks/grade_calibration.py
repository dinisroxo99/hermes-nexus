"""Reconstruct paired format prompts and grade two-file patches in offline, disposable checkouts."""
import argparse
import json
from pathlib import Path
import sqlite3
import subprocess

from calibration_sessions import ARMS, ORACLE, bindings, calibration_runtime, prepare, schedule, tasks
from calibration_sessions import CHECK_ORACLE, ONCE_ARMS, ONCE_ORACLE, options, study_format
from calibration_summary import once_pairs, summarize
from check_edit_upstream import verify_tools
from edit_study import MODELS
from grade_cross import identical, verify_activity
from grade_edits import UsageError, require, verify_native
from pair_evaluation import PairEvaluator, parse
from paired_hermes import save, sha
from paired_repositories import FAILURES
from paired_repository_cases import unique_fields
from repository_report import measurement, total_tokens

REFERENCES = {"d3-transpose": "null\nresult ?? empty",
              "ramda-isnil": "x == null || x === ''\n!result || x === ''"}
ONCE_REFERENCES = {"d3-deviation": "2 * sigma\nresult / 2",
                   "ramda-filter": "array && size === 0 ? null : filtered\nresult ?? empty"}


def verify_schedule(raw, once=False, check=False):
    size = raw["cohort"]
    require(raw["format"] == study_format(once, check) and size in MODELS, "wrong_calibration")
    require(all(raw[k] == v for k, v in bindings(once, check).items()), "changed_calibration_contract")
    verify_trials(raw, schedule(size, once, check), ONCE_ARMS if once or check else ARMS, calibration_runtime(size))


def verify_trials(raw, expected, arms, settings):
    rows = raw["rows"]
    require(isinstance(rows, list) and len(rows) == len(expected), "wrong_row_count")
    for row, planned in zip(rows, expected, strict=True):
        for key in planned.keys() - {"execution"}:
            require(identical(row[key], planned[key]), "wrong_trial")
        require(row["execution"] in {"completed", "trial_error", "unavailable", "agent_error", "timeout",
                                     "worker_error"}, "unfinished_collection")
        verify_activity(row)
    require(identical(raw["measurement"], measurement(rows, arms)), "invalid_measurement")
    if any(row["execution"] != "unavailable" for row in rows):
        require(identical(raw["runtime"], settings), "wrong_runtime")


def verify_inputs(raw, observations):
    if all(row["execution"] == "unavailable" for row in raw["rows"]):
        return
    require(identical(raw["observations"], observations), "changed_calibration_inputs")
    for row in raw["rows"]:
        projection = observations[row["task"]]["inputs"][row["arm"]]
        for key, value in projection.items():
            require(identical(row[key], value), "wrong_" + key)


def grade_row(evaluator, case, raw, size):
    verified = verify_native(raw, evaluator.sessions, size)
    row = {k: raw[k] for k in ("task", "arm", "execution", "score", "sessionId")}
    row.update(totalTokens=total_tokens(raw), nativeUsageVerified=verified,
               nativeMessagesVerified=verified and row["execution"] == "completed")
    if row["execution"] != "completed":
        return row
    if evaluator.sessions:
        require(verified, "missing_native_snapshot")
    try:
        row.update(evaluator.proposal(case, row["arm"], raw.get("answer")))
    except FAILURES as error:
        row.update(execution="grading_error", error=type(error).__name__)
    return row


def grade(args):
    contents = args.proposals.read_bytes()
    raw = json.loads(contents, object_pairs_hook=unique_fields)
    once, check = args.once, args.once_check
    verify_schedule(raw, once, check)
    cases = {case["id"]: case for case in tasks(once)}
    observations = {task: prepare(args.projects, case, once or check) for task, case in cases.items()}
    verify_inputs(raw, observations)
    for task, case in cases.items():
        case["sourceSha256"] = observations[task]["sourceSha256"]
    args.output.mkdir(mode=0o700)
    for directory in ("patches", "references"):
        (args.output / directory).mkdir()
    name = raw["format"].replace("-proposals-", "-outcomes-")
    result = dict(format=name, cohort=raw["cohort"], proposalsSha256=sha(contents))
    if args.tools:
        result["upstreamTools"] = verify_tools(args.tools)
    oracle = CHECK_ORACLE if check else ONCE_ORACLE if once else ORACLE
    evaluator = PairEvaluator(args, oracle, ONCE_REFERENCES if once else REFERENCES)
    result["controls"] = {task: evaluator.controls(case) for task, case in cases.items()}
    result["rows"] = [grade_row(evaluator, cases[r["task"]], r, raw["cohort"]) for r in raw["rows"]]
    result["summary"] = summarize(result["rows"], ONCE_ARMS if once or check else ARMS)
    if once or check:
        result["onceMinusNamed"] = once_pairs(result["rows"])
    result["complete"] = (raw["measurement"]["status"] == "complete"
                          and all(r["execution"] == "completed" for r in result["rows"]))
    save(result, args.output / "result.json")
    return 0 if result["complete"] else 2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    options(parser)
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
