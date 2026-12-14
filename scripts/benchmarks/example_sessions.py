"""Compare Compact with executable examples, both inside the verifiable Named question."""
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace

from calibration_sessions import run_trials
from cross_sessions import PairInput, constraints, expected_runtime, parse_args
from cross_study import observe, read_pair, token_count
from edit_patches import environment
from edit_study import GRAMMAR, MODELS
from grade_cross import stable
from grade_edits import require
from pair_evaluation import PairEvaluator
from paired_hermes import HERE, git, run_command, sha
from paired_repositories import FAILURES, implementation_digest, runtime
from paired_repository_cases import checkout, unique_fields, verify_checkout

ARMS = ("compact", "examples")
FORMAT = "nexus-examples-proposals-v1"
MANIFEST = HERE / "example-cases.json"
ORACLE = HERE / "example-acceptance.mjs"
PROBES = HERE / "example-probes.mjs"
PROTOCOL = HERE.parents[1] / "docs/development/paired-examples-protocol.md"
REFERENCES = {"d3-leastindex": "min < 0 ? null : min\nresult ?? -1",
              "ramda-mean": "total / size / 1024\nresult * 1024"}
# The two pinned GGUF tokenizers agreed during preflight. Recount on every collection.
PREFIX_TOKENS = {"d3-leastindex": {"compact": 16, "examples": 55},
                 "ramda-mean": {"compact": 15, "examples": 72}}


def bindings():
    return {key: sha(file.read_bytes()) for key, file in (
        ("manifestSha256", MANIFEST), ("acceptanceSha256", ORACLE), ("probesSha256", PROBES),
        ("protocolSha256", PROTOCOL), ("grammarTemplateSha256", GRAMMAR))}


def tasks():
    data = json.loads(MANIFEST.read_bytes(), object_pairs_hook=unique_fields)
    cases = data["tasks"]
    require(data["version"] == 1 and [(c["id"], c["project"]) for c in cases] ==
            [("d3-leastindex", "d3-array"), ("ramda-mean", "ramda")], "unexpected_example_tasks")
    for case in cases:
        require(case["target"] != case["caller"] and
                [e["path"] for e in case["edits"]] == [case["target"], case["caller"]], "invalid_grant")
    return {case["id"]: case for case in cases}


def schedule(size, cases):
    rows = []
    for index, (task, case) in enumerate(cases.items()):
        for arm in (ARMS if index == 0 else ARMS[::-1]):
            session = f"examples-{size.replace('.', 'p')}-{task}-{arm}"
            rows.append(dict(project=case["project"], revision=case["revision"], task=task, arm=arm,
                             repeat=1, sessionId=session, execution="pending", score="not_evaluated"))
    return rows


def visible(work, case):
    job = dict(task=case["id"], directory=str(work), examples=case["declared"])
    cmd = ["node", "--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96", str(PROBES)]
    return json.loads(run_command(cmd, work, environment(), json.dumps(job)))


def pair(observation, arm):
    return PairInput(observation["sourceSha256"], observation["prefixes"][arm], named=True, inline=True)


def prepare(projects, case):
    project = dict(id=case["project"], revision=case["revision"], cases=[case])
    with tempfile.TemporaryDirectory(prefix="examples-input-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(projects / project["id"], work, case["revision"])
        observation = stable(observe(work, project, named=True)[case["id"]])
        case["sourceSha256"] = observation["sourceSha256"]
        brief = observation["brief"]
        case["declared"] = brief["examples"]
        result = visible(work, case)
        before = result["observed"]
        require(before["before"] and not before["after"] and all(before["preserved"]), "bad_visible_original")
        observation["original"] = before
        compact = brief["compact"] + "\n"
        observation["prefixes"] = {"compact": compact, "examples": compact + result["text"] + "\n"}
        sources = read_pair(work, case)
        observation["inputs"] = {}
        for arm in ARMS:
            request = pair(observation, arm)
            evidence = request.extra.encode()
            observation["inputs"][arm] = dict(promptSha256=sha(request.question(case, sources).encode()),
                                               grammarSha256=observation["grammarSha256"],
                                               evidenceSha256=sha(evidence), evidenceBytes=len(evidence))
        verify_checkout(work, case["revision"])
        return observation


class ExampleEvaluator(PairEvaluator):
    def __init__(self, args):
        super().__init__(args, ORACLE, REFERENCES)

    def proposal(self, case, arm, answer):
        return super().proposal(case, "named", answer)

    def diagnostics(self, work, case):
        try:
            return {"visible": visible(work, case)["observed"]}
        except (*FAILURES, KeyError, TypeError) as error:
            return {"visible": None, "visibleError": type(error).__name__}

    def controls(self, case):
        results = super().controls(case)
        after = results["reference"]["visible"]
        require(after and not after["before"] and after["after"] and all(after["preserved"]), "bad_visible_reference")
        return results


def preflight(args, report, cases):
    size = args.model_size
    report["runtime"] = {**runtime(args, MODELS[size][1]), **constraints()}
    if report["runtime"] != expected_runtime(size):
        raise RuntimeError(report["runtime"].get("reason", "unexpected_example_runtime"))
    with tempfile.TemporaryDirectory(prefix="examples-controls-") as tmp:
        output = Path(tmp)
        (output / "references").mkdir()
        evaluator = ExampleEvaluator(SimpleNamespace(projects=args.projects, output=output, sessions=None, tools=None))
        for task, case in cases.items():
            report["observations"][task] = prepare(args.projects, case)
            evaluator.controls(case)
    for row in report["rows"]:
        observation = report["observations"][row["task"]]
        arm = row["arm"]
        row.update(observation["inputs"][arm], evidenceTokens=token_count(args, observation["prefixes"][arm]))
        require(row["evidenceTokens"] == PREFIX_TOKENS[row["task"]][arm], "changed_example_tokens")


def collect(args):
    cases = tasks()
    report = {"format": FORMAT, "cohort": args.model_size, **bindings(), "rows": schedule(args.model_size, cases),
              "nexusBaseRevision": git(["rev-parse", "HEAD"], HERE), "implementationSha256": implementation_digest(),
              "observations": {}, "runtime": {"status": "pending"}}

    def request(row):
        return pair(report["observations"][row["task"]], row["arm"])

    return run_trials(args, report, cases, ARMS, preflight, request)


if __name__ == "__main__":
    raise SystemExit(collect(parse_args(__doc__)))
