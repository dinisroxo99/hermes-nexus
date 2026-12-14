"""Rebuild pinned inputs and test the generated patches with no model or network dependency."""
import argparse
import copy
import json
from pathlib import Path
import sqlite3
import subprocess
import sys

from edit_patches import evaluate_patch, verify_controls
from edit_report import save_report
from edit_sessions import MANIFEST, ORACLE, PROTOCOL, constrained_settings, corpus, expression_grammar
from edit_sessions import prepare_project, projection
from paired_hermes import HERE, sha
from paired_repositories import ENGINE_SHA, MODEL_SHA, plan, runtime_settings
from paired_repository_cases import unique_fields
from paired_worker import observe_usage
from repository_report import total_tokens

sys.path.insert(0, str(HERE.parents[1]))
from scripts.nexus_session_usage.snapshot import UsageError, open_snapshot


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def verify_plan(report, projects):
    require(report["format"] == "nexus-edit-proposals-v1", "unknown_proposal_format")
    for key, file in (("manifestSha256", MANIFEST), ("acceptanceSha256", ORACLE), ("protocolSha256", PROTOCOL)):
        require(report[key] == sha(file.read_bytes()), "changed_edit_contract")
    rows = report["rows"]
    require(isinstance(rows, list) and 16 <= len(rows) <= 128 and len(rows) % 16 == 0, "invalid_trial_count")
    scheduled = plan(projects, len(rows) // 16, adaptive=True)
    for row, expected in zip(rows, scheduled, strict=True):
        for key in ("project", "task", "arm", "revision", "repeat"):
            require(row[key] == expected[key] and type(row[key]) is type(expected[key]), "unexpected_trial")
        require(row["execution"] in {"completed", "agent_error", "timeout", "trial_error", "unavailable",
                                     "worker_error"}, "unfinished_collection")
        require(row.get("score") == "not_evaluated", "already_scored")
    if any("sessionId" in row or row["execution"] == "completed" for row in rows):
        expected = dict(runtime_settings(), status="ready", modelSha256=MODEL_SHA, engineSha256=ENGINE_SHA)
        if "grammarSha256" in report["runtime"]:
            expected.update(constrained_settings())
        require(report["runtime"] == expected, "unexpected_runtime")


def stable_observation(observation):
    stable = copy.deepcopy(observation)
    stable.pop("generationMs", None)
    adaptive = stable.get("adaptive", {})
    adaptive.pop("snapshotToken", None)
    for key in ("worktreeId", "repositoryId"):
        adaptive.get("revision", {}).pop(key, None)
    for item in adaptive.get("items", []):
        item["origin"]["witness"].pop("id", None)
    return stable


def verify_inputs(report, fresh):
    constrained = "grammarSha256" in report["runtime"]
    cases = {c["id"]: c for p in corpus() for c in p["cases"]}
    for row in report["rows"]:
        if "sessionId" not in row:
            require(row["execution"] in ("unavailable", "trial_error"), "missing_session")
            continue
        prefix = "grammar" if constrained else "edit"
        sid = f"{prefix}-{row['repeat']}-{row['task']}-{row['arm']}"
        require(row["sessionId"] == sid, "incorrect_session")
        grammar = sha(expression_grammar(cases[row["task"]]).encode()) if constrained else None
        require(row.get("grammarSha256") == grammar, "changed_grammar")
        if constrained:
            reads = row.get("fixtureReadCalls")
            paths = row.get("filesRead")
            if row["execution"] == "completed" or reads is not None or paths is not None:
                require(type(reads) is int and reads == 0 and paths == [], "unexpected_tool_activity")
        actual = fresh[row["task"]]
        stored = report["observations"][row["task"]]
        require(actual["sourceSha256"] == stored["sourceSha256"], "changed_source")
        require(row["promptSha256"] == actual["promptSha256"] == stored["promptSha256"], "changed_prompt")
        projected = (projection(row["arm"], actual) or "").encode()
        require(row["evidenceSha256"] == sha(projected) and row["evidenceBytes"] == len(projected)
                and projected == (projection(row["arm"], stored) or "").encode(), "changed_evidence")
        require(stable_observation(actual) == stable_observation(stored), "changed_evidence")
        if row["execution"] == "completed":
            require(row.get("checkoutClean") is True, "unverified_session_checkout")


def verify_messages(path, row):
    with open_snapshot(path) as db:
        def message(role, order):
            return db.execute("SELECT content FROM messages WHERE session_id=? AND role=? ORDER BY id "
                              + order + " LIMIT 1", (row["sessionId"], role)).fetchone()
        question = message("user", "ASC")
        answer = message("assistant", "DESC")
    require(question and sha(question[0].encode()) == row["promptSha256"], "native_prompt_mismatch")
    require(answer and answer[0] == row["answer"], "native_answer_mismatch")


def verify_native(row, folder):
    if not folder or row.get("nativeSnapshot", {}).get("status") != "retained":
        return False
    snapshot = row["nativeSnapshot"]
    name = row["sessionId"] + ".sqlite"
    require(snapshot["file"] == name, "wrong_database_name")
    path = folder.resolve(strict=True) / name
    require(not path.is_symlink() and path.stat().st_size <= 32 * 1024 * 1024, "unexpected_database")
    require(sha(path.read_bytes()) == snapshot["sha256"], "changed_database")
    actual = observe_usage(path, row["sessionId"], True)
    require(actual["usage"]["status"] == "present" and actual["usage"] == row["usage"]
            and actual["nativeMetadata"] == row["nativeMetadata"], "database_counter_mismatch")
    if row["execution"] == "completed":
        verify_messages(path, row)
    require(sha(path.read_bytes()) == snapshot["sha256"], "changed_database")
    return True


def clean_row(row):
    fields = ("project", "task", "revision", "repeat", "arm", "execution", "sessionId", "engineVersion",
              "score", "answer", "seconds", "usage", "totalTokens", "turnApiCalls", "turnExitReason",
              "filesRead", "fixtureReadCalls", "error", "timeoutSeconds", "nativeSnapshot", "nativeMetadata",
              "promptSha256", "evidenceSha256", "evidenceBytes", "checkoutClean", "grammarSha256")
    return {key: row[key] for key in fields if key in row}


def grade_row(args, trial, raw):
    row = clean_row(raw)
    row["totalTokens"] = total_tokens(row)
    row["nativeUsageVerified"] = verify_native(row, args.sessions)
    row["nativeMessagesVerified"] = row["nativeUsageVerified"] and row["execution"] == "completed"
    if row["execution"] != "completed":
        return row
    try:
        row.update(evaluate_patch(args.projects, trial, row.get("answer"), args.output / "patches"))
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        reason = str(error) if isinstance(error, RuntimeError) else type(error).__name__
        row.update(agentExecution="completed", execution="grading_error", error=reason, score="not_evaluated")
        if reason == "outside_edit_grant":
            row["outsideGrant"] = True
    return row


def build_controls(args, projects):
    folder = args.output / "references"
    folder.mkdir()
    controls = {}
    trials = {}
    for project in projects:
        for case in project["cases"]:
            trial = {**case, "project": project["id"], "revision": project["revision"]}
            control = verify_controls(args.projects, trial, folder)
            controls[case["id"]] = control
            trials[case["id"]] = {**trial, "sourceSha256": control["reference"]["sourceSha256"]}
    return controls, trials


def grade(args):
    projects = corpus()
    raw = args.proposals.read_bytes()
    proposals = json.loads(raw, object_pairs_hook=unique_fields)
    verify_plan(proposals, projects)
    fresh = {}
    for project in projects:
        fresh.update(prepare_project(args.projects, project))
    verify_inputs(proposals, fresh)
    args.output.mkdir(mode=0o700)
    (args.output / "patches").mkdir()
    controls, trials = build_controls(args, projects)
    keys = ("manifestSha256", "acceptanceSha256", "protocolSha256", "nexusBaseRevision",
            "implementationSha256", "runtime", "observations")
    report = {key: proposals[key] for key in keys}
    report.update(format="nexus-edit-results-v1", proposalsSha256=sha(raw), controls=controls,
                  unmeasured=["human_interventions", "runtime_retries", "host_confinement", "full_upstream_suite"])
    report["rows"] = [grade_row(args, trials[row["task"]], row) for row in proposals["rows"]]
    save_report(report, args.output)
    return 0 if report["measurement"]["status"] == "complete" else 2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("proposals", "projects", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--sessions", type=Path, help="verify retained private native snapshots")
    args = parser.parse_args()
    args.projects = args.projects.resolve()
    try:
        return grade(args)
    except (ValueError, KeyError, TypeError, OSError, RuntimeError, subprocess.SubprocessError,
            sqlite3.Error, UsageError) as error:
        reason = str(error) if type(error) in (ValueError, RuntimeError) else type(error).__name__
        raise SystemExit("Cannot verify edit evaluation: " + reason)


if __name__ == "__main__":
    raise SystemExit(main())
