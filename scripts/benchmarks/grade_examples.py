"""Replay inline examples, first-attempt edits and held-out contracts without inference."""
import argparse
import json
import math
from pathlib import Path
import sqlite3

from calibration_summary import summarize
from check_edit_upstream import verify_tools
from cross_sessions import expected_runtime
from edit_study import MODELS
from example_sessions import EXAMPLES, ExampleEvaluator, bindings, options, prepare, schedule, select, tasks
from grade_calibration import grade_row, verify_inputs, verify_trials
from grade_edits import UsageError, require, verify_messages
from paired_hermes import save, sha
from paired_repositories import FAILURES
from paired_repository_cases import unique_fields
from repository_report import paired_outcomes


def verify_schedule(raw, cases, study=EXAMPLES):
    size = raw["cohort"]
    require(raw["format"] == f"nexus-{study.name}-proposals-v1" and size in MODELS, "wrong_example_study")
    require(all(raw[k] == v for k, v in bindings(study).items()), "changed_example_contract")
    verify_trials(raw, schedule(size, cases, study), study.arms, expected_runtime(size))
    for row in raw["rows"]:
        if study.name == "feedback-startup" and ("engineVersion" in row or row["execution"] == "completed"):
            seconds = row["startupSeconds"]
            require(type(seconds) in (float, int) and math.isfinite(seconds) and seconds > 0, "bad_startup_time")
        if row["execution"] != "unavailable":
            tokens = row["evidenceTokens"]
            require(type(tokens) is int and tokens == study.tokens[row["task"]][row["arm"]], "invalid_example_budget")


def grade(args):
    contents = args.proposals.read_bytes()
    raw = json.loads(contents, object_pairs_hook=unique_fields)
    cases = tasks()
    study = select(args.feedback, args.startup_check)
    verify_schedule(raw, cases, study)
    fresh = {task: prepare(args.projects, case, study) for task, case in cases.items()}
    verify_inputs(raw, fresh)
    args.output.mkdir(mode=0o700)
    for name in ("references", "patches"):
        (args.output / name).mkdir()
    result = dict(format=f"nexus-{study.name}-outcomes-v1", cohort=raw["cohort"], proposalsSha256=sha(contents))
    if args.tools:
        result["upstreamTools"] = verify_tools(args.tools)
    evaluator = ExampleEvaluator(args)
    result["controls"] = {task: evaluator.controls(case) for task, case in cases.items()}
    rows = []
    for trial in raw["rows"]:
        row = grade_row(evaluator, cases[trial["task"]], trial, raw["cohort"])
        row["nativePromptVerified"] = row["nativeMessagesVerified"]
        if row["nativeUsageVerified"] and trial["execution"] == "agent_error" and trial.get("turnApiCalls"):
            # A stopped turn can have a continuation message. Only the initial question is the treatment.
            path = args.sessions / (trial["sessionId"] + ".sqlite")
            verify_messages(path, trial, prompt_only=True)
            require(sha(path.read_bytes()) == trial["nativeSnapshot"]["sha256"], "changed_database")
            row["nativePromptVerified"] = True
        row.update(usage=trial.get("usage"), repeat=trial["repeat"])
        if args.startup_check:
            row.update(startupSeconds=trial.get("startupSeconds"), initialSessionId=trial["initialSessionId"])
        rows.append(row)
    result["rows"] = rows
    if args.feedback:
        from feedback_study import corrections
        result["corrections"] = corrections(evaluator, cases, fresh, raw["cohort"], rows)
        result["summary"] = {role: summarize([r for r in rows if r["source"] == role], study.arms)
                             for role in result["corrections"]}
    else:
        result["summary"] = summarize(rows, study.arms)
        result["examplesMinusCompact"] = paired_outcomes(rows, *study.arms)
    result["complete"] = (raw["measurement"]["status"] == "complete"
                          and all(r["execution"] == "completed" for r in rows))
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
        raise SystemExit("Cannot verify executable examples: " + reason)


if __name__ == "__main__":
    raise SystemExit(main())
