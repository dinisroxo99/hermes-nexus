"""Replay the four named-response tasks without sending any new model requests."""
import json
import subprocess

from check_edit_upstream import verify_tools
from cross_study import NAMED_ORACLE, bindings, prepare, projects
from edit_patches import environment
from edit_report import save_report
from edit_sessions import STRATEGIES
from grade_cross import contract_results, grading_cli, verified_row, verify_inputs, verify_plan
from grade_edits import require
from pair_evaluation import PairEvaluator
from paired_hermes import HERE, sha
from paired_repositories import FAILURES
from paired_repository_cases import unique_fields
from repository_report import total_tokens

REFERENCES = {
    "d3-minindex": "minIndex + 1\nresult - 1",
    "d3-quantile": "+p / 100\n50",
    "ramda-all": "idx > 0\nresult || size === 0",
    "ramda-times": "len === 0 ? undefined : list\nresult ?? empty",
}


class NamedEvaluator(PairEvaluator):
    def diagnostics(self, work, case):
        # Added after collection began. No supplemental result can turn a primary failure into a pass or vice versa.
        script = HERE / "named-boundaries.mjs"
        try:
            cmd = ["node", "--no-warnings", "--max-old-space-size=96", str(script), case["id"], str(work)]
            proc = subprocess.run(cmd, cwd=work, env=environment(), capture_output=True, check=True, timeout=15)
            data = json.loads(proc.stdout, object_pairs_hook=unique_fields)
            require(isinstance(data["failed"], list) and data["total"] > 0
                    and data["passed"] + len(data["failed"]) == data["total"], "invalid_boundary_counts")
            return {"boundaries": dict(data, status="complete", scriptSha256=sha(script.read_bytes()))}
        except (*FAILURES, TypeError, KeyError):
            return {"boundaries": {"status": "unavailable"}}

    def grade(self, case, raw, size):
        row = verified_row(self.sessions, raw, size)
        row["callBinding"] = "alias" if "result" in case["edits"][1]["aliases"] else "fixed"
        if row["execution"] != "completed":
            return row
        try:
            row.update(self.proposal(case, "named", row.get("answer")))
        except FAILURES as error:
            row.update(execution="grading_error", agentExecution="completed", error=type(error).__name__)
            if isinstance(error, RuntimeError) and str(error) == "outside_edit_grant":
                row["outsideGrant"] = True
        return row


def measured_tasks(rows):
    observed = {}
    for row in rows:
        arms = observed.setdefault(row["task"], set())
        if row["execution"] == "completed" and total_tokens(row) is not None:
            arms.add(row["arm"])
    return [task for task, arms in observed.items() if arms == set(STRATEGIES)]


def format_results(rows):
    matched = measured_tasks(rows)
    arms = {}
    for arm in STRATEGIES:
        completed = [r for r in rows if r["arm"] == arm and r["execution"] == "completed"]
        aliases = [r for r in completed if r["callBinding"] == "alias"]
        common = [r for r in completed if r["task"] in matched]
        arms[arm] = {
            "scored": len(completed),
            "formatValid": sum(r["formatValid"] for r in completed),
            "syntaxValid": sum(r["syntaxValid"] for r in completed),
            "aliasTrials": len(aliases),
            "aliasKept": sum(r["requiredCall"] is True for r in aliases),
            "aliasUnknown": sum(r["requiredCall"] is None for r in aliases),
            "fixedCallTrials": len(completed) - len(aliases),
            "matchedPasses": sum(r["score"] == "pass" for r in common),
            "matchedTokens": sum(total_tokens(r) for r in common) if common else None,
        }
    return {"matchedTasks": matched, "arms": arms}


def rebuild(args, proposals):
    verify_plan(proposals, named=True)
    corpus = projects(named=True)
    fresh = {}
    for project in corpus:
        fresh.update(prepare(args.projects, project, named=True))
    verify_inputs(proposals, fresh, named=True)
    cases = {}
    for project in corpus:
        for case in project["cases"]:
            task = case["id"]
            cases[task] = dict(case, project=project["id"], revision=project["revision"],
                               sourceSha256=fresh[task]["sourceSha256"])
    return cases


def grade(args):
    contents = args.proposals.read_bytes()
    proposals = json.loads(contents, object_pairs_hook=unique_fields)
    cases = rebuild(args, proposals)
    args.output.mkdir(mode=0o700)
    for name in ("references", "patches"):
        (args.output / name).mkdir()
    report = {key: proposals[key] for key in ("cohort", "nexusBaseRevision", "implementationSha256", "runtime")}
    report.update(bindings(named=True), format="nexus-named-results-v1", proposalsSha256=sha(contents))
    if args.tools:
        report["upstreamTools"] = verify_tools(args.tools)
    evaluator = NamedEvaluator(args, NAMED_ORACLE, REFERENCES)
    report["controls"] = {task: evaluator.controls(case) for task, case in cases.items()}
    rows = [evaluator.grade(cases[r["task"]], r, proposals["cohort"]) for r in proposals["rows"]]
    report.update(rows=rows, contracts=contract_results(rows), responses=format_results(rows))
    save_report(report, args.output)
    return 0 if report["measurement"]["status"] == "complete" else 2


if __name__ == "__main__":
    raise SystemExit(grading_cli(__doc__, grade))
