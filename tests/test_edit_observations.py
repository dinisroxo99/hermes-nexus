"""Cross-check published attempts, scores and secondary compatibility counts without a model."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs" / "development"
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))
from edit_patches import score_checks
from edit_report import edit_summary
from edit_sessions import STRATEGIES, corpus
from grade_edits import verify_inputs, verify_plan
from paired_hermes import sha
from paired_repository_cases import unique_fields
from repository_report import measurement, total_tokens


def read_pair(prefix):
    raw = (DOCS / (prefix + "proposals.json")).read_bytes()
    proposals = json.loads(raw, object_pairs_hook=unique_fields)
    result = json.loads((DOCS / (prefix + "outcomes.json")).read_bytes(), object_pairs_hook=unique_fields)
    return raw, proposals, result


class EditObservations(unittest.TestCase):
    def assert_scored(self, case, raw, result):
        for field in ("task", "arm", "repeat"):
            self.assertEqual(raw[field], result[field])
        if raw["execution"] != "completed":
            self.assertEqual(result["score"], "not_evaluated")
            self.assertFalse(result["nativeMessagesVerified"])
            return
        self.assertEqual(total_tokens(raw), raw["totalTokens"])
        self.assertTrue(result["nativeUsageVerified"])
        self.assertTrue(result["nativeMessagesVerified"])
        if "checks" not in result:
            self.assertIn(result["score"], ("invalid_answer", "unchanged"))
            self.assertEqual(result["filesModified"], [])
            self.assertIsNone(result["regressed"])
            self.assertNotIn("upstream", result)
            return
        expected = score_checks(case, result["checks"])
        self.assertEqual(result["score"], expected["score"])
        self.assertEqual(result["regressed"], expected["regressed"])
        self.assertEqual(result["filesModified"], [case["target"]])
        self.assertFalse(result["outsideGrant"])
        self.assertEqual(result["upstream"]["patchSha256"], result["patchSha256"])
        for group in [*result["checks"].values(), result["upstream"]]:
            self.assertEqual(group["passed"] + len(group["failed"]), group["total"])

    def test_published_cohorts_preserve_inputs_and_independent_scores(self):
        projects = corpus()
        tasks = {case["id"]: case for project in projects for case in project["cases"]}
        common = None
        for prefix in ("paired-edit-", "paired-edit-constrained-"):
            raw, report, results = read_pair(prefix)
            self.assertEqual(sha(raw), results["proposalsSha256"])
            verify_plan(report, projects)
            verify_inputs(report, report["observations"])
            self.assertEqual(len(report["rows"]), 16)
            rows = []
            for proposal, result in zip(report["rows"], results["rows"], strict=True):
                self.assert_scored(tasks[proposal["task"]], proposal, result)
                rows.append({**proposal, **result})
            self.assertEqual(measurement(rows, STRATEGIES), results["measurement"])
            self.assertEqual(edit_summary(rows), results["summary"])
            inputs = [(r["task"], r["arm"], r["revision"], r["promptSha256"], r["evidenceSha256"]) for r in rows]
            if common is not None:
                self.assertEqual(inputs, common)
            common = inputs
            for task, control in results["controls"].items():
                self.assertEqual(control["original"]["acceptance"]["passed"], 0)
                self.assertEqual(control["original"]["regression"]["failed"], [])
                self.assertEqual(control["reference"]["score"], "pass")
                upstream = results["upstreamControls"][task]
                self.assertEqual(upstream["original"]["failed"], [])
                self.assertEqual(upstream["reference"]["patchSha256"], control["reference"]["patchSha256"])
