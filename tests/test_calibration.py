"""Pin paired formatting, session provenance and the feasibility decision."""
import copy
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))

from calibration_sessions import ARMS, FORMAT, bindings, calibration_runtime, schedule, tasks
from calibration_summary import compare, summarize
from cross_study import grammar, prompt
from grade_calibration import verify_inputs, verify_schedule
from repository_report import measurement


def sample(size):
    rows = schedule(size)
    observations = {}
    for case in tasks():
        projections = {arm: {"promptSha256": arm, "grammarSha256": arm, "evidenceTokens": 0} for arm in ARMS}
        observations[case["id"]] = dict(sourceSha256={case["target"]: "a", case["caller"]: "b"}, inputs=projections)
    for row in rows:
        row.update(observations[row["task"]]["inputs"][row["arm"]], execution="completed", fixtureReadCalls=0,
                   checkoutClean=True, filesRead=[], totalTokens=7, usage={
                       "status": "present", "sessionId": row["sessionId"], "positiveTokenCountObserved": True,
                       "counters": dict(input_tokens=6, output_tokens=1, api_call_count=1,
                                        cache_read_tokens=0, cache_write_tokens=0)})
    return {**bindings(), "cohort": size, "format": FORMAT, "runtime": calibration_runtime(size),
            "measurement": measurement(rows, ARMS), "rows": rows, "observations": observations}


def outcomes(size):
    controls = {c["id"]: dict(reference={"score": "pass"}, original={}, providerOnly={}, callerOnly={}) for c in tasks()}
    rows = schedule(size)
    for r in rows:
        r.update(execution="completed", formatValid=True, syntaxValid=True, requiredCall=False,
                 totalTokens=100, score="invalid_answer")
    return dict(complete=True, cohort=size, rows=rows, controls=controls)


class CalibrationTests(unittest.TestCase):
    def test_only_format_instructions_and_root_change(self):
        for case in tasks():
            sources = {e["path"]: e["span"] for e in case["edits"]}
            original, named = [prompt(case, sources, mode) for mode in (False, True)]
            self.assertIn("Line 1: replace", original)
            self.assertIn("Line 2: replace", original)
            self.assertIn("provider: replace", named)
            self.assertIn("caller: replace", named)
            for request in [original, named]:
                self.assertIn(case["request"], request)
                self.assertIn("Evaluate result exactly once, unconditionally.", request)
                for path, snippet in sources.items():
                    self.assertIn(path + "\n" + snippet, request)
                for file in case["tests"]:
                    self.assertNotIn(file, request)
            plain_root, plain_rules = grammar(case).split("\n", 1)
            named_root, named_rules = grammar(case, True).split("\n", 1)
            self.assertEqual(plain_rules, named_rules)
            self.assertEqual(plain_root, r'root ::= space expression-p "\n" space expression-c')
            self.assertEqual(named_root, r'root ::= "provider:" space expression-p "\ncaller:" space expression-c')

    def test_verify_order_model_and_session_ids(self):
        raw = sample("7b")
        verify_schedule(raw)
        self.assertEqual([r["arm"] for r in raw["rows"]], ["lines", "named", "named", "lines"])
        for key, value in [("cohort", "1.5b"), ("format", "other"), ("acceptanceSha256", "0"),
                           ("rows", raw["rows"][:-1]), ("rows", raw["rows"][::-1])]:
            with patch.dict(raw, {key: value}), self.assertRaises(ValueError):
                verify_schedule(raw)
        for key, value in [("fixtureReadCalls", False), ("sessionId", "../db"), ("repeat", True),
                           ("score", "pass"), ("checkoutClean", False), ("totalTokens", 1)]:
            with patch.dict(raw["rows"][0], {key: value}), self.assertRaises(ValueError):
                verify_schedule(raw)

    def test_no_prompt_or_grammar_substitution(self):
        raw = sample("1.5b")
        fresh = copy.deepcopy(raw["observations"])
        verify_inputs(raw, fresh)
        for key, value in [("grammarSha256", "named"), ("promptSha256", "named"), ("evidenceTokens", 1)]:
            with patch.dict(raw["rows"][0], {key: value}), self.assertRaises(ValueError):
                verify_inputs(raw, fresh)
        fresh["d3-transpose"]["sourceSha256"]["src/zip.js"] = "stale"
        with self.assertRaisesRegex(ValueError, "changed_calibration_inputs"):
            verify_inputs(raw, fresh)

    def test_unscored_is_unknown_and_selection_needs_both_complete_cohorts(self):
        a, b = outcomes("1.5b"), outcomes("7b")
        self.assertEqual(compare([a, b])["selection"], "lines")
        self.assertEqual(compare([a])["selection"], "incomplete")
        self.assertEqual(compare([a, a])["selection"], "incomplete")
        b["rows"][0].update(execution="timeout", score="not_evaluated")
        summary = summarize(b["rows"])
        self.assertEqual(summary["lines"]["scored"], 1)
        self.assertEqual(summary["lines"]["totalTokens"], 100)
        self.assertEqual(compare([a, b])["selection"], "incomplete")

    def test_more_patches_do_not_outweigh_lost_acceptance(self):
        a, b = outcomes("1.5b"), outcomes("7b")
        tested = dict(requiredCall=True, checks={"caller": {"failed": []}}, score="acceptance_failed")
        b["rows"][1].update(tested)
        self.assertEqual(compare([a, b])["selection"], "named")
        self.assertTrue(compare([a, b])["feasibilityOnly"])
        a["rows"][2].update(tested)
        a["rows"][0].update(tested)
        a["rows"][0]["score"] = "pass"
        b["rows"][1]["score"] = "pass"
        decision = compare([a, b])
        self.assertEqual(decision["namedTestedDelta"], 1)
        self.assertEqual((decision["namedWins"], decision["namedLosses"]), (1, 1))
        self.assertEqual(decision["selection"], "lines")
        self.assertFalse(decision["feasibilityOnly"])


if __name__ == "__main__":
    unittest.main()
