"""Re-score the public observations independently of model availability or runtime success."""
import hashlib
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs" / "development"
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))
from paired_cases import CASES, task_prompt, validate_answer
from paired_hermes import evidence_turn, sha
from paired_metrics import summarize
from paired_repositories import plan
from paired_repository_cases import EXTENSION, MANIFEST, compare_paths, load_cases, score_answer
from repository_report import ARMS, measurement, retrieval_summary, summarize_trials


def read(name):
    return json.loads((DOCS / name).read_bytes())


def manifest_hash(file):
    return hashlib.sha256(file.read_text(encoding="utf-8").encode()).hexdigest()


class PublishedObservations(unittest.TestCase):
    def test_historical_and_replay_answers_remain_independently_scorable(self):
        cases = {c["id"]: c for c in CASES}
        for name in ("paired-hermes-results", "paired-hermes-coder-results", "paired-hermes-coder-replay"):
            report = read(name + ".json")
            with self.subTest(name=name):
                rows = report["rows"]
                compact = report.get("compactCohort", False)
                self.assertEqual(len(rows), 18 if compact else 12)
                for row in rows:
                    case = cases[row["task"]]
                    self.assertEqual(row["promptSha256"], sha(task_prompt(case).encode()))
                    self.assertEqual(row["execution"], "completed")
                    self.assertEqual(row["score"], validate_answer(case, row["answer"]))
                result = summarize(rows, compact)
                self.assertEqual(report["summary"]["scores"], result["scores"])
                if compact:
                    self.assertEqual(result["pairedCompactMinusNexus"]["prompt_tokens"]["median"], -142)
                    self.assertEqual(result["pairedCompactMinusBaseline"]["prompt_tokens"]["median"], 73)

    def test_frozen_path_sets_reproduce_the_published_precision_recall_and_exact_counts(self):
        report = read("paired-repository-retrieval.json")
        self.assertEqual(report["manifestSha256"], manifest_hash(MANIFEST))
        self.assertEqual(report["extensionSha256"], manifest_hash(EXTENSION))
        observations = report["cases"]
        expected = [(p["id"], p["revision"], c["id"], c["expected"]) for p in load_cases(True) for c in p["cases"]]
        actual = [(c["project"], report["projects"][c["project"]]["revision"], c["task"], c["expected"])
                  for c in observations]
        self.assertEqual(actual, expected)
        for key, paths in (("retrieval", "returned"), ("adaptiveRetrieval", "adaptiveDistances")):
            scores = [{key: compare_paths(c["expected"], list(c[paths]))} for c in observations]
            self.assertEqual(report[key], retrieval_summary(scores, key))

    def test_depth_diagnostic_uses_only_retained_witness_distances(self):
        cases = read("paired-repository-retrieval.json")["cases"]
        counts = []
        for depth in range(1, 6):
            scores = []
            for case in cases:
                paths = [path for path, hops in case["adaptiveDistances"].items() if hops <= depth]
                scores.append(compare_paths(case["expected"], paths))
            counts.append((sum(s["hits"] for s in scores), sum(s["exact"] for s in scores)))
        self.assertEqual(counts, [(51, 5), (86, 12), (107, 19), (119, 29), (120, 30)])

    def test_all_planned_repository_sessions_keep_their_scores_and_projection_fingerprints(self):
        report = read("paired-repository-sessions.json")
        self.assertEqual(report["manifestSha256"], manifest_hash(MANIFEST))
        projects = load_cases()
        expected = {c["id"]: c["expected"] for p in projects for c in p["cases"]}
        projections = {c["task"]: c for c in report["cases"]}
        rerun = {c["task"]: c for c in read("paired-repository-retrieval.json")["cases"]}
        rows = report["rows"]
        planned = plan(projects, 1, adaptive=True)
        self.assertEqual(len(rows), len(planned))
        self.assertEqual(len({r["sessionId"] for r in rows}), len(rows))
        for task in expected:
            prompts = {r["promptSha256"] for r in rows if r["task"] == task}
            self.assertEqual(len(prompts), 1)
        for row, trial in zip(rows, planned):
            for key in ("project", "revision", "task", "repeat", "arm"):
                self.assertEqual(row[key], trial[key])
            task, arm = row["task"], row["arm"]
            self.assertNotIn(row["execution"], {"pending", "running"})
            self.assertEqual(score_answer(row, expected[task])["score"], row["score"])
            sample = projections[task]
            if arm == "adaptive":
                text = sample["adaptive"]["text"]
                self.assertEqual(sha(text.encode()), rerun[task]["adaptiveTextSha256"])
            else:
                text = evidence_turn(arm, sample["evidence"]) or ""
            self.assertEqual(sha(text.encode()), row["evidenceSha256"])
        arms = (*ARMS, "adaptive")
        self.assertEqual(report["measurement"], measurement(rows, arms))
        summary = summarize_trials(rows, arms)
        for key in ("scores", "pairedOutcomes"):
            self.assertEqual(report["summary"][key], summary[key])
