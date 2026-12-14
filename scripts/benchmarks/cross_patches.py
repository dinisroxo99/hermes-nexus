"""Grade paired expression edits against a pinned provider and its real caller."""
from difflib import unified_diff
import json
from pathlib import Path
import subprocess
import tempfile
import time

from cross_study import ORACLE, read_pair
from edit_patches import environment
from paired_hermes import HERE, git, sha
from paired_repository_cases import checkout, verify_checkout

# Oracle controls stay outside the context and tool inventory presented to the model.
REFERENCES = {
    "d3-count": "count || undefined\nresult || 1",
    "d3-superset": "null\nresult === true",
    "ramda-adjust": "null\nresult ?? list",
    "ramda-drop": "n\nn >= 0 && n < size ? size - n : 0",
}


def parse_pair(trial, answer):
    if not isinstance(answer, str) or len(answer) > 1028:
        return {"status": "invalid_answer"}
    payload = json.dumps({"edits": trial["edits"], "answer": answer})
    result = subprocess.run(["node", str(HERE / "cross-expression.mjs")], cwd=HERE, env=environment(),
                            input=payload, text=True, timeout=12, capture_output=True, check=True)
    return json.loads(result.stdout)


def measure_pair(work, task, oracle=ORACLE):
    args = ["node", "--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96", str(oracle), task, work]
    result = subprocess.run(args, cwd=work, env=environment(), capture_output=True, timeout=12, check=True)
    checks = json.loads(result.stdout)
    groups = ["acceptance", "regression", "caller"]
    if oracle.name in {"once-acceptance.mjs", "once-check.mjs", "example-acceptance.mjs"}:
        groups.append("invocation")
    for name in groups:
        group = checks[name]
        if (group["total"] <= 0 or group["passed"] < 0 or not isinstance(group["failed"], list)
                or group["passed"] + len(group["failed"]) != group["total"]):
            raise RuntimeError("invalid_cross_checks")
    return checks


def score_pair(checks):
    regression = bool(checks["regression"]["failed"] or checks["caller"]["failed"]
                      or checks.get("invocation", {}).get("failed"))
    score = "regression" if regression else "acceptance_failed" if checks["acceptance"]["failed"] else "pass"
    return {"score": score, "regressed": regression, "checks": checks}


def sensitivity(work, task):
    """Run the later boundary sweep separately. It cannot change a frozen acceptance score."""
    sweep = HERE / "cross-sweep.mjs"
    args = ["node", "--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96", str(sweep), task, work]
    try:
        result = subprocess.run(args, cwd=work, env=environment(), capture_output=True, timeout=12, check=True)
        data = json.loads(result.stdout)
        failed = data["failed"]
        if not isinstance(failed, list) or data["passed"] + len(failed) != data["total"] or data["total"] <= 0:
            raise ValueError("invalid_sweep")
        return {"status": "complete", "scriptSha256": sha(sweep.read_bytes()), "passed": data["passed"],
                "total": data["total"], "firstFailures": failed[:8], "failuresSha256": sha(json.dumps(failed).encode())}
    except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
        return {"status": "unavailable"}


def source_pair(work, trial):
    verify_checkout(work, trial["revision"])
    paths = [trial["target"], trial["caller"]]
    if paths[0] == paths[1] or paths != [edit["path"] for edit in trial["edits"]]:
        raise ValueError("invalid_edit_grant")
    sources = read_pair(work, trial)
    if trial["sourceSha256"] != {path: sha(text.encode()) for path, text in sources.items()}:
        raise RuntimeError("stale_target")
    return sources


def build_edit(edit, before, expression):
    path, span, anchor = edit["path"], edit["span"], edit["anchor"]
    start = before.index(span) + span.index(anchor)
    after = before[:start] + "(" + expression + ")" + before[start + len(anchor):]
    patch = "".join(unified_diff(before.splitlines(True), after.splitlines(True),
                                 fromfile="a/" + path, tofile="b/" + path))
    return after, patch.encode()


def check_scope(work, trial, expected):
    changed = git(["status", "--porcelain", "--ignored", "--untracked-files=all"], work).splitlines()
    if (set(expected) - {trial["target"], trial["caller"]}
            or any(line.split(maxsplit=1)[-1] not in expected for line in changed)):
        raise RuntimeError("outside_edit_grant")
    if (git(["rev-parse", "HEAD"], work) != trial["revision"]
            or sorted(line.lstrip() for line in changed) != sorted("M " + path for path in expected)
            or sorted(git(["diff", "--name-only"], work).splitlines()) != sorted(expected)
            or git(["diff", "--cached", "--name-only"], work) or git(["diff", "--summary"], work)):
        raise RuntimeError("unexpected_checkout_change")
    for path, text in expected.items():
        file = work / path
        if file.resolve(strict=True) != file or file.read_bytes() != text.encode():
            raise RuntimeError("unexpected_patch_bytes")


def _apply_subset(work, trial, expressions):
    sources = source_pair(work, trial)
    expected, hunks = {}, []
    for edit, expression in zip(trial["edits"], expressions, strict=True):
        if expression is not None:
            path = edit["path"]
            expected[path], hunk = build_edit(edit, sources[path], expression)
            hunks.append(hunk)
    patch = b"".join(hunks)
    if patch:
        for flags in (["--check"], []):
            subprocess.run(["git", "apply", *flags, "--whitespace=nowarn", "-"], cwd=work, env=environment(),
                           input=patch, capture_output=True, timeout=10, check=True)
    check_scope(work, trial, expected)
    return expected, patch


def apply_edits(work, trial, expressions):
    """Apply both expanded expressions returned by parse_pair in one Git operation."""
    if (not isinstance(expressions, (list, tuple)) or len(expressions) != 2
            or not all(isinstance(item, str) and item.strip() for item in expressions)):
        raise ValueError("incomplete_pair")
    return _apply_subset(work, trial, expressions)


def record_patch(directory, patch):
    fingerprint = sha(patch)
    output = directory / (fingerprint + ".patch")
    if not output.exists():
        with output.open("xb") as file:
            file.write(patch)
    if output.is_symlink() or output.read_bytes() != patch:
        raise RuntimeError("patch_output_mismatch")
    return fingerprint


def evaluate_pair(projects, trial, answer, directory):
    start = time.monotonic()
    parsed = parse_pair(trial, answer)
    if parsed["status"] != "proposed":
        return {"score": parsed["status"], "filesModified": [], "regressed": None}
    with tempfile.TemporaryDirectory(prefix="cross-grade-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(projects / trial["project"], work, trial["revision"])
        expected, patch = apply_edits(work, trial, parsed["expressions"])
        checks = measure_pair(work, trial["id"])
        check_scope(work, trial, expected)
        sweep = sensitivity(work, trial["id"])
        check_scope(work, trial, expected)
    return {**score_pair(checks), "sensitivity": sweep, "filesModified": list(expected), "outsideGrant": False,
            "sourceSha256": trial["sourceSha256"], "editedSha256": {p: sha(s.encode()) for p, s in expected.items()},
            "patchSha256": record_patch(directory, patch), "validationSeconds": round(time.monotonic() - start, 3)}


def partial_control(projects, trial, expressions, oracle=ORACLE):
    with tempfile.TemporaryDirectory(prefix="cross-control-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(projects / trial["project"], work, trial["revision"])
        expected, _ = _apply_subset(work, trial, expressions)
        checks = measure_pair(work, trial["id"], oracle)
        check_scope(work, trial, expected)
    return checks


def verify_pair_controls(projects, trial, directory):
    answer = REFERENCES[trial["id"]]
    provider, caller = parse_pair(trial, answer)["expressions"]
    original = partial_control(projects, trial, [None, None])
    if original["acceptance"]["passed"] or original["regression"]["failed"] or original["caller"]["failed"]:
        raise RuntimeError("invalid_pre_change_control")
    provider_only = partial_control(projects, trial, [provider, None])
    if (provider_only["acceptance"]["failed"] or provider_only["regression"]["failed"]
            or not provider_only["caller"]["failed"]):
        raise RuntimeError("invalid_provider_control")
    caller_only = partial_control(projects, trial, [None, caller])
    if caller_only["acceptance"]["passed"]:
        raise RuntimeError("invalid_caller_control")
    reference = evaluate_pair(projects, trial, answer, directory)
    if reference["score"] != "pass":
        raise RuntimeError("invalid_reference_control")
    return {"original": original, "providerOnly": provider_only, "callerOnly": caller_only, "reference": reference}
