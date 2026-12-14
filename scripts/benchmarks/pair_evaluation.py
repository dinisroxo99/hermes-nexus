"""Grade sealed provider and caller expressions with the local study's trusted checks."""
import json
from pathlib import Path
import subprocess
import tempfile

from cross_patches import apply_edits, check_scope, measure_pair, partial_control, record_patch, score_pair
from cross_upstream import observe
from edit_patches import environment
from grade_edits import require
from paired_hermes import HERE, sha
from paired_repository_cases import checkout


def parse(case, arm, answer):
    payload = {"edits": case["edits"], "format": arm, "answer": answer}
    result = subprocess.run(["node", str(HERE / "calibration-parse.mjs")], cwd=HERE, env=environment(),
                            input=json.dumps(payload), text=True, timeout=12, capture_output=True, check=True)
    return json.loads(result.stdout)


class PairEvaluator:
    def __init__(self, args, oracle, references):
        self.projects = args.projects
        self.output = args.output
        self.tools = args.tools
        self.sessions = args.sessions
        self.oracle = oracle
        self.references = references

    def proposal(self, case, arm, answer):
        return self.evaluate(case, parse(case, arm, answer), self.output / "patches")

    def diagnostics(self, work, case):
        return {}

    def evaluate(self, case, parsed, directory):
        result = {k: parsed[k] for k in ("formatValid", "syntaxValid", "requiredCall")}
        if parsed["status"] != "proposed":
            return dict(result, score=parsed["status"], filesModified=[], regressed=None)
        with tempfile.TemporaryDirectory(prefix="pair-grade-") as tmp:
            work = Path(tmp) / "workspace"
            checkout(self.projects / case["project"], work, case["revision"])
            expected, patch = apply_edits(work, case, parsed["expressions"])
            checks = measure_pair(work, case["id"], self.oracle)
            check_scope(work, case, expected)
            result.update(self.diagnostics(work, case))
            check_scope(work, case, expected)
        result.update(score_pair(checks), filesModified=list(expected), patchSha256=record_patch(directory, patch),
                      editedSha256={p: sha(s.encode()) for p, s in expected.items()}, outsideGrant=False)
        if self.tools:
            result["upstream"] = observe(self, case, parsed["pair"], result["patchSha256"])
        return result

    def controls(self, case):
        parsed = parse(case, "lines", self.references[case["id"]])
        provider, caller = parsed["expressions"]
        result = {}
        for key, changes in (("original", [None, None]), ("providerOnly", [provider, None]), ("callerOnly", [None, caller])):
            result[key] = partial_control(self.projects, case, changes, self.oracle)
        require(result["original"]["acceptance"]["passed"] == 0
                and score_pair(result["original"])["score"] == "acceptance_failed", "bad_original")
        first = result["providerOnly"]
        require(not first["acceptance"]["failed"] and not first["regression"]["failed"]
                and first["caller"]["failed"], "bad_provider_control")
        require(result["callerOnly"]["acceptance"]["passed"] == 0, "bad_caller_control")
        result["reference"] = self.evaluate(case, parsed, self.output / "references")
        require(result["reference"]["score"] == "pass", "bad_reference")
        if self.tools:
            result["originalUpstream"] = observe(self, case)
        return result
