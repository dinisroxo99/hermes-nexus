import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts" / "benchmarks"
sys.path.insert(0, str(SCRIPTS))
sys.path.insert(0, str(ROOT))
from paired_hermes import git
from paired_repositories import evaluate, initial_report, plan, record_evidence, runtime, unavailable_reason
from paired_repository_cases import checkout, load_cases, repository_prompt, score_answer, tracked_sources, verify_checkout
from paired_worker import observe_usage, read_repository_file
from repository_report import ARMS, measurement, summarize_trials, total_tokens


def project_fixture(folder):
    source = folder / "project"
    source.mkdir()
    git(["init", "-b", "main"], source)
    (source / "package.json").write_text('{"type":"module"}')
    (source / "index.js").write_text("export function limit() {}")
    (source / "test.js").write_text("import { limit } from './index.js'; limit();")
    (source / ".gitignore").write_text("ignored.js\n")
    git(["add", "."], source)
    git(["commit", "-m", "Pinned base"], source)
    case = {"id": "test-runner", "kind": "tests", "target": "index.js", "title": "Select tests",
            "expected": ["test.js"], "question": "Which tests import index.js?"}
    project = {"id": "p-limit", "source": "fixture", "revision": git(["rev-parse", "HEAD"], source), "cases": [case]}
    return source, project


def completed(arm, score, tokens):
    counters = {"input_tokens": tokens, "cache_read_tokens": 0, "cache_write_tokens": 2,
                "output_tokens": 3, "api_call_count": 1}
    return {"arm": arm, "repeat": 1, "task": "t", "execution": "completed", "score": score,
            "usage": {"positiveTokenCountObserved": True, "counters": counters}}


class RepositoryTrials(unittest.TestCase):
    def test_orders_balance_each_position_and_rotate_across_repeats(self):
        projects = load_cases(extended=True)
        rows = plan(projects, 2, adaptive=True)
        self.assertEqual(len(rows), 240)
        self.assertEqual(len({r["task"] for r in rows}), 30)
        for i in range(0, 120, 4):
            order = [r["arm"] for r in rows[i:i + 4]]
            self.assertCountEqual(order, [*ARMS, "adaptive"])
            self.assertNotEqual(order, [r["arm"] for r in rows[i + 120:i + 124]])
        baseline = plan(projects, 1)
        self.assertEqual(len(baseline), 90)
        for position in range(3):
            self.assertCountEqual([row["arm"] for row in baseline[position::3]], list(ARMS) * 10)

    def test_oracle_requires_exact_unique_json_paths_and_excludes_failed_workers(self):
        def score(answer):
            return score_answer({"execution": "completed", "answer": answer}, ["a", "b"])["score"]
        self.assertEqual(score('{"paths":["b","a"]}'), "pass")
        self.assertEqual(score('{"paths":["b","b","a"]}'), "wrong_answer")
        self.assertEqual(score('{"paths":["b"]}'), "wrong_answer")
        self.assertEqual(score('{"paths":[],"paths":["a","b"]}'), "invalid_answer")
        self.assertEqual(score('{"paths":["a","b"],"extra":1}'), "invalid_answer")
        self.assertEqual(score('{"paths":[42]}'), "invalid_answer")
        self.assertEqual(score_answer({"execution": "timeout"}, [])["score"], "not_evaluated")
        self.assertNotIn("secret", repository_prompt({"question": "List tests", "expected": ["secret"]}, ["a"]))

    def test_missing_counters_do_not_change_scored_pairs_or_become_zero(self):
        rows = [completed("baseline", "wrong_answer", 10), completed("nexus", "pass", 12),
                completed("compact", "pass", 0)]
        self.assertEqual(total_tokens(rows[2]), 5)
        self.assertEqual(measurement(rows, ARMS)["status"], "complete")
        rows[2]["usage"] = None
        self.assertEqual(measurement(rows, ARMS)["status"], "unavailable")
        summary = summarize_trials(rows, ARMS)
        pairs = summary["pairedOutcomes"]
        self.assertEqual(pairs["nexus minus baseline"]["totalTokenDelta"]["median"], 2)
        self.assertIsNone(pairs["compact minus baseline"]["totalTokenDelta"])
        self.assertEqual(pairs["compact minus baseline"]["wins"], 1)
        rows[1].update(execution="timeout", score="not_evaluated")
        self.assertEqual(summarize_trials(rows, ARMS)["pairedOutcomes"]["nexus minus baseline"]["scoredPairs"], 0)
        self.assertIsNone(summarize_trials(rows, ARMS)["outcomes"]["nexus"]["firstAttemptSuccessRate"])
        self.assertEqual(summarize_trials(rows, ARMS)["outcomes"]["nexus"]["executions"], {"timeout": 1})
        rows[1]["execution"] = "running"
        self.assertEqual(measurement(rows, ARMS)["status"], "in_progress")

    def test_unavailable_evidence_is_distinct_from_partial_delivery(self):
        case = {"kind": "tests", "expected": ["test.js"]}
        observed = {"coverage": {"targetObserved": False}, "generationMs": {"standard": 2.0},
                    "evidence": {"status": "partial", "finding": "evidence_found", "testCandidates": []}}
        missing = case.copy()
        record_evidence(missing, observed)
        self.assertIsNone(missing["retrieval"])
        observed["coverage"]["targetObserved"] = True
        record_evidence(case, observed)
        self.assertEqual(case["retrieval"]["recall"], 0)
        self.assertIsNone(case["retrieval"]["precision"])

    def test_partial_producer_failure_affects_only_dependent_arms(self):
        case = {"kind": "production", "expected": ["caller.js"]}
        observed = {"coverage": {"targetObserved": True}, "generationMs": {"standard": 2.0},
                    "evidence": {"status": "partial", "finding": "evidence_found", "affected": ["caller.js"]},
                    "adaptiveError": "static_import_evidence_unavailable"}
        first = case.copy()
        record_evidence(first, observed)
        self.assertTrue(first["retrieval"]["exact"])
        self.assertIsNone(first["adaptiveRetrieval"])
        for arm in ARMS:
            self.assertIsNone(unavailable_reason(first, arm, {}))
        self.assertEqual(unavailable_reason(first, "adaptive", {}), "static_import_evidence_unavailable")
        del observed["adaptiveError"]
        observed.update(adaptive={"items": [{"path": "caller.js"}]})
        observed["evidence"]["finding"] = "not_evaluated"
        record_evidence(case, observed)
        self.assertIsNone(case["retrieval"])
        self.assertTrue(case["adaptiveRetrieval"]["exact"])
        for arm in ("nexus", "compact"):
            self.assertEqual(unavailable_reason(case, arm, {}), "standard_evidence_unavailable")
        for arm in ("baseline", "adaptive"):
            self.assertIsNone(unavailable_reason(case, arm, {}))
        for arm in [*ARMS, "adaptive"]:
            self.assertEqual(unavailable_reason({"error": "revision_mismatch"}, arm, {}), "revision_mismatch")

    def test_disposable_checkouts_ignore_dirty_sources_and_isolate_concurrent_runs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, project = project_fixture(root)
            (source / "index.js").write_text("local edits")
            (source / "local.js").write_text("untracked")

            def exercise(name):
                work = root / name
                checkout(source, work, project["revision"])
                self.assertEqual(git(["rev-parse", "--abbrev-ref", "HEAD"], work), "HEAD")
                files = tracked_sources(work)
                self.assertEqual(set(files), {"test.js", "index.js"})
                file = work / "index.js"
                self.assertEqual(read_repository_file(work, file, files["index.js"]), "export function limit() {}")
                (work / "ignored.js").write_text(name)
                with self.assertRaisesRegex(RuntimeError, "checkout_changed"):
                    verify_checkout(work, project["revision"])
                file.write_text("changed")
                with self.assertRaisesRegex(ValueError, "blob_mismatch"):
                    read_repository_file(work, file, files["index.js"])

            with ThreadPoolExecutor(max_workers=2) as pool:
                list(pool.map(exercise, ["a", "b"]))
            self.assertEqual((source / "index.js").read_text(), "local edits")
            with self.assertRaises(subprocess.CalledProcessError):
                checkout(source, root / "stale", "f" * 40)

    def test_unsafe_oversized_and_unobserved_reads_are_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            large = root / "large.js"
            large.write_bytes(b"a" * 65537)
            with self.assertRaisesRegex(ValueError, "unreadable_repository_file"):
                read_repository_file(root, large, "unused")
            link = root / "link.js"
            link.symlink_to(large)
            with self.assertRaisesRegex(ValueError, "symlinked_repository_file"):
                read_repository_file(root, link, "unused")
            self.assertEqual(observe_usage(root / "absent", "missing", True)["usage"]["status"], "unavailable")

    def test_real_producers_and_missing_runtime_leave_all_planned_sessions_visible(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, project = project_fixture(root)
            args = SimpleNamespace(extended=False, with_hermes=True, adaptive=True, repeats=1, output=root,
                                   model="qwen2.5-coder-1.5b", threads=3, p_limit=source, hermes=None)
            self.assertEqual(runtime(args)["reason"], "hermes_missing")
            report = initial_report(args, [project])
            evaluate(args, [project], report)
            self.assertEqual(report["retrieval"]["hits"], 0)
            self.assertEqual(report["adaptiveRetrieval"]["hits"], 1)
            self.assertEqual(len(report["rows"]), 4)
            self.assertEqual(report["measurement"]["status"], "unavailable")
            self.assertTrue(all(r["score"] == "not_evaluated" for r in report["rows"]))
            self.assertEqual(json.loads((root / "result.json").read_bytes()), report)
            self.assertIn("Measured groups 0/1", (root / "report.md").read_text())
            self.assertIn("| test-runner | adaptive | unavailable |", (root / "report.md").read_text())
            with (root / "sessions.csv").open() as file:
                self.assertEqual([r["total_tokens"] for r in csv.DictReader(file)], [""] * 4)

    def test_existing_reports_are_preserved_by_cli(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp)
            (output / "result.json").write_text("prior result")
            run = subprocess.run([sys.executable, "-B", str(SCRIPTS / "paired_repositories.py"),
                                  "--p-limit", tmp, "--output", tmp], capture_output=True, timeout=10)
            self.assertNotEqual(run.returncode, 0)
            self.assertEqual((output / "result.json").read_text(), "prior result")
