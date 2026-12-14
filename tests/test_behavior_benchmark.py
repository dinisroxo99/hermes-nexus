"""Contracts for model isolation, return spans, provenance, and behavior replay."""
import copy
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))
from edit_patches import build_patch
from edit_sessions import corpus, expression_grammar, projection, prompt
from edit_study import BEHAVIOR_FORMAT, MODELS, constrained_settings, contract_digests, session_prefix
from grade_edits import verify_inputs, verify_native, verify_plan
from paired_hermes import sha
from paired_repositories import ENGINE_SHA, plan, runtime_settings


def fixture(model):
    projects = corpus(True)
    cases = {c["id"]: c for p in projects for c in p["cases"]}
    runtime = runtime_settings(MODELS[model][0], 6)
    runtime.update(constrained_settings(True), status="ready", modelSha256=MODELS[model][1], engineSha256=ENGINE_SHA)
    data = {"format": BEHAVIOR_FORMAT, "cohort": model, "runtime": runtime, **contract_digests(True),
            "observations": {}, "rows": plan(projects, 1, True)}
    for row in data["rows"]:
        case = cases[row["task"]]
        source = "return " + case["anchor"] + ";"
        question = sha(prompt(case, source).encode())
        observation = {"sourceSha256": sha(source.encode()), "promptSha256": question,
                       "evidence": {"symbols": [], "affected": [], "testCandidates": [], "status": "partial",
                                    "finding": "evidence_found", "sourceIncomplete": True},
                       "adaptive": {"kind": "behavior", "text": "old result", "items": [
                           {"line": 2, "origin": {"path": "test/example.js", "sha256": "immutable"}}]}}
        data["observations"][row["task"]] = observation
        evidence = (projection(row["arm"], observation) or "").encode()
        sid = session_prefix(model, True) + "-1-" + row["task"] + "-" + row["arm"]
        row.update(sessionId=sid, usage={"sessionId": sid}, execution="completed", checkoutClean=True,
                   promptSha256=question, evidenceSha256=sha(evidence), evidenceBytes=len(evidence),
                   grammarSha256=sha(expression_grammar(case).encode()), fixtureReadCalls=0, filesRead=[])
    return data


class BehaviorStudy(unittest.TestCase):
    def test_return_edits_leave_declarations_and_comments_untouched(self):
        for project in corpus(True):
            for case in project["cases"]:
                span = case["anchor"]
                before = "// " + span + "\nfunction test() { return " + span + "; }\n"
                self.assertIn("return expression", prompt(case, before))
                after, _ = build_patch(case, before, "null")
                self.assertEqual(after, "// " + span + "\nfunction test() { return (null); }\n")
                with self.assertRaisesRegex(ValueError, "ambiguous_edit_anchor"):
                    build_patch(case, before * 2, "null")

    def test_completed_cohorts_have_distinct_sessions_and_the_same_inputs(self):
        small, large = fixture("1.5b"), fixture("7b")
        for data in (small, large):
            verify_plan(data, corpus(True))
            verify_inputs(data, copy.deepcopy(data["observations"]))
        for a, b in zip(small["rows"], large["rows"], strict=True):
            self.assertNotEqual(a["sessionId"], b["sessionId"])
            for key in ("arm", "task", "promptSha256", "evidenceSha256", "grammarSha256"):
                self.assertEqual(a[key], b[key])

    def test_provenance_change_fails_even_with_identical_rendered_examples(self):
        data = fixture("7b")
        for field in ("path", "sha256"):
            fresh = copy.deepcopy(data["observations"])
            fresh["d3-variance"]["adaptive"]["items"][0]["origin"][field] = "changed"
            with self.assertRaisesRegex(ValueError, "changed_evidence"):
                verify_inputs(data, fresh)

    def test_cohort_rejects_model_tool_grammar_or_protocol_substitution(self):
        data = fixture("7b")
        for key in ("model", "modelSha256", "threads", "tools", "grammarSha256", "engineSha256"):
            altered = copy.deepcopy(data)
            altered["runtime"][key] = "wrong"
            with self.assertRaisesRegex(ValueError, "unexpected_runtime"):
                verify_plan(altered, corpus(True))
        with self.assertRaisesRegex(ValueError, "unexpected_corpus"):
            verify_plan(data, corpus())
        with self.assertRaisesRegex(ValueError, "changed_edit_contract"):
            verify_plan({**data, **contract_digests(False)}, corpus(True))
        data["rows"][0]["usage"]["sessionId"] = fixture("1.5b")["rows"][0]["sessionId"]
        with self.assertRaisesRegex(ValueError, "incorrect_usage_session"):
            verify_inputs(data, data["observations"])

    def test_native_model_and_zero_tool_claims_are_independent_of_report_fields(self):
        with tempfile.TemporaryDirectory() as tmp:
            row = fixture("7b")["rows"][0]
            path = Path(tmp) / (row["sessionId"] + ".sqlite")
            db = sqlite3.connect(path)
            db.execute("CREATE TABLE sessions (id TEXT, model TEXT, tool_call_count INTEGER)")
            db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (row["sessionId"], MODELS["1.5b"][0], 0))
            db.commit()
            db.close()
            row["nativeSnapshot"] = {"status": "retained", "file": path.name, "sha256": sha(path.read_bytes())}
            with self.assertRaisesRegex(ValueError, "native_model_or_tools_mismatch"):
                verify_native(row, path.parent, "7b")
