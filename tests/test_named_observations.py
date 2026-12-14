"""Reconstruct the Named comparison from public records without inference or private databases."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/benchmarks"))

from cross_patches import score_pair
from cross_study import grammar, projects
from edit_report import edit_summary
from grade_cross import contract_results, stable, verify_inputs, verify_plan
from grade_named import format_results
from pair_evaluation import parse
from paired_hermes import HERE, sha
from paired_repository_cases import unique_fields
from repository_report import total_tokens

CASES = {case["id"]: case for p in projects(True) for case in p["cases"]}


def load(size, name):
    path = ROOT / "docs" / "development" / f"paired-named-{size}-{name}.json"
    raw = path.read_bytes()
    return json.loads(raw, object_pairs_hook=unique_fields), sha(raw)


def records(size):
    raw, digest = load(size, "proposals")
    results, _ = load(size, "outcomes")
    verify_plan(raw, True)
    verify_inputs(raw, raw["observations"], True)
    if (results["format"] != "nexus-paired-named-outcomes-v1" or results["proposalsSha256"] != digest
            or raw["cohort"] != size or results["cohort"] != size):
        raise ValueError("unmatched_results")
    rows = []
    for trial, grade in zip(raw["rows"], results["rows"], strict=True):
        common = set(trial).intersection(grade) - {"score"}
        if common != {"arm", "task", "repeat", "execution"} or any(trial[k] != grade[k] for k in common):
            raise ValueError("unmatched_trial")
        rows.append({**trial, **grade})
    return raw, results, rows


class NamedRecords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cohorts = [records(size) for size in ("1.5b", "7b")]

    def test_matched_projections_and_inputs(self):
        (first, _, left), (second, _, right) = self.cohorts
        self.assertEqual(first["implementationSha256"], second["implementationSha256"])
        self.assertEqual(first["nexusBaseRevision"], second["nexusBaseRevision"])
        self.assertNotEqual(first["runtime"]["modelSha256"], second["runtime"]["modelSha256"])
        self.assertEqual(len({r["sessionId"] for r in left + right}), 32)
        for task, case in CASES.items():
            entry = first["observations"][task]
            self.assertEqual(stable(entry), stable(second["observations"][task]))
            self.assertEqual(entry["grammarSha256"], sha(grammar(case, True).encode()))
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

    def test_counts_usage_and_private_verification_claims(self):
        for raw, results, rows in self.cohorts:
            self.assertEqual(raw["measurement"], results["measurement"])
            self.assertEqual(results["summary"], edit_summary(rows))
            self.assertEqual(results["contracts"], contract_results(rows))
            self.assertEqual(results["responses"], format_results(rows))
            for row in rows:
                self.assertEqual(row["nativeSnapshot"]["file"], row["sessionId"] + ".sqlite")
                self.assertTrue(row["nativeUsageVerified"])
                self.assertTrue(row["checkoutClean"])
                self.assertEqual(row["totalTokens"], total_tokens(row))
                self.assertGreater(row["turnApiCalls"], 0)
                self.assertEqual(row["nativeMessagesVerified"], row["execution"] == "completed")
                if row["execution"] == "completed":
                    self.assertGreater(row["totalTokens"], 0)
                else:
                    self.assertEqual(row["execution"], "agent_error")
                    self.assertIn("repetition loop", row["error"])
                    self.assertIsNone(row["totalTokens"])
                    self.assertEqual(row["score"], "not_evaluated")
                    self.assertFalse({"checks", "formatValid", "patchSha256"}.intersection(row))

    def test_responses_and_patch_verdicts(self):
        for _, _, rows in self.cohorts:
            for row in rows:
                task = row["task"]
                self.assertEqual(row["callBinding"], "fixed" if task == "d3-quantile" else "alias")
                if row["execution"] != "completed":
                    continue
                case = CASES[task]
                parsed = parse(case, "named", row["answer"])
                for key in ("formatValid", "syntaxValid", "requiredCall"):
                    self.assertIs(row[key], parsed[key])
                if parsed["status"] != "proposed":
                    self.assertEqual(row["score"], parsed["status"])
                    self.assertIsNone(row["regressed"])
                    self.assertEqual(row["filesModified"], [])
                    self.assertFalse({"checks", "patchSha256", "upstream", "boundaries"}.intersection(row))
                    continue
                self.verify_patch(row, case)

    def verify_patch(self, row, case):
        self.assertEqual(row["filesModified"], [case["target"], case["caller"]])
        self.assertEqual(set(row["editedSha256"]), set(row["filesModified"]))
        self.assertFalse(row["outsideGrant"])
        for key, value in score_pair(row["checks"]).items():
            self.assertEqual(value, row[key])
        self.assertEqual(row["patchSha256"], row["upstream"]["patchSha256"])
        for role, name in zip(("provider", "caller"), case["tests"], strict=True):
            self.assertEqual(row["upstream"][role]["file"], name)
        extra = row["boundaries"]
        self.assertEqual(extra["status"], "complete")
        self.assertEqual(extra["scriptSha256"], sha((HERE / "named-boundaries.mjs").read_bytes()))
        for group in [*row["checks"].values(), extra, row["upstream"]["provider"], row["upstream"]["caller"]]:
            self.assertEqual(group["passed"] + len(group["failed"]), group["total"])

    def test_reference_limits_are_visible_outside_primary_grading(self):
        controls = self.cohorts[0][1]["controls"]
        self.assertEqual(controls, self.cohorts[1][1]["controls"])
        self.assertEqual(set(controls), set(CASES))
        totals = [0, 0, 0]
        broken = supplemental = upstream = 0
        for task, group in controls.items():
            self.assertEqual(group["original"]["acceptance"]["passed"], 0)
            self.assertEqual(group["callerOnly"]["acceptance"]["passed"], 0)
            self.assertEqual(score_pair(group["original"])["score"], "acceptance_failed")
            self.assertEqual(group["providerOnly"]["acceptance"]["failed"], [])
            self.assertEqual(group["providerOnly"]["regression"]["failed"], [])
            failures = group["providerOnly"]["caller"]["failed"]
            self.assertTrue(failures)
            broken += len(failures)
            ref = group["reference"]
            self.assertEqual(ref["score"], "pass")
            self.verify_patch(ref, CASES[task])
            self.assertEqual(ref["upstream"]["caller"]["failed"], [])
            self.assertEqual(ref["boundaries"]["failed"], ["none/mutating-predicate"] if task == "ramda-all" else [])
            supplemental += ref["boundaries"]["passed"]
            for role in ("provider", "caller"):
                self.assertEqual(group["originalUpstream"][role]["failed"], [])
                upstream += group["originalUpstream"][role]["passed"]
            for i, key in enumerate(("acceptance", "regression", "caller")):
                totals[i] += ref["checks"][key]["passed"]
        self.assertEqual(totals, [23, 29, 35])
        self.assertEqual((broken, supplemental, upstream), (19, 192, 68))


if __name__ == "__main__":
    unittest.main()
