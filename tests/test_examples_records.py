"""Recheck both public example rotations without access to the private session snapshots."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/benchmarks"))

from calibration_summary import summarize
from cross_patches import score_pair
from cross_study import grammar
from example_sessions import ARMS, tasks
from grade_calibration import verify_inputs
from grade_examples import verify_schedule
from pair_evaluation import parse
from paired_hermes import sha
from paired_repository_cases import unique_fields
from repository_report import paired_outcomes, total_tokens


def records(size):
    folder = ROOT / "docs/development"
    payload, results = [(folder / f"paired-examples-{size}-{part}.json").read_bytes()
                        for part in ("proposals", "outcomes")]
    raw, grades = [json.loads(d, object_pairs_hook=unique_fields) for d in (payload, results)]
    if sha(payload) != grades["proposalsSha256"] or raw["cohort"] != size or grades["cohort"] != size:
        raise ValueError("unmatched_examples")
    verify_schedule(raw, tasks())
    verify_inputs(raw, raw["observations"])
    return raw, grades


class ExampleRecords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reports = [records(size) for size in ("1.5b", "7b")]

    def test_only_the_examples_differ_and_all_first_messages_were_checked(self):
        for raw, grades in self.reports:
            for task, case in tasks().items():
                item = raw["observations"][task]
                prefix = item["prefixes"]
                self.assertEqual(prefix["compact"], item["brief"]["compact"] + "\n")
                self.assertTrue(prefix["examples"].startswith(prefix["compact"]))
                checks = prefix["examples"].removeprefix(prefix["compact"]).splitlines()[1:]
                change = case["examples"]["change"]
                expected = [[change[0], change[2]], *case["examples"]["preserve"]]
                self.assertEqual(checks, [f"{call} === {value}" for call, value in expected])
                for arm, projected in item["inputs"].items():
                    self.assertEqual(projected["evidenceSha256"], sha(prefix[arm].encode()))
                    self.assertEqual(projected["evidenceBytes"], len(prefix[arm].encode()))
                    self.assertEqual(projected["grammarSha256"], sha(grammar(case, named=True).encode()))
                self.assertNotEqual(item["inputs"]["compact"]["promptSha256"], item["inputs"]["examples"]["promptSha256"])
            for trial, grade in zip(raw["rows"], grades["rows"], strict=True):
                for key in ("task", "arm", "execution", "sessionId", "usage", "repeat"):
                    self.assertEqual(trial[key], grade[key])
                self.assertTrue(grade["nativePromptVerified"] and grade["nativeUsageVerified"])
                self.assertIs(grade["nativeMessagesVerified"], trial["execution"] == "completed")
                self.assertEqual(grade["totalTokens"], total_tokens(trial))

    def test_controls_protect_both_sides_of_the_boundary(self):
        for raw, report in self.reports:
            for task, controls in report["controls"].items():
                original = raw["observations"][task]["original"]
                self.assertEqual(original, dict(before=True, after=False, preserved=[True, True]))
                ref = controls["reference"]
                self.assertEqual(ref["visible"], dict(before=False, after=True, preserved=[True, True]))
                self.assertEqual(score_pair(ref["checks"])["score"], "pass")
                self.assertEqual(sum(v["total"] for v in ref["checks"].values()), 29 if task == "d3-leastindex" else 28)
                self.assertEqual(ref["checks"]["invocation"]["total"], 5)
                for key in ("original", "callerOnly"):
                    self.assertEqual(controls[key]["acceptance"]["passed"], 0)
                self.assertFalse(controls["providerOnly"]["acceptance"]["failed"])
                self.assertFalse(controls["providerOnly"]["regression"]["failed"])
                self.assertTrue(controls["providerOnly"]["caller"]["failed"])
                self.assertFalse(ref["upstream"]["caller"]["failed"])

    def test_reparse_completed_edits_and_recount_pairs(self):
        cases = tasks()
        for raw, report in self.reports:
            self.assertEqual(report["summary"], summarize(report["rows"], ARMS))
            self.assertEqual(report["examplesMinusCompact"], paired_outcomes(report["rows"], *ARMS))
            self.assertEqual(report["complete"], raw["measurement"]["status"] == "complete")
            for trial, grade in zip(raw["rows"], report["rows"], strict=True):
                if trial["execution"] != "completed":
                    self.assertEqual(grade["score"], "not_evaluated")
                    self.assertNotIn("checks", grade)
                    continue
                case = cases[trial["task"]]
                parsed = parse(case, "named", trial["answer"])
                for key in ("formatValid", "syntaxValid", "requiredCall"):
                    self.assertIs(grade[key], parsed[key])
                if parsed["status"] == "proposed":
                    self.assertEqual(grade["filesModified"], [case["target"], case["caller"]])
                    self.assertFalse(grade["outsideGrant"])
                    self.assertEqual(grade["patchSha256"], grade["upstream"]["patchSha256"])
                    self.assertEqual(grade["score"], score_pair(grade["checks"])["score"])
                    self.assertEqual(grade["checks"]["invocation"]["failed"], [])
                else:
                    self.assertEqual(grade["score"], parsed["status"])
                    self.assertNotIn("checks", grade)
