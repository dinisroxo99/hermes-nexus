"""Replay the published decisions and the source of each public correction without private databases."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/benchmarks"))

from calibration_summary import summarize
from cross_patches import score_pair
from cross_study import grammar
from example_sessions import select, tasks
from feedback_study import ARMS, DOCS, SOURCES, decision, original, prefixes
from grade_calibration import verify_inputs
from grade_examples import verify_schedule
from pair_evaluation import parse
from paired_hermes import sha
from paired_repository_cases import unique_fields
from repository_report import paired_outcomes, total_tokens


def records(size, phase="feedback"):
    payload, results = [(DOCS / f"paired-{phase}-{size}-{stage}.json").read_bytes()
                        for stage in ("proposals", "outcomes")]
    raw, grades = [json.loads(d, object_pairs_hook=unique_fields) for d in (payload, results)]
    if sha(payload) != grades["proposalsSha256"] or raw["cohort"] != size or grades["cohort"] != size:
        raise ValueError("unmatched_feedback")
    verify_schedule(raw, tasks(), select(phase.startswith("feedback"), phase == "feedback-startup"))
    verify_inputs(raw, raw["observations"])
    return raw, grades


class FeedbackRecords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.reports = [records(size) for size in ("1.5b", "7b")]
        cls.startup = records("7b", "feedback-startup")

    def test_both_models_start_from_the_same_executed_failure(self):
        observations = self.reports[0][0]["observations"]
        self.assertEqual(observations, self.reports[1][0]["observations"])
        for task, case in tasks().items():
            item = observations[task]
            raw, grades = records(SOURCES[task], "examples")
            initial = raw["observations"][task]
            first = original(task, initial)
            old = next(r for r in grades["rows"] if r["sessionId"] == first["sessionId"])
            self.assertEqual(old["score"], "regression")
            self.assertFalse(old["visible"]["after"])
            self.assertEqual(item["firstAttempt"], dict(first, patchSha256=old["patchSha256"]))
            self.assertEqual(item["sourceSha256"], initial["sourceSha256"])
            self.assertEqual(item["brief"], initial["brief"])
            failure = item["publicFailure"]
            call, _, expected = case["examples"]["change"]
            actual = {"d3-leastindex": "true", "ramda-mean": "2097152"}[task]
            self.assertEqual(failure, dict(call=call, expected=expected, actual=actual))
            expected = prefixes(initial["prefixes"]["examples"], first["answer"], failure)
            self.assertEqual(item["prefixes"], expected)
            for arm, text in expected.items():
                entry = item["inputs"][arm]
                self.assertEqual(entry["evidenceSha256"], sha(text.encode()))
                self.assertEqual(entry["evidenceBytes"], len(text.encode()))
                self.assertEqual(entry["grammarSha256"], sha(grammar(case, named=True).encode()))

    def test_corrections_are_scored_against_original_grants_and_hidden_contracts(self):
        cases = tasks()
        for raw, grades in [*self.reports, self.startup]:
            for trial, row in zip(raw["rows"], grades["rows"], strict=True):
                task = trial["task"]
                for key in ("task", "arm", "execution", "sessionId", "repeat"):
                    self.assertEqual(trial[key], row[key])
                self.assertEqual(trial.get("usage"), row["usage"])
                if trial["execution"] == "trial_error":
                    self.assertEqual(trial["error"], "local_model_startup_timeout")
                    self.assertNotIn("usage", trial)
                    self.assertFalse(row["nativeUsageVerified"] or row["nativePromptVerified"])
                    self.assertIsNone(row["totalTokens"])
                    self.assertNotIn("nativeSnapshot", trial)
                else:
                    self.assertTrue(row["nativePromptVerified"] and row["nativeUsageVerified"])
                self.assertIs(row["nativeMessagesVerified"], trial["execution"] == "completed")
                first = raw["observations"][task]["firstAttempt"]
                source = "sameModel" if raw["cohort"] == SOURCES[task] else "otherModel"
                self.assertEqual(row["source"], source)
                self.assertEqual(row["totalTokens"], total_tokens(trial))
                total = total_tokens(trial)
                self.assertEqual(row["combinedTokens"], total + first["totalTokens"] if total is not None else None)
                if trial["execution"] != "completed":
                    self.assertIsNone(row["recovered"])
                    self.assertEqual(row["score"], "not_evaluated")
                    self.assertNotIn("checks", row)
                    continue
                parsed = parse(cases[task], "named", trial["answer"])
                self.assertEqual(row["recovered"], row["score"] == "pass")
                self.assertIs(row["requiredCall"], parsed["requiredCall"])
                if parsed["status"] != "proposed":
                    self.assertNotIn("checks", row)
                    self.assertEqual(row["score"], parsed["status"])
                    self.assertIsNone(row["publicCheckFixed"])
                    self.assertIsNone(row["repeatedPatch"])
                    continue
                self.assertFalse(row["outsideGrant"])
                self.assertEqual(row["filesModified"], [cases[task]["target"], cases[task]["caller"]])
                self.assertEqual(row["patchSha256"], row["upstream"]["patchSha256"])
                self.assertEqual(row["repeatedPatch"], row["patchSha256"] == first["patchSha256"])
                self.assertEqual(row["publicCheckFixed"], row["visible"]["after"])
                self.assertEqual(score_pair(row["checks"])["score"], row["score"])
                self.assertEqual(row["checks"]["invocation"]["failed"], [])

    def test_reconstruct_primary_and_transfer_pairs_separately(self):
        for raw, report in self.reports:
            self.assertEqual(set(report["corrections"]), {"sameModel", "otherModel"})
            _, baseline = records(raw["cohort"], "examples")
            self.assertEqual(report["controls"], baseline["controls"])
            for source, group in report["corrections"].items():
                rows = [r for r in report["rows"] if r["source"] == source]
                self.assertEqual(len(rows), 2)
                self.assertEqual({r["task"] for r in rows}, {group["task"]})
                self.assertEqual(group["firstScore"], "regression")
                self.assertEqual(group["firstAttempt"], raw["observations"][group["task"]]["firstAttempt"])
                self.assertEqual(group["feedbackMinusReview"], paired_outcomes(rows, *ARMS))
                self.assertEqual(report["summary"][source], summarize(rows, ARMS))
        self.assertEqual(decision([r for _, r in self.reports]), "incomplete")

    def test_longer_startup_preserves_inputs_and_cannot_complete_the_original_pairs(self):
        initial, grades = self.reports[1]
        raw, report = self.startup
        self.assertEqual(raw["observations"], initial["observations"])
        self.assertEqual(raw["runtime"], initial["runtime"])
        self.assertEqual(report["controls"], grades["controls"])
        pending = [r for r in initial["rows"] if r.get("error") == "local_model_startup_timeout"]
        self.assertEqual(len(pending), 3)
        self.assertEqual([r["score"] for r in report["rows"]], ["regression", "regression", "unchanged"])
        for old, new, result in zip(pending, raw["rows"], report["rows"], strict=True):
            self.assertEqual(new["execution"], "completed")
            self.assertGreater(new["startupSeconds"], 0)
            self.assertEqual(old["sessionId"], new["initialSessionId"])
            self.assertEqual(old["sessionId"], result["initialSessionId"])
            self.assertNotEqual(old["sessionId"], new["sessionId"])
            for key in ("task", "arm", "promptSha256", "grammarSha256", "evidenceTokens"):
                self.assertEqual(old[key], new[key])
            self.assertEqual(result["startupSeconds"], new["startupSeconds"])
        for source, group in report["corrections"].items():
            rows = [r for r in report["rows"] if r["source"] == source]
            self.assertEqual(group["feedbackMinusReview"], paired_outcomes(rows, *ARMS))
            self.assertEqual(report["summary"][source], summarize(rows, ARMS))
        self.assertFalse(report["complete"])
        self.assertEqual(report["corrections"]["sameModel"]["feedbackMinusReview"]["scoredPairs"], 0)
        self.assertEqual(decision([self.reports[0][1], report]), "incomplete")
