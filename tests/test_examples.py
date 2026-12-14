"""Verify the frozen example treatment, interruption accounting and diagnostic boundaries."""
import copy
from pathlib import Path
import sqlite3
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/benchmarks"))

from cross_sessions import expected_runtime
from cross_study import prompt
from example_sessions import ARMS, FORMAT, PREFIX_TOKENS, ExampleEvaluator, bindings, pair, schedule, tasks
from grade_calibration import verify_inputs
from grade_edits import verify_messages
from grade_examples import verify_schedule
from paired_hermes import sha
from repository_report import measurement, paired_outcomes


def sample():
    cases = tasks()
    rows = schedule("7b", cases)
    inputs = {arm: {"promptSha256": arm, "grammarSha256": "shared"} for arm in ARMS}
    for r in rows:
        r.update(inputs[r["arm"]], execution="completed", checkoutClean=True, fixtureReadCalls=0, filesRead=[],
                 totalTokens=None, evidenceTokens=PREFIX_TOKENS[r["task"]][r["arm"]])
    return dict(format=FORMAT, cohort="7b", rows=rows, measurement=measurement(rows, ARMS), **bindings(),
                runtime=expected_runtime("7b"), observations={task: {"inputs": inputs} for task in cases})


class Examples(unittest.TestCase):
    def test_schedule_reverses_the_second_pair_and_disjoins_session_ids(self):
        cases = tasks()
        small, large = (schedule(size, cases) for size in ("1.5b", "7b"))
        self.assertEqual([r["arm"] for r in small], ["compact", "examples", "examples", "compact"])
        self.assertEqual(len({r["sessionId"] for r in small + large}), 8)
        self.assertEqual([r["task"] for r in small], [r["task"] for r in large])

    def test_inline_question_only_adds_the_selected_prefix(self):
        for case in tasks().values():
            sources = {case["target"]: "provider file", case["caller"]: "caller file"}
            prefixes = {"compact": "edge\n", "examples": "edge\nexamples\n"}
            observation = dict(prefixes=prefixes, sourceSha256={})
            for arm, prefix in prefixes.items():
                request = pair(observation, arm)
                self.assertEqual(request.question(case, sources), prefix + prompt(case, sources, named=True))
                self.assertTrue(request.inline and request.named and not request.once)

    def test_replay_rejects_wrong_contract_tokens_prompt_and_schedule(self):
        raw = sample()
        verify_schedule(raw, tasks())
        verify_inputs(raw, raw["observations"])
        for field, value in (("evidenceTokens", 1), ("arm", "examples"), ("promptSha256", "examples"),
                             ("grammarSha256", "once"), ("fixtureReadCalls", 1), ("repeat", True)):
            altered = copy.deepcopy(raw)
            altered["rows"][0][field] = value
            with self.subTest(field), self.assertRaises(ValueError):
                verify_schedule(altered, tasks())
                verify_inputs(altered, raw["observations"])
        for field in bindings():
            with self.subTest(field), self.assertRaises(ValueError):
                verify_schedule(dict(raw, **{field: "changed"}), tasks())

    def test_interruption_never_becomes_a_paired_loss_or_zero_token_measurement(self):
        rows = sample()["rows"]
        rows[0]["score"] = "pass"
        rows[1]["execution"] = "agent_error"
        rows[2]["score"] = "pass"
        rows[3]["score"] = "unchanged"
        result = paired_outcomes(rows, *ARMS)
        self.assertEqual((result["wins"], result["losses"], result["scoredPairs"]), (1, 0, 1))
        self.assertIsNone(result["totalTokenDelta"])

    def test_failed_visible_probe_is_diagnostic_but_blocks_reference(self):
        with patch("example_sessions.visible", side_effect=subprocess.CalledProcessError(2, "node")):
            observation = ExampleEvaluator.diagnostics(None, None, None)
        self.assertIsNone(observation["visible"])
        self.assertEqual(observation["visibleError"], "CalledProcessError")
        with patch("example_sessions.PairEvaluator.controls", return_value={"reference": observation}):
            with self.assertRaisesRegex(ValueError, "bad_visible_reference"):
                ExampleEvaluator.__new__(ExampleEvaluator).controls({})

    def test_interrupted_delivery_checks_the_first_user_message_and_no_answer(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        db.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT)")
        db.executemany("INSERT INTO messages(session_id, role, content) VALUES ('s','user',?)",
                       [("prefix\nrequest",), ("continue",)])
        trial = dict(sessionId="s", promptSha256=sha(b"prefix\nrequest"))
        with patch("grade_edits.open_snapshot", return_value=db):
            verify_messages(None, trial, prompt_only=True)
            with self.assertRaisesRegex(ValueError, "native_answer_mismatch"):
                verify_messages(None, trial)
            for other in (b"request", b"continue"):
                with self.assertRaisesRegex(ValueError, "native_prompt_mismatch"):
                    verify_messages(None, dict(trial, promptSha256=sha(other)), prompt_only=True)


if __name__ == "__main__":
    unittest.main()
