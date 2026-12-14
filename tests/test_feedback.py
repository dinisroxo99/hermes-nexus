"""Guard the input boundary and keep transfer results out of the primary decision."""
import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/benchmarks"))

from cross_study import BUDGET
from example_sessions import bindings, schedule, select, tasks
from feedback_study import ARMS, DOCS, PREFIX_TOKENS, SOURCES, decision, original, prefixes


def baseline(task):
    return json.loads((DOCS / f"paired-examples-{SOURCES[task]}-proposals.json").read_bytes())["observations"][task]


def primary(size, wins=0, losses=0, pairs=1):
    task = next(k for k, v in SOURCES.items() if v == size)
    group = dict(task=task, feedbackMinusReview=dict(scoredPairs=pairs, wins=wins, losses=losses))
    return dict(cohort=size, complete=False, corrections={"sameModel": group, "otherModel": {}})


class Feedback(unittest.TestCase):
    def test_schedule_is_distinct_from_the_first_study(self):
        study = select(True)
        sessions = set()
        for size in ("1.5b", "7b"):
            first = schedule(size, tasks())
            current = schedule(size, tasks(), study)
            self.assertEqual([r["arm"] for r in current], [*ARMS, *reversed(ARMS)])
            self.assertTrue(all(r["repeat"] == 1 for r in current))
            sessions.update(r["sessionId"] for r in first + current)
        self.assertEqual(len(sessions), 16)
        self.assertEqual(set(bindings(study)) - set(bindings()),
                         {"feedbackProtocolSha256", "firstProposalsSha256", "feedbackProbeSha256"})
        for counts in PREFIX_TOKENS.values():
            self.assertTrue(0 < counts["review"] < counts["feedback"] <= BUDGET)

    def test_answers_are_pinned_to_the_initial_examples_inputs(self):
        for task in SOURCES:
            current = baseline(task)
            first = original(task, current)
            self.assertEqual(first["promptSha256"], current["inputs"]["examples"]["promptSha256"])
            self.assertTrue(first["sessionId"].endswith("-examples"))
            self.assertEqual(first["cohort"], SOURCES[task])
            self.assertNotIn("score", first)
            self.assertNotIn("checks", first)
            changed = copy.deepcopy(current)
            changed["inputs"]["examples"]["promptSha256"] = "different"
            with self.assertRaisesRegex(ValueError, "changed_first_inputs"):
                original(task, changed)
            with patch.object(Path, "read_bytes", return_value=b"{}"):
                with self.assertRaisesRegex(ValueError, "changed_first_proposals"):
                    original(task, current)

    def test_only_the_public_failure_line_differs(self):
        for task, actual in (("d3-leastindex", "true"), ("ramda-mean", "2097152")):
            item = baseline(task)
            answer = original(task, item)["answer"]
            change = item["brief"]["examples"]["change"]
            failure = dict(call=change["call"], expected=change["after"], actual=actual)
            prefix = item["prefixes"]["examples"]
            arms = prefixes(prefix, answer, failure)
            feedback = f"Public check failed. {change['call']} returned {actual}, expected {change['after']}.\n"
            self.assertEqual(arms["feedback"].count(feedback), 1)
            self.assertEqual(arms["feedback"].replace(feedback, ""), arms["review"])
            for text in arms.values():
                self.assertTrue(text.startswith(prefix))
                self.assertEqual(text.count(answer), 1)
            with self.assertRaisesRegex(ValueError, "invalid_public_result"):
                prefixes(prefix, answer, dict(failure, actual="true\nuntrusted"))

    def test_transfer_can_neither_rescue_nor_veto_a_primary_decision(self):
        one = primary("1.5b", wins=1)
        two = primary("7b")
        self.assertEqual(decision([one, two]), "feedback")
        self.assertEqual(decision([one, primary("7b", losses=1)]), "review")
        self.assertEqual(decision([primary("1.5b"), two]), "review")
        self.assertEqual(decision([one, one]), "incomplete")
        self.assertEqual(decision([one]), "incomplete")
        two = primary("7b", pairs=0)
        two["corrections"]["otherModel"] = one["corrections"]["sameModel"]
        self.assertEqual(decision([one, two]), "incomplete")
