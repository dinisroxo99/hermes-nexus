"""Recheck the two published rotations without models, private sessions or network access."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "benchmarks"))

from cross_patches import parse_pair, score_pair
from cross_study import grammar, projects
from edit_report import edit_summary
from grade_cross import contract_results, stable, verify_inputs, verify_plan
from paired_hermes import HERE, sha
from paired_repository_cases import unique_fields

CASES = {case["id"]: case for p in projects() for case in p["cases"]}


def load(size, name):
    path = ROOT / "docs" / "development" / f"paired-cross-{size}-{name}.json"
    raw = path.read_bytes()
    return json.loads(raw, object_pairs_hook=unique_fields), sha(raw)


def checked_rows(size):
    raw, digest = load(size, "proposals")
    results, _ = load(size, "outcomes")
    verify_plan(raw)
    verify_inputs(raw, raw["observations"])
    if (results["format"] != "nexus-paired-cross-outcomes-v1" or results["proposalsSha256"] != digest
            or raw["cohort"] != size or results["cohort"] != size):
        raise ValueError("unmatched_results")
    rows = []
    for trial, grade in zip(raw["rows"], results["rows"], strict=True):
        if any(trial[k] != grade[k] for k in ("arm", "task", "repeat")):
            raise ValueError("unmatched_trial")
        rows.append({**trial, **grade})
    return raw, results, rows


class CrossObservations(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cohorts = [checked_rows(size) for size in ("1.5b", "7b")]

    def test_matched_cohorts(self):
        (first, _, left), (second, _, right) = self.cohorts
        self.assertEqual(first["implementationSha256"], second["implementationSha256"])
        self.assertEqual(first["nexusBaseRevision"], second["nexusBaseRevision"])
        self.assertNotEqual(first["runtime"]["modelSha256"], second["runtime"]["modelSha256"])
        for task, case in CASES.items():
            entry = first["observations"][task]
            self.assertEqual(stable(entry), stable(second["observations"][task]))
            self.assertEqual(entry["grammarSha256"], sha(grammar(case).encode()))
            brief = entry["brief"]
            self.assertEqual(brief["edge"]["witness"]["source"], brief["caller"])
            self.assertEqual(brief["edge"]["originPath"], case["target"])
            self.assertEqual(brief["edge"]["minimumDistance"], 1)
            self.assertEqual(entry["sourceSha256"], {brief[k]["path"]: brief[k]["hash"] for k in ("target", "caller")})
            examples = brief["examples"]
            self.assertEqual(examples["basis"], "operator_declared")
            self.assertEqual([examples["change"][key] for key in ("call", "before", "after")], case["examples"]["change"])
            self.assertEqual([[p["call"], p["expected"]] for p in examples["preserve"]], case["examples"]["preserve"])
            self.assertTrue(brief["text"].startswith(brief["compact"] + "\n"))
        for a, b in zip(left, right, strict=True):
            for key in ("project", "task", "revision", "arm", "promptSha256", "evidenceSha256",
                        "evidenceTokens", "evidenceBytes", "grammarSha256", "engineVersion"):
                self.assertEqual(a[key], b[key])
            self.assertNotEqual(a["sessionId"], b["sessionId"])

    def test_reconstruct_metrics_and_original_verification_claims(self):
        for raw, results, rows in self.cohorts:
            self.assertEqual(raw["measurement"]["status"], "complete")
            self.assertEqual(raw["measurement"], results["measurement"])
            self.assertEqual(len({r["sessionId"] for r in rows}), 16)
            self.assertEqual(results["summary"], edit_summary(rows))
            self.assertEqual(results["contracts"], contract_results(rows))
            for row in rows:
                self.assertEqual(row["execution"], "completed")
                self.assertTrue(row["nativeUsageVerified"] and row["nativeMessagesVerified"])
                self.assertEqual(row["nativeSnapshot"]["file"], row["sessionId"] + ".sqlite")
                self.assertEqual(row["usage"]["counters"]["api_call_count"], 1)
                self.assertEqual(row["turnApiCalls"], 1)
                self.assertGreater(row["totalTokens"], 0)

    def test_scores_follow_validated_expressions_and_frozen_assertions(self):
        for raw, _, rows in self.cohorts:
            for row in rows:
                task = row["task"]
                case = CASES[task]
                status = parse_pair(case, row["answer"])["status"]
                if status != "proposed":
                    self.assertEqual(row["score"], status)
                    self.assertIsNone(row["regressed"])
                    self.assertEqual(row["filesModified"], [])
                    for field in ("checks", "patchSha256", "upstream", "sensitivity"):
                        self.assertNotIn(field, row)
                    continue
                self.assertEqual(row["sourceSha256"], raw["observations"][task]["sourceSha256"])
                self.assertEqual(row["filesModified"], [case["target"], case["caller"]])
                self.assertEqual(set(row["editedSha256"]), set(row["filesModified"]))
                self.assertFalse(row["outsideGrant"])
                for key, value in score_pair(row["checks"]).items():
                    self.assertEqual(value, row[key])
                self.verify_diagnostics(row, row["upstream"], case)

    def verify_diagnostics(self, row, upstream, case):
        self.assertEqual(upstream["patchSha256"], row["patchSha256"])
        for role, name in zip(("provider", "caller"), case["tests"], strict=True):
            group = upstream[role]
            self.assertEqual(group["file"], name)
            self.assertEqual(group["passed"] + len(group["failed"]), group["total"])
        sweep = row["sensitivity"]
        self.assertEqual(sweep["status"], "complete")
        self.assertEqual(sweep["scriptSha256"], sha((HERE / "cross-sweep.mjs").read_bytes()))
        self.assertEqual(len(sweep["firstFailures"]), min(8, sweep["total"] - sweep["passed"]))

    def test_negative_controls_reference_and_caller_compatibility(self):
        for _, results, _ in self.cohorts:
            self.assertEqual(set(results["controls"]), set(CASES))
            totals = [0, 0, 0]
            broken = supplemental = 0
            for task, group in results["controls"].items():
                self.assertEqual(group["original"]["acceptance"]["passed"], 0)
                self.assertEqual(group["callerOnly"]["acceptance"]["passed"], 0)
                self.assertEqual(score_pair(group["original"])["score"], "acceptance_failed")
                self.assertEqual(group["providerOnly"]["acceptance"]["failed"], [])
                self.assertEqual(group["providerOnly"]["regression"]["failed"], [])
                failures = group["providerOnly"]["caller"]["failed"]
                self.assertTrue(failures)
                broken += len(failures)
                ref = group["reference"]
                self.assertEqual(score_pair(ref["checks"])["score"], "pass")
                self.verify_diagnostics(ref, group["upstream"]["reference"], CASES[task])
                self.assertEqual(group["upstream"]["reference"]["caller"]["failed"], [])
                self.assertEqual(ref["sensitivity"]["firstFailures"], [])
                supplemental += ref["sensitivity"]["passed"]
                for i, key in enumerate(("acceptance", "regression", "caller")):
                    totals[i] += ref["checks"][key]["passed"]
            self.assertEqual(totals, [20, 21, 30])
            self.assertEqual((broken, supplemental), (12, 2200))


if __name__ == "__main__":
    unittest.main()
