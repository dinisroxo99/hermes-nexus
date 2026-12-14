"""Compare Compact with executable examples, both inside the verifiable Named question."""
import json
from dataclasses import dataclass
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


@dataclass(frozen=True)
class Study:
    name: str
    arms: tuple
    tokens: dict
    startup_polls: int = 150


EXAMPLES = Study("examples", ARMS, PREFIX_TOKENS)


def options(parser):
    parser.add_argument("--feedback", action="store_true", help="compare two single corrections of frozen proposals")
    parser.add_argument("--startup-check", action="store_true", help="separate 7B check for never-dispatched prompts")


def select(feedback, startup=False):
    require(not startup or feedback, "startup_check_requires_feedback")
    if feedback:
        import feedback_study
        if startup:
            return Study("feedback-startup", feedback_study.ARMS, feedback_study.PREFIX_TOKENS, 600)
        return Study("feedback", feedback_study.ARMS, feedback_study.PREFIX_TOKENS)
    return EXAMPLES


def bindings(study=EXAMPLES):
    digests = {key: sha(file.read_bytes()) for key, file in (
        ("manifestSha256", MANIFEST), ("acceptanceSha256", ORACLE), ("probesSha256", PROBES),
        ("protocolSha256", PROTOCOL), ("grammarTemplateSha256", GRAMMAR))}
    if study != EXAMPLES:
        from feedback_study import bindings as correction_bindings
        digests.update(correction_bindings())
        if study.name == "feedback-startup":
            from feedback_study import startup_bindings
            digests.update(startup_bindings(study.startup_polls))
    return digests


def tasks():
    data = json.loads(MANIFEST.read_bytes(), object_pairs_hook=unique_fields)
    cases = data["tasks"]
    require(data["version"] == 1 and [(c["id"], c["project"]) for c in cases] ==
            [("d3-leastindex", "d3-array"), ("ramda-mean", "ramda")], "unexpected_example_tasks")
    for case in cases:
        require(case["target"] != case["caller"] and
                [e["path"] for e in case["edits"]] == [case["target"], case["caller"]], "invalid_grant")
    return {case["id"]: case for case in cases}


def schedule(size, cases, study=EXAMPLES):
    rows = []
    for index, (task, case) in enumerate(cases.items()):
        for arm in (study.arms if index == 0 else study.arms[::-1]):
            session = f"{study.name}-{size.replace('.', 'p')}-{task}-{arm}"
            rows.append(dict(project=case["project"], revision=case["revision"], task=task, arm=arm,
                             repeat=1, sessionId=session, execution="pending", score="not_evaluated"))
    if study.name == "feedback-startup":
        from feedback_study import unstarted
        return unstarted(size, rows)
    return rows


def visible(work, case):
    job = dict(task=case["id"], directory=str(work), examples=case["declared"])
    cmd = ["node", "--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96", str(PROBES)]
    return json.loads(run_command(cmd, work, environment(), json.dumps(job)))


def pair(observation, arm, startup_polls=150):
    return PairInput(observation["sourceSha256"], observation["prefixes"][arm],
                     named=True, inline=True, startup_polls=startup_polls)


def project_inputs(observation, case, sources):
    inputs = {}
    for arm in observation["prefixes"]:
        request = pair(observation, arm)
        evidence = request.extra.encode()
        inputs[arm] = dict(promptSha256=sha(request.question(case, sources).encode()),
                           grammarSha256=observation["grammarSha256"],
                           evidenceSha256=sha(evidence), evidenceBytes=len(evidence))
    return inputs


def prepare(projects, case, study=EXAMPLES):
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
        observation["inputs"] = project_inputs(observation, case, sources)
        verify_checkout(work, case["revision"])
        if study != EXAMPLES:
            from feedback_study import rebuild
            observation.update(rebuild(work, case, observation))
            observation["inputs"] = project_inputs(observation, case, sources)
            if study.name == "feedback-startup":
                from feedback_study import verify_original
                verify_original(case["id"], observation)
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
    study = select(args.feedback, args.startup_check)
    report["runtime"] = {**runtime(args, MODELS[size][1]), **constraints()}
    if report["runtime"] != expected_runtime(size):
        raise RuntimeError(report["runtime"].get("reason", "unexpected_example_runtime"))
    with tempfile.TemporaryDirectory(prefix="examples-controls-") as tmp:
        output = Path(tmp)
        (output / "references").mkdir()
        evaluator = ExampleEvaluator(SimpleNamespace(projects=args.projects, output=output, sessions=None, tools=None))
        for task, case in cases.items():
            report["observations"][task] = prepare(args.projects, case, study)
            evaluator.controls(case)
    for row in report["rows"]:
        observation = report["observations"][row["task"]]
        arm = row["arm"]
        row.update(observation["inputs"][arm], evidenceTokens=token_count(args, observation["prefixes"][arm]))
        require(row["evidenceTokens"] == study.tokens[row["task"]][arm], "changed_example_tokens")


def collect(args):
    cases = tasks()
    study = select(args.feedback, args.startup_check)
    report = {"format": f"nexus-{study.name}-proposals-v1", "cohort": args.model_size, **bindings(study),
              "rows": schedule(args.model_size, cases, study),
              "nexusBaseRevision": git(["rev-parse", "HEAD"], HERE), "implementationSha256": implementation_digest(),
              "observations": {}, "runtime": {"status": "pending"}}

    def request(row):
        return pair(report["observations"][row["task"]], row["arm"], study.startup_polls)

    return run_trials(args, report, cases, study.arms, preflight, request)


if __name__ == "__main__":
    raise SystemExit(collect(parse_args(__doc__, options=options)))
