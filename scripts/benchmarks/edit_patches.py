"""Apply a single checked expression in a disposable clone and execute the frozen behavioral checks."""
from difflib import unified_diff
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

from edit_sessions import ORACLE, source_bytes
from edit_study import BEHAVIOR_IDS, BEHAVIOR_ORACLE, replacement_span
from paired_hermes import HERE, git, sha
from paired_repository_cases import checkout, verify_checkout

# Independent positive controls, never included in the projection, prompts or tool inventory.
REFERENCES = {
    "d3-variance": "sum / count",
    "d3-maxindex": "maxIndex === -1 ? null : maxIndex",
    "ramda-divide": "b === 0 ? null : a / b",
    "ramda-or": "a ?? b",
    "d3-range": "n < 3 ? (start > stop ? -1 : 1) : +step",
    "d3-ascending": "a == null ? (b == null ? 0 : 1) : b == null ? -1 : a < b ? -1 : a > b ? 1 : a >= b ? 0 : NaN",
    "ramda-mathmod": "m % p < 0 ? m % p + p : m % p + 0",
    "ramda-default": "v == null || v !== v || v === '' ? d : v",
}


def environment():
    env = {"PATH": os.environ["PATH"], "LC_ALL": "C.UTF-8", "GIT_CONFIG_NOSYSTEM": "1",
           "GIT_CONFIG_GLOBAL": os.devnull, "GIT_TERMINAL_PROMPT": "0"}
    if os.name == "nt":
        env["SystemRoot"] = os.environ["SystemRoot"]
    return env


def parse_expression(task, answer):
    result = subprocess.run(["node", str(HERE / "edit-expression.mjs")], cwd=HERE, env=environment(),
                            input=json.dumps({"task": task, "answer": answer}), text=True,
                            timeout=12, capture_output=True, check=True)
    return json.loads(result.stdout)


def measure(work, task):
    oracle = BEHAVIOR_ORACLE if task in BEHAVIOR_IDS else ORACLE
    args = ["node", "--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96", str(oracle), task, work]
    result = subprocess.run(args, cwd=work, env=environment(), capture_output=True, timeout=12, check=True)
    return json.loads(result.stdout)


def build_patch(case, before, expression):
    start, end = replacement_span(case, before)
    after = before[:start] + "(" + expression + ")" + before[end:]
    path = case["target"]
    patch = "".join(unified_diff(before.splitlines(True), after.splitlines(True),
                                 fromfile="a/" + path, tofile="b/" + path))
    return after, patch.encode()


def check_change(work, trial, expected):
    target = trial["target"]
    changed = git(["status", "--porcelain", "--ignored", "--untracked-files=all"], work).splitlines()
    if any(line.split(maxsplit=1)[-1] != target for line in changed):
        raise RuntimeError("outside_edit_grant")
    if (git(["rev-parse", "HEAD"], work) != trial["revision"]
            or changed != ["M " + target]
            or git(["diff", "--name-only"], work) != target
            or git(["diff", "--cached", "--name-only"], work)):
        raise RuntimeError("unexpected_checkout_change")
    file = work / target
    if file.resolve(strict=True) != file or file.read_bytes() != expected.encode():
        raise RuntimeError("unexpected_patch_bytes")


def apply_change(work, trial, before, expression):
    after, patch = build_patch(trial, before, expression)
    for flags in (["--check"], []):
        subprocess.run(["git", "apply", *flags, "--whitespace=nowarn", "-"], cwd=work, env=environment(),
                       input=patch, capture_output=True, timeout=10, check=True)
    check_change(work, trial, after)
    return after, patch


def score_checks(trial, checks):
    failures = list(checks["regression"]["failed"])
    if trial["change"] == "bugfix":
        failures.extend(checks["upstream"]["failed"])
    return {"score": "regression" if failures else "acceptance_failed" if checks["acceptance"]["failed"] else "pass",
            "regressed": bool(failures), "checks": checks}


def evaluate_patch(projects, trial, proposal, patches):
    start = time.monotonic()
    parsed = parse_expression(trial["id"], proposal)
    if parsed["status"] != "proposed":
        return {"score": parsed["status"], "filesModified": [], "regressed": None}
    with tempfile.TemporaryDirectory(prefix="edit-grade-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(projects / trial["project"], work, trial["revision"])
        before, _ = source_bytes(work, trial)
        if sha(before.encode()) != trial["sourceSha256"]:
            raise RuntimeError("stale_target")
        after, patch = apply_change(work, trial, before, parsed["expression"])
        checks = measure(work, trial["id"])
        check_change(work, trial, after)
    fingerprint = sha(patch)
    output = patches / (fingerprint + ".patch")
    if not output.exists():
        with output.open("xb") as file:
            file.write(patch)
    if output.read_bytes() != patch:
        raise RuntimeError("patch_output_mismatch")
    return {**score_checks(trial, checks), "filesModified": [trial["target"]], "outsideGrant": False,
            "sourceSha256": trial["sourceSha256"], "editedSha256": sha(after.encode()), "patchSha256": fingerprint,
            "validationSeconds": round(time.monotonic() - start, 3)}


def verify_controls(projects, trial, patches):
    with tempfile.TemporaryDirectory(prefix="edit-control-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(projects / trial["project"], work, trial["revision"])
        before, _ = source_bytes(work, trial)
        original = measure(work, trial["id"])
        verify_checkout(work, trial["revision"])
    if original["acceptance"]["passed"] or original["regression"]["failed"] or original["upstream"]["failed"]:
        raise RuntimeError("invalid_pre_change_control")
    target = {**trial, "sourceSha256": sha(before.encode())}
    reference = evaluate_patch(projects, target, REFERENCES[trial["id"]], patches)
    if reference["score"] != "pass":
        raise RuntimeError("invalid_reference_control")
    return {"original": original, "reference": reference}
