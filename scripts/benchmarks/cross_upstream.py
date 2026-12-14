"""Replay both original upstream test files independently of the fork-specific acceptance score."""
from pathlib import Path
import tempfile

from check_edit_upstream import mocha_file, verify_tools
from cross_patches import REFERENCES, apply_edits, check_scope, parse_pair
from grade_edits import require
from paired_hermes import sha
from paired_repository_cases import checkout, verify_checkout


def observe(args, trial, answer=None, digest=None):
    with tempfile.TemporaryDirectory(prefix="cross-upstream-", dir=args.tools) as tmp:
        work = Path(tmp) / "workspace"
        checkout(args.projects / trial["project"], work, trial["revision"])
        data = {}
        if answer is not None:
            parsed = parse_pair(trial, answer)
            require(parsed["status"] == "proposed", "invalid_upstream_patch")
            expected, patch = apply_edits(work, trial, parsed["expressions"])
            require(sha(patch) == digest, "upstream_patch_mismatch")
            data["patchSha256"] = digest
        for role, name in zip(("provider", "caller"), trial["tests"], strict=True):
            data[role] = mocha_file(args.tools, work, name)
            if answer is None:
                verify_checkout(work, trial["revision"])
                require(not data[role]["failed"], "upstream_baseline_failed")
            else:
                check_scope(work, trial, expected)
        return data


def diagnose(args, trials, report):
    report["upstreamTools"] = verify_tools(args.tools)
    for task, trial in trials.items():
        control = report["controls"][task]
        digest = control["reference"]["patchSha256"]
        control["upstream"] = {"original": observe(args, trial),
                               "reference": observe(args, trial, REFERENCES[task], digest)}
    for row in report["rows"]:
        if row.get("checks"):
            row["upstream"] = observe(args, trials[row["task"]], row["answer"], row["patchSha256"])
