"""Verify published responses, including the calibration decision, without Hermes or a model."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))

from calibration_sessions import ARMS, tasks
from calibration_summary import compare, summarize
from cross_patches import score_pair
from cross_study import grammar
from grade_calibration import parse, verify_inputs, verify_schedule
from paired_hermes import sha
from paired_repository_cases import unique_fields


def records(size):
    prefix = "paired-format-" + size + "-"
    base = ROOT / "docs" / "development"
    data = (base / (prefix + "proposals.json")).read_bytes()
    proposals = json.loads(data, object_pairs_hook=unique_fields)
    result = json.loads((base / (prefix + "outcomes.json")).read_bytes(), object_pairs_hook=unique_fields)
    if result["proposalsSha256"] != sha(data) or proposals["cohort"] != size or result["cohort"] != size:
        raise ValueError("unmatched_calibration")
    verify_schedule(proposals)
    verify_inputs(proposals, proposals["observations"])
    return proposals, result


class CalibrationRecords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pairs = [records(size) for size in ("1.5b", "7b")]
        cls.cases = {case["id"]: case for case in tasks()}

    def test_matched_inputs_and_independent_native_sessions(self):
        (first, _), (second, _) = self.pairs
        for key in ("observations", "implementationSha256", "nexusBaseRevision"):
            self.assertEqual(first[key], second[key])
        self.assertNotEqual(first["runtime"]["modelSha256"], second["runtime"]["modelSha256"])
        for task, case in self.cases.items():
            observation = first["observations"][task]
            self.assertEqual(set(observation["sourceSha256"]), {case["target"], case["caller"]})
            for arm in ARMS:
                meta = observation["inputs"][arm]
                self.assertEqual(meta["grammarSha256"], sha(grammar(case, arm == "named").encode()))
                self.assertEqual(meta["evidenceSha256"], sha(b""))
                self.assertEqual((meta["evidenceTokens"], meta["evidenceBytes"]), (0, 0))
        self.assertEqual(len({row["sessionId"] for raw, _ in self.pairs for row in raw["rows"]}), 8)
        for raw, results in self.pairs:
            self.assertTrue(results["complete"])
            self.assertEqual(raw["measurement"]["status"], "complete")
            for row, outcome in zip(raw["rows"], results["rows"], strict=True):
                for key in ("task", "arm", "sessionId", "execution", "totalTokens"):
                    self.assertEqual(row[key], outcome[key])
                self.assertEqual(row["nativeSnapshot"]["file"], row["sessionId"] + ".sqlite")
                self.assertTrue(outcome["nativeUsageVerified"] and outcome["nativeMessagesVerified"])
                self.assertEqual(row["turnApiCalls"], 1)
                self.assertEqual(row["usage"]["counters"]["api_call_count"], 1)

    def test_all_answers_reparse_without_reference_dependencies(self):
        for raw, results in self.pairs:
            self.assertEqual(results["summary"], summarize(results["rows"]))
            for row, grade in zip(raw["rows"], results["rows"], strict=True):
                case = self.cases[row["task"]]
                parsed = parse(case, row["arm"], row["answer"])
                for key in ("formatValid", "syntaxValid", "requiredCall"):
                    self.assertEqual(parsed[key], grade[key])
                if parsed["status"] != "proposed":
                    self.assertEqual(grade["score"], parsed["status"])
                    self.assertEqual(grade["filesModified"], [])
                    self.assertIsNone(grade["regressed"])
                    self.assertNotIn("checks", grade)
                    continue
                self.assertEqual(grade["filesModified"], [case["target"], case["caller"]])
                self.assertFalse(grade["outsideGrant"])
                for key, value in score_pair(grade["checks"]).items():
                    self.assertEqual(grade[key], value)
                self.assertEqual(grade["patchSha256"], grade["upstream"]["patchSha256"])

    def test_original_and_partial_edits_are_negative_controls(self):
        for _, result in self.pairs:
            self.assertEqual(set(result["controls"]), set(self.cases))
            for controls in result["controls"].values():
                self.assertEqual(score_pair(controls["original"])["score"], "acceptance_failed")
                self.assertEqual(controls["original"]["acceptance"]["passed"], 0)
                self.assertEqual(controls["callerOnly"]["acceptance"]["passed"], 0)
                self.assertEqual(controls["providerOnly"]["acceptance"]["failed"], [])
                self.assertEqual(controls["providerOnly"]["regression"]["failed"], [])
                self.assertEqual(len(controls["providerOnly"]["caller"]["failed"]), 2)
                reference = controls["reference"]
                self.assertEqual(score_pair(reference["checks"])["score"], "pass")
                self.assertEqual(sum(v["passed"] for v in reference["checks"].values()), 19)
                self.assertEqual(reference["upstream"]["caller"]["failed"], [])
                for role in ("provider", "caller"):
                    self.assertEqual(controls["originalUpstream"][role]["failed"], [])

    def test_decision_is_one_paired_win(self):
        actual = compare([out for _, out in self.pairs])
        self.assertEqual(actual, {"selection": "named", "pairs": 4, "namedTestedDelta": 1,
                                  "namedWins": 1, "namedLosses": 0, "feasibilityOnly": False})


if __name__ == "__main__":
    unittest.main()
