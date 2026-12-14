"""Run selected unmodified upstream Mocha files as a secondary compatibility diagnostic."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile

from edit_patches import REFERENCES, apply_change, check_change, environment, parse_expression
from edit_sessions import corpus, prepare_project, source_bytes
from edit_study import cohort
from grade_edits import require, verify_inputs, verify_plan
from paired_hermes import save, sha
from paired_repository_cases import checkout, unique_fields, verify_checkout

TESTS = {"d3-variance": "test/variance-test.js", "d3-maxindex": "test/maxIndex-test.js",
         "ramda-divide": "test/divide.js", "ramda-or": "test/or.js",
         "d3-ascending": "test/ascending-test.js", "d3-range": "test/range-test.js",
         "ramda-mathmod": "test/mathMod.js", "ramda-default": "test/defaultTo.js"}


def mocha(tools, work, task):
    return mocha_file(tools, work, TESTS[task])


def mocha_file(tools, work, test_file):
    runner = tools / "node_modules/mocha/bin/mocha.js"
    command = ["node", "--no-warnings", "--max-old-space-size=128", str(runner), "--no-config",
               "--no-package", "--reporter", "json", test_file]
    proc = subprocess.run(command, cwd=work, env=environment(), timeout=20, capture_output=True)
    data = json.loads(proc.stdout)
    failures = [test["fullTitle"] for test in data["failures"]]
    stats = data["stats"]
    require(stats["tests"] > 0 and not stats["pending"] and stats["passes"] + len(failures) == stats["tests"]
            and proc.returncode == len(failures), "incomplete_upstream_run")
    return {"file": test_file, "passed": stats["passes"], "total": stats["tests"], "failed": failures}


def verify_tools(tools):
    versions = {"mocha": "10.8.2", "internmap": "2.0.3"}
    for package, version in versions.items():
        info = tools / "node_modules" / package / "package.json"
        require(json.loads(info.read_bytes())["version"] == version, "wrong_tool_version")
    return versions


def observe(args, trial, expression):
    with tempfile.TemporaryDirectory(prefix="upstream-", dir=args.tools) as tmp:
        work = Path(tmp) / "workspace"
        checkout(args.projects / trial["project"], work, trial["revision"])
        before, _ = source_bytes(work, trial)
        if expression is None:
            result = mocha(args.tools, work, trial["id"])
            verify_checkout(work, trial["revision"])
            return result
        after, patch = apply_change(work, trial, before, expression)
        result = mocha(args.tools, work, trial["id"])
        check_change(work, trial, after)
        return dict(result, patchSha256=sha(patch))


def observe_answers(args, trials, rows):
    results = []
    for row in rows:
        record = {key: row[key] for key in ("task", "arm", "repeat", "execution")}
        if row["execution"] == "completed":
            try:
                parsed = parse_expression(row["task"], row.get("answer"))
                record["status"] = parsed["status"]
                if parsed["status"] == "proposed":
                    record["upstream"] = observe(args, trials[row["task"]], parsed["expression"])
            except (OSError, ValueError, RuntimeError, subprocess.SubprocessError, KeyError, TypeError) as error:
                record.update(status="upstream_error", error=type(error).__name__)
        results.append(record)
    return results


def inspect(args, projects, proposals):
    trials = {}
    controls = {}
    fresh = {}
    for p in projects:
        fresh.update(prepare_project(args.projects, p))
        for c in p["cases"]:
            trials[c["id"]] = dict(c, project=p["id"], revision=p["revision"])
    verify_inputs(proposals, fresh)
    for task, trial in trials.items():
        original = observe(args, trial, None)
        require(not original["failed"], "upstream_baseline_failed")
        reference = parse_expression(task, REFERENCES[task])
        controls[task] = {"original": original, "reference": observe(args, trial, reference["expression"])}
    return {"controls": controls, "rows": observe_answers(args, trials, proposals["rows"])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("tools", "projects", "proposals", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    args.tools = args.tools.resolve(strict=True)
    args.projects = args.projects.resolve(strict=True)
    versions = verify_tools(args.tools)
    raw = args.proposals.read_bytes()
    proposals = json.loads(raw, object_pairs_hook=unique_fields)
    projects = corpus(bool(cohort(proposals)))
    verify_plan(proposals, projects)
    args.output.mkdir(mode=0o700)
    report = inspect(args, projects, proposals)
    save(dict(report, versions=versions, proposalsSha256=sha(raw)), args.output / "upstream.json")
    return 2 if any(r.get("status") == "upstream_error" for r in report["rows"]) else 0


if __name__ == "__main__":
    raise SystemExit(main())
