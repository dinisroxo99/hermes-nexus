import copy
import sqlite3
import subprocess
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))
from check_edit_upstream import observe_answers
from edit_patches import check_change, evaluate_patch, score_checks, verify_controls
from edit_report import edit_summary
from edit_sessions import MANIFEST, ORACLE, PROTOCOL, constrained_settings, corpus, expression_grammar, projection, prompt
from grade_edits import verify_inputs, verify_messages, verify_native, verify_plan
from paired_hermes import git, sha
from paired_repositories import ENGINE_SHA, MODEL_SHA, plan, runtime_settings


def fixture(root):
    source = root / "ramda"
    source.mkdir()
    git(["init", "-b", "main"], source)
    case = corpus()[1]["cases"][1]
    file = source / case["target"]
    file.parent.mkdir()
    body = ("export default function f(d, v) {\n"
            "  if (arguments.length === 1) return x => f(d, x);\n"
            "  return " + case["anchor"] + ";\n}\n")
    file.write_text(body)
    (source / "other.js").write_text("export default 0;\n")
    git(["add", "."], source)
    git(["commit", "-m", "Pinned source"], source)
    trial = {**case, "revision": git(["rev-parse", "HEAD"], source),
             "project": "ramda", "sourceSha256": sha(file.read_bytes())}
    return source, trial


def record():
    projects = corpus()
    rows = plan(projects, 1, True)
    source = {"sourceSha256": "source", "promptSha256": "question",
              "evidence": {"symbols": [], "affected": [], "testCandidates": [], "status": "partial",
                           "finding": "evidence_found", "sourceIncomplete": True},
              "adaptive": {"text": "partial"}}
    for row in rows:
        arm = row["arm"]
        evidence = (projection(arm, source) or "").encode()
        row.update(sessionId=f"edit-1-{row['task']}-{arm}", promptSha256="question",
                   evidenceSha256=sha(evidence), evidenceBytes=len(evidence),
                   execution="completed", checkoutClean=True)
    return {"format": "nexus-edit-proposals-v1", "manifestSha256": sha(MANIFEST.read_bytes()),
            "acceptanceSha256": sha(ORACLE.read_bytes()), "protocolSha256": sha(PROTOCOL.read_bytes()),
            "runtime": dict(runtime_settings(), status="ready", modelSha256=MODEL_SHA, engineSha256=ENGINE_SHA),
            "observations": {r["task"]: copy.deepcopy(source) for r in rows}, "rows": rows}


class PairedEditTests(unittest.TestCase):
    def test_constrained_cohort_keeps_original_tasks_and_binds_decoding_and_tool_inventory(self):
        projects = corpus()
        cases = {c["id"]: c for p in projects for c in p["cases"]}
        data = record()
        data["runtime"].update(constrained_settings())
        for row in data["rows"]:
            row["sessionId"] = row["sessionId"].replace("edit-", "grammar-")
            rule = expression_grammar(cases[row["task"]])
            self.assertNotIn("ALLOWED_NAMES", rule)
            self.assertNotIn(cases[row["task"]]["anchor"], rule)
            row["grammarSha256"] = sha(rule.encode())
            row.update(fixtureReadCalls=0, filesRead=[])
        verify_plan(data, projects)
        verify_inputs(data, data["observations"])
        for reads, paths in [(1, []), (0, ["a.js"]), (False, []), (None, None), (0, None)]:
            data["rows"][0].update(fixtureReadCalls=reads, filesRead=paths)
            with self.assertRaisesRegex(ValueError, "unexpected_tool_activity"):
                verify_inputs(data, data["observations"])
        data["rows"][0].update(fixtureReadCalls=0, filesRead=[], grammarSha256="tampered")
        with self.assertRaisesRegex(ValueError, "changed_grammar"):
            verify_inputs(data, data["observations"])
        data["runtime"]["tools"] = ["read_benchmark_file"]
        with self.assertRaisesRegex(ValueError, "unexpected_runtime"):
            verify_plan(data, projects)

    def test_upstream_probe_records_a_timeout_and_attempts_the_next_patch(self):
        rows = record()["rows"][:2]
        for row in rows:
            row["answer"] = "n === 2 ? -1 : +step"
        result = {"total": 1, "passed": 1, "failed": []}
        failure = subprocess.TimeoutExpired("mocha", 20)
        with patch("check_edit_upstream.observe", side_effect=[failure, result]):
            outcomes = observe_answers(None, {"d3-range": {}}, rows)
        self.assertEqual(outcomes[0]["status"], "upstream_error")
        self.assertEqual(outcomes[1]["upstream"], result)

    def test_four_rotations_keep_inputs_and_each_position_balanced(self):
        data = record()
        verify_plan(data, corpus())
        verify_inputs(data, data["observations"])
        for index in range(4):
            self.assertEqual(len({r["arm"] for r in data["rows"][index::4]}), 4)
        case = corpus()[0]["cases"][0]
        self.assertNotIn("acceptance", prompt(case, case["anchor"]))
        with self.assertRaisesRegex(ValueError, "ambiguous_edit_anchor"):
            prompt(case, case["anchor"] * 2)

    def test_tampered_contracts_duplicate_trials_settings_and_unfinished_runs_fail(self):
        for key in ("manifestSha256", "acceptanceSha256", "protocolSha256"):
            data = record()
            data[key] = "changed"
            with self.assertRaisesRegex(ValueError, "changed_edit_contract"):
                verify_plan(data, corpus())
        for key, changed in (("execution", "pending"), ("repeat", True), ("arm", "nexus"), ("revision", "other")):
            data = record()
            data["rows"][0][key] = changed
            with self.assertRaises(ValueError):
                verify_plan(data, corpus())
        data = record()
        data["runtime"]["temperature"] = 1
        with self.assertRaisesRegex(ValueError, "unexpected_runtime"):
            verify_plan(data, corpus())

    def test_failed_trials_and_successes_both_require_verified_input_digests(self):
        for state in ("completed", "timeout"):
            for key in ("promptSha256", "evidenceSha256", "evidenceBytes", "sessionId"):
                data = record()
                data["rows"][1].update(execution=state)
                data["rows"][1][key] = "changed"
                with self.assertRaises(ValueError):
                    verify_inputs(data, data["observations"])
        data = record()
        fresh = copy.deepcopy(data["observations"])
        fresh["d3-range"]["adaptive"]["text"] = "changed"
        with self.assertRaisesRegex(ValueError, "changed_evidence"):
            verify_inputs(data, fresh)
        fresh = copy.deepcopy(data["observations"])
        fresh["d3-range"]["coverage"] = {"targetObserved": False}
        with self.assertRaisesRegex(ValueError, "changed_evidence"):
            verify_inputs(data, fresh)

    def test_native_message_verification_binds_first_question_and_final_response(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp).resolve() / "native.sqlite"
            db = sqlite3.connect(path)
            db.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY, session_id TEXT, role TEXT, content TEXT)")
            for role, text in [("user", "question"), ("assistant", "first"), ("assistant", "last")]:
                db.execute("INSERT INTO messages(session_id, role, content) VALUES ('edit',?,?)", (role, text))
            db.commit()
            db.close()
            row = {"sessionId": "edit", "promptSha256": sha(b"question"), "answer": "last"}
            verify_messages(path, row)
            with self.assertRaisesRegex(ValueError, "native_answer_mismatch"):
                verify_messages(path, {**row, "answer": "first"})
            with self.assertRaisesRegex(ValueError, "native_prompt_mismatch"):
                verify_messages(path, {**row, "promptSha256": sha(b"other")})

    def test_unverified_or_redirected_native_snapshots_cannot_claim_verification(self):
        row = record()["rows"][0]
        with tempfile.TemporaryDirectory() as tmp:
            directory = Path(tmp)
            self.assertFalse(verify_native(row, directory))
            row["nativeSnapshot"] = {"status": "retained", "file": "../other.sqlite"}
            with self.assertRaisesRegex(ValueError, "wrong_database_name"):
                verify_native(row, directory)
            name = row["sessionId"] + ".sqlite"
            row["nativeSnapshot"].update(file=name, sha256="stale")
            (directory / name).write_bytes(b"changed")
            with self.assertRaisesRegex(ValueError, "changed_database"):
                verify_native(row, directory)

    def test_real_git_patch_application_keeps_dirty_input_and_tests_regressions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, trial = fixture(root)
            (source / trial["target"]).write_text("dirty input")
            control = verify_controls(root, trial, root)
            self.assertEqual(control["original"]["acceptance"]["passed"], 0)
            self.assertEqual(control["reference"]["score"], "pass")
            self.assertEqual(control["reference"]["checks"]["upstream"]["passed"], 0)
            self.assertEqual((source / trial["target"]).read_text(), "dirty input")
            bad = evaluate_patch(root, trial, "!v ? d : v", root)
            self.assertEqual(bad["score"], "regression")
            self.assertIn("zero", bad["checks"]["regression"]["failed"])
            self.assertEqual(bad["filesModified"], [trial["target"]])
            self.assertFalse(bad["outsideGrant"])
            patch = root / (bad["patchSha256"] + ".patch")
            self.assertEqual(sha(patch.read_bytes()), bad["patchSha256"])
            self.assertEqual(evaluate_patch(root, trial, "v.trim()", root)["score"], "invalid_answer")
            self.assertEqual(evaluate_patch(root, trial, trial["anchor"], root)["score"], "unchanged")
            with self.assertRaisesRegex(RuntimeError, "stale_target"):
                evaluate_patch(root, {**trial, "sourceSha256": "stale"}, "v", root)

    def test_extra_change_outside_grant_and_unexpected_replacement_are_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            source, trial = fixture(Path(tmp))
            (source / trial["target"]).write_text("expected")
            check_change(source, trial, "expected")
            with self.assertRaisesRegex(RuntimeError, "unexpected_patch_bytes"):
                check_change(source, trial, "different")
            (source / "other.js").write_text("unexpected")
            with self.assertRaisesRegex(RuntimeError, "outside_edit_grant"):
                check_change(source, trial, "expected")

    def test_superseded_behavior_is_separate_and_regression_rate_requires_executed_checks(self):
        checks = {"acceptance": {"failed": []}, "regression": {"failed": []}, "upstream": {"failed": ["legacy"]}}
        self.assertEqual(score_checks({"change": "bugfix"}, checks)["score"], "regression")
        self.assertEqual(score_checks({"change": "feature"}, checks)["score"], "pass")
        rows = record()["rows"]
        for row in rows:
            row.update(score="invalid_answer")
        rows[0].update(score="regression", regressed=True, checks=checks, outsideGrant=False)
        rows[1].update(execution="timeout", score="not_evaluated")
        rows[2].update(execution="grading_error", score="not_evaluated", outsideGrant=True)
        outcomes = edit_summary(rows)["outcomes"]
        self.assertEqual(outcomes["baseline"]["regressionRate"], 1)
        self.assertIsNone(outcomes["nexus"]["regressionRate"])
        self.assertEqual(outcomes["nexus"]["scored"], 3)
        self.assertEqual(outcomes["compact"]["patchesTested"], 0)
        self.assertEqual(outcomes["compact"]["outsideGrant"], 1)
        self.assertIsNone(outcomes["adaptive"]["outsideGrant"])
