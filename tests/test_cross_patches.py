"""Atomic edits and behavioral controls for a provider and a direct caller."""
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))
from cross_patches import (REFERENCES, apply_edits, check_scope, evaluate_pair, parse_pair, record_patch, score_pair,
                           verify_pair_controls)
from cross_study import projects
from paired_hermes import git, sha

CASES = {case["id"]: case for project in projects() for case in project["cases"]}
COUNT = CASES["d3-count"]
EXPRESSIONS = ["count || undefined", "(count(values)) || 1"]


def fixture(root):
    work = root / "d3-array"
    work.mkdir()
    git(["init", "-b", "main"], work)
    sources = {
        COUNT["target"]: """export default function total(values, read = x => x) {
  const count = Array.from(values).map(read).filter(v => v != null && !Number.isNaN(+v)).length;
  return count;
}
""",
        COUNT["caller"]: """import count from "../count.js";
export default values => Math.max(1, Math.ceil(Math.log(count(values)) / Math.LN2) + 1);
""",
    }
    for path, text in sources.items():
        (work / path).parent.mkdir(parents=True, exist_ok=True)
        (work / path).write_bytes(text.encode())
    (work / ".gitignore").write_bytes(b"ignored.js\n")
    git(["add", "."], work)
    git(["commit", "-m", "Pinned provider and caller"], work)
    return work, {**COUNT, "project": work.name, "revision": git(["rev-parse", "HEAD"], work),
                  "sourceSha256": {p: sha(s.encode()) for p, s in sources.items()}}


class CrossExpressionTests(unittest.TestCase):
    def test_only_the_operator_supplies_calls_and_properties(self):
        expected = {
            "d3-count": EXPRESSIONS,
            "d3-superset": ["null", "(superset(other, values)) === true"],
            "ramda-adjust": ["null", "(adjust(idx, always(x), list)) ?? list"],
            "ramda-drop": ["n", "n >= 0 && n < (xs.length) ? (xs.length) - n : 0"],
        }
        for task, expressions in expected.items():
            with self.subTest(task=task):
                answer = REFERENCES[task].replace("\n", "\r\n") + "\r\n"
                self.assertEqual(parse_pair(CASES[task], answer), {"status": "proposed", "expressions": expressions})

    def test_invalid_syntax_or_identifiers_in_either_line_reject_the_pair(self):
        for answer in (None, "1\n" + "0" * 513, "count || undefined", "1\nresult || 1\n1",
                       "result\nresult || 1", "1\nresult || count", "1\nresult || count(values)",
                       "count = 0\nresult || 1", "1\nresult.value", "1\nresult + 1;", "1\nresult + 1 /*ok*/"):
            with self.subTest(answer=answer):
                self.assertEqual(parse_pair(COUNT, answer), {"status": "invalid_answer"})

    def test_result_must_run_once_even_inside_nested_control_flow(self):
        for second in ("list", "result || result", "list && result", "list || (result ?? list)",
                       "list ?? result", "list ? !result : list", "list ? null : (result || list)"):
            with self.subTest(second=second):
                pair = parse_pair(CASES["ramda-adjust"], "null\n" + second)
                self.assertEqual(pair, {"status": "invalid_answer"})
        pair = parse_pair(CASES["ramda-adjust"], "null\n(result ?? list) ? list : null")
        self.assertEqual(pair["status"], "proposed")

    def test_same_expression_in_either_file_is_unchanged_including_normalized_aliases(self):
        examples = [("d3-count", "((count))\nresult || 1"), ("d3-count", "0\n (result)"),
                    ("d3-count", "0\ncount(values)"), ("ramda-drop", "Math.max(0, n)\n0"),
                    ("ramda-drop", "n\n(n >= 0) ? (size - n) : (0)")]
        for task, answer in examples:
            with self.subTest(answer=answer):
                self.assertEqual(parse_pair(CASES[task], answer), {"status": "unchanged"})


class CrossPatchTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.output = self.root / "patches"
        self.output.mkdir()
        self.work, self.trial = fixture(self.root)

    def test_controls_prove_both_edits_are_needed_and_only_the_complete_patch_is_saved(self):
        controls = verify_pair_controls(self.root, self.trial, self.output)
        self.assertEqual(score_pair(controls["original"])["score"], "acceptance_failed")
        self.assertTrue(score_pair(controls["providerOnly"])["regressed"])
        self.assertEqual(score_pair(controls["callerOnly"])["score"], "acceptance_failed")
        row = controls["reference"]
        self.assertEqual(row["score"], "pass")
        self.assertEqual(row["sensitivity"]["status"], "complete")
        self.assertEqual(row["sensitivity"]["passed"], 198)
        self.assertFalse(row["outsideGrant"])
        self.assertEqual(row["filesModified"], [COUNT["target"], COUNT["caller"]])
        saved = self.output / (row["patchSha256"] + ".patch")
        self.assertEqual(list(self.output.iterdir()), [saved])
        self.assertEqual(sha(saved.read_bytes()), row["patchSha256"])
        self.assertEqual(git(["status", "--porcelain"], self.work), "")
        expected, combined = apply_edits(self.work, self.trial, EXPRESSIONS)
        self.assertEqual(combined, saved.read_bytes())
        self.assertEqual(row["editedSha256"], {path: sha(text.encode()) for path, text in expected.items()})

    def test_no_checkout_or_artifact_on_invalid_or_unchanged_second_expression(self):
        for answer, status in (("undefined\nresult()", "invalid_answer"), ("undefined\n(result)", "unchanged")):
            with patch("cross_patches.checkout") as checkout:
                row = evaluate_pair(self.root, self.trial, answer, self.output)
                self.assertEqual(row, {"score": status, "regressed": None, "filesModified": []})
                checkout.assert_not_called()
        self.assertFalse(list(self.output.iterdir()))

    def test_supplemental_failure_keeps_the_frozen_score(self):
        example = "count % 9 || undefined\nresult || 1"
        row = evaluate_pair(self.root, self.trial, example, self.output)
        self.assertEqual(row["score"], "pass")
        self.assertIn("count/array/9", row["sensitivity"]["firstFailures"])

    def test_partial_proposals_stale_caller_or_wrong_grant_never_write_the_provider(self):
        for expressions in (["1", None], "12", ["1"]):
            with self.assertRaisesRegex(ValueError, "incomplete_pair"):
                apply_edits(self.work, self.trial, expressions)
        with self.assertRaisesRegex(ValueError, "invalid_edit_grant"):
            apply_edits(self.work, dict(self.trial, caller="../other.js"), EXPRESSIONS)
        provider, caller = self.trial["edits"]
        ambiguous = dict(self.trial, edits=[provider, dict(caller, span="count", anchor="count")])
        with self.assertRaisesRegex(ValueError, "ambiguous_cross_span"):
            apply_edits(self.work, ambiguous, EXPRESSIONS)
        self.trial["sourceSha256"][COUNT["caller"]] = "0" * 64
        with self.assertRaisesRegex(RuntimeError, "stale_target"):
            apply_edits(self.work, self.trial, EXPRESSIONS)
        self.assertEqual(git(["status", "--porcelain"], self.work), "")

    def test_untracked_ignored_files_and_index_changes_are_rejected(self):
        expected, _ = apply_edits(self.work, self.trial, EXPRESSIONS)
        for name in ("extra.js", "ignored.js"):
            file = self.work / name
            file.write_bytes(b"unexpected\n")
            with self.assertRaisesRegex(RuntimeError, "outside_edit_grant"):
                check_scope(self.work, self.trial, expected)
            file.unlink()
        git(["add", COUNT["caller"]], self.work)
        with self.assertRaisesRegex(RuntimeError, "unexpected_checkout_change"):
            check_scope(self.work, self.trial, expected)

    def test_head_change_is_rejected_even_with_the_same_tree(self):
        expected, _ = apply_edits(self.work, self.trial, EXPRESSIONS)
        git(["commit", "--allow-empty", "-m", "Unexpected revision"], self.work)
        with self.assertRaisesRegex(RuntimeError, "unexpected_checkout_change"):
            check_scope(self.work, self.trial, expected)

    def test_tampering_during_validation_cannot_publish_a_patch(self):
        def tamper(work, task):
            (work / COUNT["caller"]).write_bytes(b"unapproved\n")

        with patch("cross_patches.measure_pair", side_effect=tamper):
            with self.assertRaisesRegex(RuntimeError, "unexpected_patch_bytes"):
                evaluate_pair(self.root, self.trial, REFERENCES["d3-count"], self.output)
        self.assertFalse(list(self.output.iterdir()))
        self.assertEqual(git(["status", "--porcelain"], self.work), "")

    def test_existing_patch_must_match_its_name_and_exact_content(self):
        _, combined = apply_edits(self.work, self.trial, EXPRESSIONS)
        digest = record_patch(self.output, combined)
        self.assertEqual(record_patch(self.output, combined), digest)
        file = self.output / (digest + ".patch")
        file.write_bytes(b"corrupt")
        with self.assertRaisesRegex(RuntimeError, "patch_output_mismatch"):
            record_patch(self.output, combined)
        self.assertEqual(file.read_bytes(), b"corrupt")

    def test_regression_in_either_endpoint_takes_precedence_over_acceptance_failure(self):
        passing = {"failed": [], "passed": 1, "total": 1}
        failing = {"failed": ["preserved"], "passed": 0, "total": 1}
        for group in ("regression", "caller"):
            checks = {"acceptance": failing, "regression": passing, "caller": passing}
            checks[group] = failing
            self.assertEqual(score_pair(checks), {"score": "regression", "regressed": True, "checks": checks})


if __name__ == "__main__":
    unittest.main()
