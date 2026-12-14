"""Collect paired two-expression proposals in isolated, read-only Hermes sessions."""
import argparse
from dataclasses import dataclass
from pathlib import Path
import tempfile
import time

from cross_study import BUDGET, FORMAT, NAMED_FORMAT, TOKENIZER_SHA, bindings, evidence, grammar, prepare, projects
from cross_study import prompt, read_pair, token_count
from edit_sessions import STRATEGIES
from edit_study import MODELS
from paired_hermes import HERE, git, invoke_worker, local_server, retain_native_snapshot, save, sha
from paired_repositories import ENGINE_SHA, FAILURES, describe_failure, implementation_digest, plan, runtime, runtime_settings
from paired_repository_cases import checkout, verify_checkout
from repository_report import measurement, total_tokens


def constraints():
    return dict(tools=[], tokenizerSha256=TOKENIZER_SHA, evidenceTokenLimit=BUDGET,
                grammarTemplateSha256=bindings()["grammarTemplateSha256"])


def expected_runtime(size):
    model, digest = MODELS[size]
    return {**runtime_settings(model, 6), **constraints(), "status": "ready",
            "modelSha256": digest, "engineSha256": ENGINE_SHA}


def inputs(size, row, observation, named=False):
    text = (evidence(row["arm"], observation) or "").encode()
    prefix = "named-" + size.replace(".", "p") if named else "cross-" + size.replace(".", "")
    session = f"{prefix}-{row['repeat']}-{row['task']}-{row['arm']}"
    return dict(sessionId=session, promptSha256=observation["promptSha256"],
                grammarSha256=observation["grammarSha256"], evidenceSha256=sha(text), evidenceBytes=len(text))


@dataclass(frozen=True)
class PairInput:
    hashes: dict
    extra: str | None
    named: bool = False
    once: bool = False
    inline: bool = False
    startup_polls: int = 150

    def question(self, case, sources):
        body = prompt(case, sources, self.named)
        return self.extra + body if self.inline and self.extra else body


def run_session(args, row, case, observation):
    pair = PairInput(observation["sourceSha256"], evidence(row["arm"], observation), args.named)
    execute_pair(args, row, case, pair)


def execute_pair(args, row, case, pair):
    with tempfile.TemporaryDirectory(prefix="cross-trial-") as tmp:
        folder = Path(tmp)
        work = folder / "workspace"
        checkout(args.projects / row["project"], work, row["revision"])
        sources = read_pair(work, case)
        question = pair.question(case, sources)
        rules = grammar(case, pair.named, pair.once)
        hashes = {path: sha(text.encode()) for path, text in sources.items()}
        if (hashes != pair.hashes or sha(question.encode()) != row["promptSha256"]
                or sha(rules.encode()) != row["grammarSha256"] or sha((pair.extra or "").encode()) != row["evidenceSha256"]):
            raise RuntimeError("cross_inputs_changed")
        home = folder / "session"
        session = row["sessionId"]
        started = time.monotonic()
        with local_server(args, folder, rules, startup_polls=pair.startup_polls) as (endpoint, version):
            if pair.startup_polls != 150:
                row["startupSeconds"] = round(time.monotonic() - started, 3)
            row["engineVersion"] = version
            job = {"endpoint": endpoint, "sessionId": session, "prompt": question,
                   "evidence": None if pair.inline else pair.extra, "readableFiles": {}, "disableTools": True}
            result = invoke_worker(args, work, home, job)
        row.update(result)
        row["totalTokens"] = total_tokens(result)
        row["checkoutClean"] = False
        verify_checkout(work, row["revision"])
        row["checkoutClean"] = True
        if args.retain_sessions and (result.get("usage") or {}).get("status") == "present":
            try:
                row["nativeSnapshot"] = retain_native_snapshot(args.output / "sessions", home / "benchmark.sqlite", session)
            except OSError:
                row["nativeSnapshot"] = {"status": "unavailable", "reason": "snapshot_retention_failed"}


def persist(report, path):
    report["measurement"] = measurement(report["rows"], STRATEGIES)
    save(report, path / "proposals.json")


def preflight(args, report, corpus):
    size = args.model_size
    settings = runtime(args, MODELS[size][1])
    report["runtime"] = {**settings, **constraints()}
    if report["runtime"] != expected_runtime(size):
        raise RuntimeError(settings.get("reason", "unexpected_cross_runtime"))
    for project in corpus:
        report["observations"].update(prepare(args.projects, project, args.named))
    for row in report["rows"]:
        observation = report["observations"][row["task"]]
        tokens = token_count(args, evidence(row["arm"], observation))
        row.update(inputs(size, row, observation, args.named), evidenceTokens=tokens)


def collect(args):
    corpus = projects(args.named)
    cases = {c["id"]: c for p in corpus for c in p["cases"]}
    report = {"format": NAMED_FORMAT if args.named else FORMAT, "cohort": args.model_size, **bindings(args.named),
              "nexusBaseRevision": git(["rev-parse", "HEAD"], HERE),
              "implementationSha256": implementation_digest(), "rows": plan(corpus, 1, True),
              "observations": {}, "runtime": {"status": "pending"}}
    persist(report, args.output)
    try:
        preflight(args, report, corpus)
    except FAILURES as error:
        for row in report["rows"]:
            row.update(execution="unavailable", error=describe_failure(error))
        persist(report, args.output)
        return 2
    for row in report["rows"]:
        row["execution"] = "running"
        persist(report, args.output)
        try:
            run_session(args, row, cases[row["task"]], report["observations"][row["task"]])
        except FAILURES as error:
            row.update(execution="trial_error", error=describe_failure(error))
        persist(report, args.output)
        print(row["task"], row["arm"], row["execution"], flush=True)
    return 0 if report["measurement"]["status"] == "complete" else 2


def parse_args(description, allow_named=False, options=None):
    parser = argparse.ArgumentParser(description=description)
    if allow_named:
        parser.add_argument("--named", action="store_true", help="use the held-out tasks and calibrated reply format")
    if options:
        options(parser)
    parser.add_argument("--model-size", required=True, choices=MODELS)
    parser.add_argument("--retain-sessions", action="store_true")
    for name in ("projects", "output", "hermes", "python", "llama-server", "gguf"):
        parser.add_argument("--" + name, required=True, type=Path)
    args = parser.parse_args()
    args.model, args.threads = MODELS[args.model_size][0], 6
    args.projects = args.projects.resolve()
    try:
        args.output.mkdir(mode=0o700)
        if args.retain_sessions:
            (args.output / "sessions").mkdir(mode=0o700)
    except OSError:
        raise SystemExit("--output must be a new directory under a writable parent")
    return args


def main():
    return collect(parse_args(__doc__, allow_named=True))


if __name__ == "__main__":
    raise SystemExit(main())
