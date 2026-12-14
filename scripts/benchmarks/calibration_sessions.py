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


def bindings(once=False):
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


def schedule(size, once=False):
    rows = []
    arms = ONCE_ARMS if once else ARMS
    prefix = "call" if once else "cal"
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


def persist(report, path):
    arms = ONCE_ARMS if report["format"] == ONCE_FORMAT else ARMS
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
        report["observations"][task] = prepare(args.projects, case, args.once)
    for row in report["rows"]:
        row.update(report["observations"][row["task"]]["inputs"][row["arm"]])


def collect(args):
    cases = {case["id"]: case for case in tasks(args.once)}
    report = {"format": ONCE_FORMAT if args.once else FORMAT, "cohort": args.model_size,
              **bindings(args.once), "rows": schedule(args.model_size, args.once),
              "nexusBaseRevision": git(["rev-parse", "HEAD"], HERE), "implementationSha256": implementation_digest(),
              "observations": {}, "runtime": {"status": "pending"}}
    persist(report, args.output)
    try:
        preflight(args, report, cases)
    except FAILURES as error:
        for row in report["rows"]:
            row.update(execution="unavailable", error=describe_failure(error))
        persist(report, args.output)
        return 2
    for row in report["rows"]:
        row["execution"] = "running"
        persist(report, args.output)
        try:
            task = row["task"]
            hashes = report["observations"][task]["sourceSha256"]
            pair = PairInput(hashes, extra=None, named=row["arm"] != "lines", once=row["arm"] == "once")
            execute_pair(args, row, cases[task], pair)
        except FAILURES as error:
            row.update(execution="trial_error", error=describe_failure(error))
        persist(report, args.output)
        print(row["task"], row["arm"], row["execution"], flush=True)
    return 0 if report["measurement"]["status"] == "complete" else 2


if __name__ == "__main__":
    raise SystemExit(collect(parse_args(__doc__)))
