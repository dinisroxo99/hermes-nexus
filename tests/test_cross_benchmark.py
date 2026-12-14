"""Verify the frozen protocol, dispatch inputs and private/public replay boundary without model access."""
import copy
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/benchmarks"))

from cross_sessions import expected_runtime, inputs, preflight
from cross_study import BUDGET, FORMAT, bindings, evidence, grammar, projects, prompt, token_count
from edit_sessions import STRATEGIES
from grade_cross import contract_results, grade_row, verify_inputs, verify_plan
from paired_hermes import sha
from paired_repositories import plan
from repository_report import measurement


def sample(case):
    target = {"path": case["target"], "hash": "1" * 64}
    caller = {"path": case["caller"], "hash": "2" * 64}
    witness = {"id": "volatile", "relationshipKind": "imports", "source": caller,
               "provider": {"id": "native.typescript.static-imports", "version": "1"}, "basis": "structural"}
    brief = {"compact": "direct import", "text": "direct import\nChange\nPreserve", "examples": case["examples"],
             "snapshotToken": "volatile", "revision": {"worktreeId": "t", "repositoryId": "r", "commitSha": "a" * 40},
             "target": target, "caller": caller, "edge": {"witness": witness}}
    return {"id": case["id"], "generationMs": 1.0, "sourceSha256": {case["target"]: "1" * 64, case["caller"]: "2" * 64},
            "promptSha256": "c" * 64, "grammarSha256": sha(grammar(case).encode()), "brief": brief}


def report(size="7b"):
    rows = plan(projects(), 1, True)
    observations = {case["id"]: sample(case) for p in projects() for case in p["cases"]}
    for row in rows:
        meta = inputs(size, row, observations[row["task"]])
        row.update(meta, execution="completed", fixtureReadCalls=0, filesRead=[], checkoutClean=True,
                   totalTokens=12, evidenceTokens=0 if row["arm"] == "baseline" else 10,
                   usage={"sessionId": meta["sessionId"], "status": "present", "positiveTokenCountObserved": True,
                          "counters": {"input_tokens": 10, "output_tokens": 2, "cache_read_tokens": 0,
                                       "cache_write_tokens": 0, "api_call_count": 1}})
    return {**bindings(), "cohort": size, "format": FORMAT, "rows": rows, "runtime": expected_runtime(size),
            "observations": observations, "measurement": measurement(rows, STRATEGIES)}


class CrossBenchmarkTests(unittest.TestCase):
    def test_selects_one_projection_without_exposing_reference_or_grading(self):
        for project in projects():
            for case in project["cases"]:
                obs = sample(case)
                self.assertIsNone(evidence("baseline", obs))
                self.assertIn("structural", evidence("nexus", obs))
                self.assertNotIn("Change", evidence("nexus", obs))
                self.assertEqual(evidence("compact", obs), "direct import")
                self.assertEqual(evidence("adaptive", obs), "direct import\nChange\nPreserve")
                question = prompt(case, {edit["path"]: edit["span"] for edit in case["edits"]})
                for name in ("target", "caller"):
                    self.assertIn(case[name], question)
                for text in case["tests"] + [case["examples"]["change"][0]]:
                    self.assertNotIn(text, question)
                rules = grammar(case)
                self.assertIn(r'expression-p "\n" space expression-c', rules)
                self.assertNotIn("ALLOWED_NAMES", rules)
                self.assertEqual(rules.count("variable-p ::="), 1)
                self.assertEqual(rules.count("variable-c ::="), 1)
                self.assertEqual(rules.count("value ::="), 1)

    def test_cohorts_and_rotation_are_fixed(self):
        for size in ("7b", "1.5b"):
            r = report(size)
            verify_plan(r)
            verify_inputs(r, r["observations"])
            for index in range(4):
                self.assertCountEqual([row["arm"] for row in r["rows"][index::4]], STRATEGIES)
        for key, value in [("format", "other"), ("protocolSha256", "0"), ("cohort", "1.5b"),
                           ("runtime", {**expected_runtime("7b"), "tools": ["read"]}), ("measurement", {})]:
            with self.assertRaises(ValueError):
                verify_plan({**report(), key: value})
        for key, value in [("repeat", True), ("arm", "nexus"), ("score", "pass"), ("execution", "pending")]:
            r = report()
            r["rows"][0][key] = value
            with self.assertRaises(ValueError):
                verify_plan(r)
        with self.assertRaisesRegex(ValueError, "trial_count"):
            verify_plan({**report(), "rows": report()["rows"][:-1]})

    def test_reconstructs_both_sources_and_preservation_evidence(self):
        r = report()
        fresh = copy.deepcopy(r["observations"])
        item = fresh["d3-count"]
        item["brief"]["snapshotToken"] = "clone"
        item["brief"]["edge"]["witness"]["id"] = "another clone"
        item["generationMs"] = 0.3
        verify_inputs(r, fresh)
        for target, key in [(item["sourceSha256"], "src/count.js"), (item["brief"]["revision"], "commitSha"),
                            (item["brief"]["edge"]["witness"], "basis"), (item["brief"]["examples"], "preserve")]:
            with patch.dict(target, {key: "changed"}), self.assertRaisesRegex(ValueError, "changed_evidence"):
                verify_inputs(r, fresh)

    def test_rejects_mismatched_sessions_budget_and_tool_activity(self):
        r = report()
        for key, value in [("sessionId", "../db"), ("evidenceTokens", BUDGET + 1), ("evidenceTokens", True),
                           ("evidenceTokens", 0), ("grammarSha256", ""), ("evidenceSha256", ""), ("promptSha256", ""),
                           ("filesRead", ["a.js"]), ("fixtureReadCalls", False), ("checkoutClean", False),
                           ("totalTokens", 10), ("evidenceBytes", 5)]:
            with patch.dict(r["rows"][1], {key: value}), self.assertRaises(ValueError):
                verify_inputs(r, r["observations"])
        with patch.dict(r["rows"][0], {"evidenceTokens": 1}), self.assertRaises(ValueError):
            verify_inputs(r, r["observations"])
        r["rows"][0]["usage"]["sessionId"] = "other"
        with self.assertRaisesRegex(ValueError, "incorrect_usage_session"):
            verify_inputs(r, r["observations"])

    def test_private_grading_needs_a_snapshot_and_public_replay_cannot_claim_verification(self):
        row = dict(report()["rows"][0], nativeUsageVerified=True, nativeMessagesVerified=True, answer=None)
        args = SimpleNamespace(sessions=ROOT, output=ROOT, projects=ROOT)
        with self.assertRaisesRegex(ValueError, "missing_native_snapshot"):
            grade_row(args, {}, row, "7b")
        args.sessions = None
        result = grade_row(args, {}, row, "7b")
        self.assertFalse(result["nativeUsageVerified"])
        self.assertFalse(result["nativeMessagesVerified"])
        self.assertEqual(result["score"], "invalid_answer")
        failed = grade_row(args, {}, dict(row, execution="timeout"), "7b")
        self.assertEqual(failed["score"], "not_evaluated")
        self.assertNotIn("checks", failed)

    def test_count_contract_failures_only_on_executed_patches(self):
        passing = {"failed": [], "passed": 2, "total": 2}
        failing = {"failed": ["case"], "passed": 1, "total": 2}
        groups = contract_results([
            {"arm": "baseline", "checks": {"acceptance": passing, "regression": failing, "caller": failing}},
            {"arm": "baseline", "checks": {"acceptance": failing, "regression": passing, "caller": failing}},
            {"arm": "baseline", "score": "invalid_answer"}, {"arm": "adaptive", "execution": "timeout"}
        ])
        self.assertEqual(groups["baseline"]["tested"], 2)
        self.assertEqual(groups["baseline"]["caller"], {"patchesFailed": 2, "passed": 2, "total": 4})
        self.assertEqual(groups["baseline"]["regression"]["patchesFailed"], 1)
        self.assertEqual(groups["adaptive"]["tested"], 0)
        self.assertEqual(groups["adaptive"]["caller"]["total"], 0)

    def test_unavailable_runtime_stops_before_querying_projects(self):
        args = SimpleNamespace(model_size="1.5b", model="unused", threads=6, hermes=None)
        with self.assertRaisesRegex(RuntimeError, "hermes_missing"):
            preflight(args, {}, projects())

    def test_tokenizer_is_pinned_and_rejects_oversize_or_malformed_counts(self):
        with tempfile.TemporaryDirectory() as tmp:
            args = SimpleNamespace(llama_server=Path(tmp) / "llama-server", gguf=Path(tmp) / "model")
            (Path(tmp) / "llama-tokenize").write_bytes(b"fixture")
            self.assertEqual(token_count(args, None), 0)
            with self.assertRaisesRegex(RuntimeError, "unsupported_tokenizer"):
                token_count(args, "abc")
            with patch("cross_study.TOKENIZER_SHA", sha(b"fixture")), patch("cross_study.run_command") as run:
                for output in ("[true]", "[]", str([1] * (BUDGET + 1))):
                    run.return_value = output
                    with self.assertRaisesRegex(RuntimeError, "invalid_evidence_budget"):
                        token_count(args, "abc")
                run.return_value = str([1] * BUDGET)
                self.assertEqual(token_count(args, "abc"), BUDGET)


if __name__ == "__main__":
    unittest.main()
