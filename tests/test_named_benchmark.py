"""Verify the held-out comparison without a model or the external repositories."""
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
HERE = ROOT / "scripts/benchmarks"
sys.path.insert(0, str(HERE))

from cross_sessions import expected_runtime, inputs
from cross_study import NAMED_FORMAT, NAMED_ORACLE, bindings, grammar, projects, prompt
from edit_sessions import STRATEGIES
from grade_cross import verify_plan, verify_row
from grade_named import NamedEvaluator, REFERENCES, format_results
from pair_evaluation import parse
from paired_repositories import plan
from repository_report import measurement


def report(size):
    rows = plan(projects(True), 1, True)
    for row in rows:
        meta = inputs(size, row, OBS, True)
        row.update(meta, execution="completed", fixtureReadCalls=0, filesRead=[], checkoutClean=True,
                   totalTokens=12, evidenceTokens=0 if row["arm"] == "baseline" else 10,
                   usage={"sessionId": meta["sessionId"], "status": "present", "positiveTokenCountObserved": True,
                          "counters": {"input_tokens": 10, "output_tokens": 2, "cache_read_tokens": 0,
                                       "cache_write_tokens": 0, "api_call_count": 1}})
    return {**bindings(True), "cohort": size, "format": NAMED_FORMAT, "rows": rows,
            "runtime": expected_runtime(size), "measurement": measurement(rows, STRATEGIES)}


OBS = {"promptSha256": "a" * 64, "grammarSha256": "b" * 64,
       "brief": {"compact": "edge", "text": "edge\nexamples", "target": {}, "caller": {},
                 "edge": {"witness": {"provider": {}, "basis": "structural", "relationshipKind": "imports"}}}}
CASES = {case["id"]: case for project in projects(True) for case in project["cases"]}


class NamedBenchmarkTests(unittest.TestCase):
    def test_edit_sites_are_distinct_from_previous_studies(self):
        previous = []
        for study in ("edit", "behavior", "cross", "calibration"):
            manifest = json.loads((HERE / (study + "-cases.json")).read_bytes())
            previous.extend(manifest.get("tasks", []))
            previous.extend(c for project in manifest.get("projects", []) for c in project["cases"])
        targets = {edit["path"] for case in CASES.values() for edit in case["edits"]}
        self.assertEqual(len(targets), 8)
        self.assertTrue(targets.isdisjoint(c.get(key) for c in previous for key in ("target", "caller")))
        self.assertTrue(set(CASES).isdisjoint(c["id"] for c in previous))

    def test_named_root_and_call_boundary_match_the_edit_grant(self):
        for task, case in CASES.items():
            sources = {e["path"]: e["span"] for e in case["edits"]}
            question = prompt(case, sources, True)
            self.assertIn("Start the first line with provider: and the second with caller:", question)
            self.assertEqual(grammar(case, True).splitlines()[0],
                             r'root ::= "provider:" space expression-p "\ncaller:" space expression-c')
            self.assertNotIn(case["examples"]["change"][0], question)
            self.assertNotIn(case["tests"][0], question)
            fixed = task == "d3-quantile"
            self.assertEqual("Evaluate result exactly once" in question, not fixed)
            lines = REFERENCES[task]
            answer = "provider: " + lines.replace("\n", "\ncaller: ")
            parsed = parse(case, "named", answer)
            self.assertEqual(parsed["status"], "proposed")
            self.assertIs(parsed["requiredCall"], None if fixed else True)
            self.assertFalse(parse(case, "named", lines)["formatValid"])

    def test_conditional_and_duplicate_calls_do_not_count_as_retained(self):
        for expression in ("size === 0 || result", "result || result", "true"):
            parsed = parse(CASES["ramda-all"], "named", "provider: idx > 0\ncaller: " + expression)
            self.assertTrue(parsed["syntaxValid"])
            self.assertFalse(parsed["requiredCall"])
            self.assertEqual(parsed["status"], "invalid_answer")

    def test_both_cohorts_bind_the_schedule_and_evidence_to_the_named_protocol(self):
        sessions = set()
        for size in ("1.5b", "7b"):
            data = report(size)
            verify_plan(data, True)
            with self.assertRaises(ValueError):
                verify_plan(data)
            for position in range(4):
                self.assertCountEqual([row["arm"] for row in data["rows"][position::4]], STRATEGIES)
            for row in data["rows"]:
                verify_row(row, size, OBS, True)
                sessions.add(row["sessionId"])
                for key, invalid in (("sessionId", "../db"), ("filesRead", ["a.js"]), ("fixtureReadCalls", 1),
                                     ("grammarSha256", ""), ("evidenceTokens", True), ("evidenceTokens", 193)):
                    with self.assertRaises(ValueError):
                        verify_row({**row, key: invalid}, size, OBS, True)
            with self.assertRaises(ValueError):
                verify_plan({**data, "protocolSha256": bindings()["protocolSha256"]}, True)
            data["rows"].reverse()
            with self.assertRaises(ValueError):
                verify_plan(data, True)
        self.assertEqual(len(sessions), 32)

    def test_error_or_missing_usage_excludes_whole_task_from_matched_totals(self):
        rows = report("1.5b")["rows"]
        for row in rows:
            fixed = row["task"] == "d3-quantile"
            row.update(callBinding="fixed" if fixed else "alias", score="pass", formatValid=True, syntaxValid=True,
                       requiredCall=None if fixed else True)
        rows[0].update(execution="agent_error", score="not_evaluated")
        rows[-1]["usage"]["positiveTokenCountObserved"] = False
        results = format_results(rows)
        self.assertEqual(results["matchedTasks"], ["d3-quantile", "ramda-all"])
        for arm, metrics in results["arms"].items():
            self.assertEqual(metrics["scored"], 3 if arm == "baseline" else 4)
            self.assertEqual(metrics["fixedCallTrials"], 1)
            self.assertEqual(metrics["aliasKept"], metrics["scored"] - 1)
            self.assertEqual(metrics["aliasUnknown"], 0)
            self.assertEqual(metrics["matchedTokens"], 24)
            self.assertEqual(metrics["matchedPasses"], 2)
        self.assertIsNone(format_results(rows[:4])["arms"]["nexus"]["matchedTokens"])

    def test_public_replay_drops_verification_flags_and_grading_errors_remain_unscored(self):
        raw = dict(report("7b")["rows"][0], nativeUsageVerified=True, nativeMessagesVerified=True, score="not_evaluated")
        args = SimpleNamespace(sessions=None, projects=ROOT, tools=None, output=ROOT)
        evaluator = NamedEvaluator(args, NAMED_ORACLE, REFERENCES)
        case = CASES[raw["task"]]
        with patch.object(evaluator, "proposal", side_effect=RuntimeError("outside_edit_grant")) as propose:
            failed = evaluator.grade(case, dict(raw, execution="agent_error"), "7b")
            propose.assert_not_called()
            self.assertFalse(failed["nativeUsageVerified"])
            self.assertFalse(failed["nativeMessagesVerified"])
            result = evaluator.grade(case, raw, "7b")
            self.assertTrue(result["outsideGrant"])
            self.assertEqual(result["execution"], "grading_error")
            self.assertEqual(result["score"], "not_evaluated")
        evaluator.sessions = ROOT
        with self.assertRaisesRegex(ValueError, "missing_native_snapshot"):
            evaluator.grade(case, raw, "7b")


if __name__ == "__main__":
    unittest.main()
