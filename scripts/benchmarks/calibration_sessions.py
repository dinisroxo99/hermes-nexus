"""Compare two answer formats or caller grammars in isolated Hermes sessions."""
import json
from pathlib import Path
import tempfile

from cross_sessions import PairInput, execute_pair, expected_runtime, parse_args
from cross_study import grammar, prompt, read_pair
from edit_study import GRAMMAR, MODELS
from paired_hermes import HERE, git, save, sha
from paired_repositories import FAILURES, describe_failure, implementation_digest, runtime
from paired_repository_cases import checkout, unique_fields, verify_checkout
from repository_report import measurement

CASES = HERE / "calibration-cases.json"
ORACLE = HERE / "calibration-acceptance.mjs"
PROTOCOL = HERE.parents[1] / "docs/development/paired-format-protocol.md"
ARMS = ("lines", "named")
FORMAT = "nexus-calibration-proposals-v1"
ONCE_ARMS = ("named", "once")
ONCE_FORMAT = "nexus-once-proposals-v1"
ONCE_ORACLE = HERE / "once-acceptance.mjs"
ONCE_CASES = HERE / "once-cases.json"
ONCE_PROTOCOL = PROTOCOL.with_name("paired-once-protocol.md")
CHECK_FORMAT = "nexus-once-check-proposals-v1"
CHECK_ORACLE = HERE / "once-check.mjs"
CHECK_PROTOCOL = PROTOCOL.with_name("paired-once-check-protocol.md")


def options(parser):
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--once", action="store_true", help="compare Named with Once on new tasks")
    group.add_argument("--once-check", action="store_true", help="compare Named with Once on prior development tasks")


def study_format(once, check):
    return CHECK_FORMAT if check else ONCE_FORMAT if once else FORMAT


def bindings(once=False, check=False):
    if check:
        return {key: sha(file.read_bytes()) for key, file in (
            ("manifestSha256", CASES), ("acceptanceSha256", ORACLE), ("invocationSha256", CHECK_ORACLE),
            ("protocolSha256", CHECK_PROTOCOL), ("grammarTemplateSha256", GRAMMAR))}
    return {key: sha(file.read_bytes()) for key, file in (
        ("manifestSha256", ONCE_CASES if once else CASES), ("acceptanceSha256", ONCE_ORACLE if once else ORACLE),
        ("protocolSha256", ONCE_PROTOCOL if once else PROTOCOL), ("grammarTemplateSha256", GRAMMAR))}


def tasks(once=False):
    data = json.loads((ONCE_CASES if once else CASES).read_bytes(), object_pairs_hook=unique_fields)
    pairs = [(task["id"], task["project"]) for task in data["tasks"]]
    expected = ([("d3-deviation", "d3-array"), ("ramda-filter", "ramda")] if once else
                [("d3-transpose", "d3-array"), ("ramda-isnil", "ramda")])
    if data["version"] != 1 or pairs != expected:
        raise ValueError("unexpected_calibration_tasks")
    for case in data["tasks"]:
        if case["caller"] == case["target"] or [e["path"] for e in case["edits"]] != [case["target"], case["caller"]]:
            raise ValueError("invalid_grant")
    return data["tasks"]


def schedule(size, once=False, check=False):
    rows = []
    arms = ONCE_ARMS if once or check else ARMS
    prefix = "check" if check else "call" if once else "cal"
    for index, case in enumerate(tasks(once)):
        for arm in (arms if index == 0 else arms[::-1]):
            session = f"{prefix}-{size.replace('.', 'p')}-{case['id']}-{arm}"
            rows.append(dict(project=case["project"], revision=case["revision"], task=case["id"], arm=arm,
                             repeat=1, sessionId=session, execution="pending", score="not_evaluated"))
    return rows


def prepare(root, case, once=False):
    with tempfile.TemporaryDirectory(prefix="calibration-input-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(root / case["project"], work, case["revision"])
        sources = read_pair(work, case)
        verify_checkout(work, case["revision"])
    hashes = {path: sha(text.encode()) for path, text in sources.items()}
    projected = {}
    for arm in (ONCE_ARMS if once else ARMS):
        named = arm != "lines"
        projected[arm] = dict(promptSha256=sha(prompt(case, sources, named).encode()),
                              grammarSha256=sha(grammar(case, named, arm == "once").encode()),
                              evidenceSha256=sha(b""), evidenceTokens=0, evidenceBytes=0)
    return {"sourceSha256": hashes, "inputs": projected}


def calibration_runtime(size):
    settings = expected_runtime(size)
    del settings["tokenizerSha256"]
    return dict(settings, evidenceTokenLimit=0)


def persist(report, path, arms):
    report["measurement"] = measurement(report["rows"], arms)
    save(report, path / "proposals.json")


def preflight(args, report, cases):
    size = args.model_size
    settings = runtime(args, MODELS[size][1])
    settings.update(tools=[], grammarTemplateSha256=report["grammarTemplateSha256"], evidenceTokenLimit=0)
    report["runtime"] = settings
    if settings != calibration_runtime(size):
        raise RuntimeError(settings.get("reason", "unexpected_calibration_runtime"))
    for task, case in cases.items():
        report["observations"][task] = prepare(args.projects, case, args.once or args.once_check)
    for row in report["rows"]:
        row.update(report["observations"][row["task"]]["inputs"][row["arm"]])


def collect(args):
    once, check = args.once, args.once_check
    cases = {case["id"]: case for case in tasks(args.once)}
    report = {"format": study_format(once, check), "cohort": args.model_size,
              **bindings(once, check), "rows": schedule(args.model_size, once, check),
              "nexusBaseRevision": git(["rev-parse", "HEAD"], HERE), "implementationSha256": implementation_digest(),
              "observations": {}, "runtime": {"status": "pending"}}

    def request(row):
        hashes = report["observations"][row["task"]]["sourceSha256"]
        return PairInput(hashes, extra=None, named=row["arm"] != "lines", once=row["arm"] == "once")

    return run_trials(args, report, cases, ONCE_ARMS if once or check else ARMS, preflight, request)


def run_trials(args, report, cases, arms, setup, request):
    """Persist the entire schedule before setup and preserve interrupted attempts."""
    persist(report, args.output, arms)
    try:
        setup(args, report, cases)
    except FAILURES as error:
        for row in report["rows"]:
            row.update(execution="unavailable", error=describe_failure(error))
        persist(report, args.output, arms)
        return 2
    for row in report["rows"]:
        row["execution"] = "running"
        persist(report, args.output, arms)
        try:
            execute_pair(args, row, cases[row["task"]], request(row))
        except FAILURES as error:
            row.update(execution="trial_error", error=describe_failure(error))
        persist(report, args.output, arms)
        print(row["task"], row["arm"], row["execution"], flush=True)
    return 0 if report["measurement"]["status"] == "complete" else 2


if __name__ == "__main__":
    raise SystemExit(collect(parse_args(__doc__, options=options)))
