"""Isolate the grammar treatment, invocation gate and calibration decision from model quality."""
import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
HERE = ROOT / "scripts/benchmarks"
sys.path.insert(0, str(HERE))

from calibration_sessions import ONCE_ARMS, ONCE_FORMAT, bindings, calibration_runtime, schedule, tasks
from calibration_summary import compare_once, once_pairs
from cross_patches import score_pair
from cross_study import grammar
from grade_calibration import ONCE_REFERENCES, verify_inputs, verify_schedule
from pair_evaluation import parse
from repository_report import measurement


def sample(size):
    rows = schedule(size, True)
    inputs = {arm: dict(grammarSha256=arm, promptSha256="common", evidenceTokens=0) for arm in ONCE_ARMS}
    for r in rows:
        r.update(inputs[r["arm"]], execution="completed", fixtureReadCalls=0, filesRead=[], checkoutClean=True,
                 totalTokens=None)
    return {**bindings(True), "format": ONCE_FORMAT, "cohort": size, "runtime": calibration_runtime(size),
            "rows": rows, "measurement": measurement(rows, ONCE_ARMS),
            "observations": {c["id"]: {"inputs": inputs} for c in tasks(True)}}


def outcomes(size):
    controls = {c["id"]: dict(reference={"score": "pass"}, original={}, providerOnly={}, callerOnly={})
                for c in tasks(True)}
    rows = schedule(size, True)
    for r in rows:
        r.update(execution="completed", formatValid=True, syntaxValid=True, requiredCall=r["arm"] == "once",
                 totalTokens=12 if r["arm"] == "once" else 10, score="unchanged" if r["arm"] == "once" else "invalid_answer")
    return dict(complete=True, cohort=size, rows=rows, controls=controls)


class OnceTests(unittest.TestCase):
    def test_only_the_caller_language_changes(self):
        for case in tasks(True):
            named = grammar(case, True).splitlines()
            strict = grammar(case, True, True).splitlines()
            self.assertEqual(named[0].removesuffix("expression-c") + "once", strict[0])
            self.assertEqual([x for x in named[1:] if not x.startswith(("variable-c", "atom-c"))],
                             [x for x in strict[1:] if not x.startswith(("variable-c", "atom-c", "once "))])
            self.assertEqual(sum(rule.count('"result"') for rule in strict), 1)
            self.assertIn('once ::= ("!" | "-" | "+")? "result" (space operator space term-c)* '
                          '(space "?" space expression-c space ":" space expression-c)?', strict)
            variables = [line for line in strict if line.startswith("variable-c ::=")]
            if case["id"] == "ramda-filter":
                self.assertEqual(variables, ['variable-c ::= "empty"'])
            else:
                self.assertNotIn("variable-c", "\n".join(strict))
            # The only non-root reference to Once would allow nested invocations.
            self.assertEqual(sum(line.count("once") for line in strict), 2)

    def test_argument_only_and_ambiguous_bindings_are_rejected(self):
        case = tasks(True)[0]
        with self.assertRaises(ValueError):
            grammar(case, False, True)
        for changes in ({"names": []}, {"names": ["result", "result"]}, {"aliases": {}},
                        {"aliases": {"result": "other()"}}, {"names": ["result", 'bad"name']}):
            with patch.dict(case["edits"][1], changes), self.assertRaises(ValueError):
                grammar(case, True, True)
        with patch.dict(case["edits"][0], names=["result"]), self.assertRaises(ValueError):
            grammar(case, True, True)

    def test_references_and_unchanged_calls_are_measured_separately(self):
        for case in tasks(True):
            provider, caller = ONCE_REFERENCES[case["id"]].splitlines()
            answer = f"provider: {provider}\ncaller: {caller}"
            named, strict = [parse(case, a, answer) for a in ONCE_ARMS]
            self.assertEqual(named, strict)
            self.assertEqual(strict["status"], "proposed")
            self.assertTrue(strict["requiredCall"])
            self.assertEqual(strict["expressions"][1].count(case["edits"][1]["anchor"]), 1)
            same = parse(case, "once", f"provider: {provider}\ncaller: result")
            self.assertTrue(same["requiredCall"])
            self.assertEqual(same["status"], "unchanged")

    def test_invocation_failure_alone_prevents_acceptance(self):
        checks = {k: {"failed": []} for k in ("acceptance", "regression", "caller")}
        self.assertEqual(score_pair(checks)["score"], "pass")
        checks["invocation"] = {"failed": ["twice"]}
        self.assertTrue(score_pair(checks)["regressed"])
        self.assertEqual(score_pair(checks)["score"], "regression")

    def test_freshness_and_schedule(self):
        old = []
        for study in ("edit", "behavior", "cross", "calibration", "named"):
            manifest = json.loads((HERE / (study + "-cases.json")).read_bytes())
            old.extend(manifest.get("tasks", []))
            old.extend(c for p in manifest.get("projects", []) for c in p["cases"])
        paths = {e["path"] for c in tasks(True) for e in c["edits"]}
        self.assertEqual(len(paths), 4)
        self.assertTrue(paths.isdisjoint(c.get(k) for c in old for k in ("target", "caller")))
        for size in ("1.5b", "7b"):
            r = sample(size)
            verify_schedule(r, True)
            self.assertEqual([x["arm"] for x in r["rows"]], ["named", "once", "once", "named"])
            with self.assertRaises(ValueError):
                verify_schedule(r)
            for key, wrong in (("sessionId", "other"), ("arm", "once"), ("fixtureReadCalls", 1), ("repeat", True)):
                with patch.dict(r["rows"][0], {key: wrong}), self.assertRaises(ValueError):
                    verify_schedule(r, True)
            fresh = copy.deepcopy(r["observations"])
            verify_inputs(r, fresh)
            for key, wrong in (("grammarSha256", "named"), ("promptSha256", "changed"), ("evidenceTokens", 1)):
                with patch.dict(r["rows"][1], {key: wrong}), self.assertRaises(ValueError):
                    verify_inputs(r, fresh)

    def test_selection_requires_complete_pairs_and_a_quality_win(self):
        a, b = outcomes("1.5b"), outcomes("7b")
        self.assertEqual(compare_once([a])["selection"], "incomplete")
        self.assertTrue(compare_once([a, b])["feasibilityGain"])
        self.assertEqual(compare_once([a, b])["selection"], "named")
        groups = {k: {"failed": [], "total": 2} for k in ("caller", "regression", "invocation")}
        b["rows"][1].update(score="pass", checks=groups)
        self.assertEqual(compare_once([a, b])["selection"], "once")
        with patch.dict(a["rows"][0], score="pass", requiredCall=True, checks=groups):
            self.assertEqual(compare_once([a, b])["selection"], "named")
        with patch.dict(groups["invocation"], failed=["skipped"]):
            self.assertEqual(compare_once([a, b])["selection"], "named")
        with patch.dict(a["rows"][2], execution="agent_error", totalTokens=None):
            self.assertEqual(compare_once([a, b])["selection"], "incomplete")
            pairs = once_pairs(a["rows"])
            self.assertEqual(pairs["pairs"], 1)
            self.assertEqual(pairs["totalTokenDelta"]["median"], 2)


if __name__ == "__main__":
    unittest.main()
