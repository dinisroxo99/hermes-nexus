"""Verify the public primary and supplemental rotations. Only a private replay verifies SQLite."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts/benchmarks"))

from calibration_sessions import ONCE_ARMS, tasks
from calibration_summary import compare_once, once_pairs, summarize
from cross_patches import score_pair
from cross_study import grammar
from grade_calibration import verify_inputs, verify_schedule
from pair_evaluation import parse
from paired_hermes import sha
from paired_repository_cases import unique_fields
from repository_report import total_tokens


def read(panel, size, kind):
    path = ROOT / "docs" / "development" / f"paired-{panel}-{size}-{kind}.json"
    raw = path.read_bytes()
    return json.loads(raw, object_pairs_hook=unique_fields), sha(raw)


def records(size, check):
    panel = "once-check" if check else "once"
    raw, digest = read(panel, size, "proposals")
    grades, _ = read(panel, size, "outcomes")
    verify_schedule(raw, not check, check)
    verify_inputs(raw, raw["observations"])
    if (grades["proposalsSha256"] != digest or grades["cohort"] != size or raw["cohort"] != size
            or grades["format"] != f"nexus-{panel}-outcomes-v1"):
        raise ValueError("unmatched_rotation")
    return raw, grades


class OnceRecords(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.panels = {flag: [records(size, flag) for size in ("1.5b", "7b")] for flag in (False, True)}

    def test_isolated_models_and_prompts_with_reconstructed_grammars(self):
        ids = set()
        for check, pairs in self.panels.items():
            first, second = [p for p, _ in pairs]
            self.assertEqual(first["observations"], second["observations"])
            self.assertNotEqual(first["runtime"]["modelSha256"], second["runtime"]["modelSha256"])
            for key in ("implementationSha256", "nexusBaseRevision"):
                self.assertEqual(first[key], second[key])
            for raw, _ in pairs:
                ids.update(r["sessionId"] for r in raw["rows"])
                with self.assertRaises(ValueError):
                    verify_schedule(raw, check, not check)
                for case in tasks(not check):
                    obs = raw["observations"][case["id"]]
                    self.assertEqual(set(obs["sourceSha256"]), {case["target"], case["caller"]})
                    for arm in ONCE_ARMS:
                        item = obs["inputs"][arm]
                        self.assertEqual(item["grammarSha256"], sha(grammar(case, True, arm == "once").encode()))
                        self.assertEqual(item["promptSha256"], obs["inputs"]["named"]["promptSha256"])
                        self.assertEqual((item["evidenceTokens"], item["evidenceSha256"]), (0, sha(b"")))
                    if check:
                        prior = read("format", raw["cohort"], "proposals")[0]["observations"][case["id"]]
                        self.assertEqual(obs["sourceSha256"], prior["sourceSha256"])
                        self.assertEqual(obs["inputs"]["named"], prior["inputs"]["named"])
        self.assertEqual(len(ids), 16)

    def test_call_grants_execution_and_outcomes(self):
        for check, pairs in self.panels.items():
            cases = {c["id"]: c for c in tasks(not check)}
            for raw, grades in pairs:
                for r, g in zip(raw["rows"], grades["rows"], strict=True):
                    for key in ("sessionId", "arm", "task", "execution"):
                        self.assertEqual(r[key], g[key])
                    self.assertTrue(r["checkoutClean"])
                    self.assertEqual(r["nativeSnapshot"]["file"], g["sessionId"] + ".sqlite")
                    self.assertTrue(g["nativeUsageVerified"])
                    self.assertEqual(g["totalTokens"], total_tokens(r))
                    self.assertEqual(g["nativeMessagesVerified"], r["execution"] == "completed")
                    if r["execution"] != "completed":
                        self.assertEqual(r["execution"], "agent_error")
                        self.assertIn("repetition loop", r["error"])
                        self.assertIsNone(g["totalTokens"])
                        self.assertEqual(g["score"], "not_evaluated")
                        self.assertFalse({"requiredCall", "checks", "patchSha256"}.intersection(g))
                        continue
                    case = cases[r["task"]]
                    parsed = parse(case, r["arm"], r["answer"])
                    for key in ("formatValid", "syntaxValid", "requiredCall"):
                        self.assertIs(parsed[key], g[key])
                    if r["arm"] == "once":
                        self.assertIs(g["requiredCall"], True)
                    if parsed["status"] == "proposed":
                        self.verify_patch(case, g)
                    else:
                        self.assertEqual(g["score"], parsed["status"])
                        self.assertEqual(g["filesModified"], [])
                        self.assertFalse({"checks", "patchSha256", "upstream"}.intersection(g))

    def verify_patch(self, case, grade):
        self.assertFalse(grade["outsideGrant"])
        self.assertEqual(grade["filesModified"], [case["target"], case["caller"]])
        self.assertEqual(set(grade["editedSha256"]), set(grade["filesModified"]))
        self.assertEqual(grade["patchSha256"], grade["upstream"]["patchSha256"])
        checks = grade["checks"]
        self.assertEqual(set(checks), {"acceptance", "regression", "caller", "invocation"})
        for key, value in score_pair(checks).items():
            self.assertEqual(grade[key], value)
        for group in [*checks.values(), grade["upstream"]["provider"], grade["upstream"]["caller"]]:
            self.assertEqual(group["passed"] + len(group["failed"]), group["total"])
        self.assertEqual(checks["invocation"]["failed"], [])

    def test_control_sensitivity_and_paired_measurements(self):
        for check, pairs in self.panels.items():
            self.assertEqual(pairs[0][1]["controls"], pairs[1][1]["controls"])
            for raw, result in pairs:
                self.assertEqual(result["summary"], summarize(result["rows"], ONCE_ARMS))
                self.assertEqual(result["onceMinusNamed"], once_pairs(result["rows"]))
                self.assertEqual(result["complete"], raw["measurement"]["status"] == "complete")
                total = calls = broken = 0
                for c in tasks(not check):
                    controls = result["controls"][c["id"]]
                    for key in ("original", "callerOnly"):
                        self.assertEqual(controls[key]["acceptance"]["passed"], 0)
                    self.assertEqual(score_pair(controls["original"])["score"], "acceptance_failed")
                    provider = controls["providerOnly"]
                    self.assertEqual(provider["acceptance"]["failed"] + provider["regression"]["failed"], [])
                    self.assertTrue(provider["caller"]["failed"])
                    broken += len(provider["caller"]["failed"])
                    ref = controls["reference"]
                    self.verify_patch(c, ref)
                    self.assertEqual(ref["score"], "pass")
                    self.assertEqual(ref["upstream"]["caller"]["failed"], [])
                    total += sum(group["passed"] for group in ref["checks"].values())
                    calls += ref["checks"]["invocation"]["total"]
                self.assertEqual((total, calls, broken), (46, 8, 4) if check else (59, 10, 8))

    def test_supplement_cannot_fill_missing_predeclared_pairs(self):
        for pairs in self.panels.values():
            self.assertEqual(compare_once([r for _, r in pairs]), {"selection": "incomplete"})


if __name__ == "__main__":
    unittest.main()
