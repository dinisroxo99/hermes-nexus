"""Collect paired Hermes expression proposals against two independent, pinned Git projects."""
import argparse
import json
from pathlib import Path
import tempfile

from paired_hermes import HERE, evidence_turn, git, invoke_worker, local_server, retain_native_snapshot, save, sha
from paired_repositories import FAILURES, describe_failure, implementation_digest, plan, runtime, unavailable_reason
from paired_repository_cases import checkout, prepare_evidence, tracked_sources, verify_checkout
from paired_worker import read_repository_file
from repository_report import ARMS, measurement, total_tokens
from edit_study import BEHAVIOR_FORMAT, BEHAVIOR_IDS, BEHAVIOR_MANIFEST, EDIT_FORMAT, GRAMMAR, MANIFEST, MODELS
from edit_study import ORACLE, PROTOCOL, constrained_settings, contract_digests, replacement_span, session_prefix

STRATEGIES = (*ARMS, "adaptive")


def expression_grammar(case):
    variables = " | ".join(json.dumps(name) for name in case["names"])
    return GRAMMAR.read_text(encoding="utf-8").replace("ALLOWED_NAMES", variables)


def corpus(behavior=False):
    manifest = json.loads((BEHAVIOR_MANIFEST if behavior else MANIFEST).read_bytes())
    projects = manifest["projects"]
    if manifest["version"] != 1 or [p["id"] for p in projects] != ["d3-array", "ramda"]:
        raise ValueError("unexpected_edit_projects")
    ids = [c["id"] for p in projects for c in p["cases"]]
    expected = BEHAVIOR_IDS if behavior else ("d3-range", "d3-ascending", "ramda-mathmod", "ramda-default")
    if tuple(ids) != expected:
        raise ValueError("unexpected_edit_tasks")
    if behavior and any(c["kind"] != "behavior" for p in projects for c in p["cases"]):
        raise ValueError("unexpected_behavior_evidence")
    return projects


def prompt(case, source):
    replacement_span(case, source)
    span = "return expression" if case["id"] in BEHAVIOR_IDS else "expression"
    return (f"Edit {case['target']}. {case['request']}\n"
            f"Current implementation:\n{source.strip()}\n"
            f"Replace exactly this {span}: {case['anchor']}\n"
            f"Use only {', '.join(case['names'])}, null, undefined, booleans, numbers, the empty string, "
            "parentheses, arithmetic, comparisons, logical and ternary operators. No function calls. "
            "Reply only with the replacement JavaScript expression. No return keyword, explanation or Markdown.")


def source_bytes(work, case):
    target = case["target"]
    names = tracked_sources(work)
    if target not in names:
        raise ValueError("unbound_edit_target")
    return read_repository_file(work, work / target, names[target]), {target: names[target]}


def projection(arm, observation):
    if arm not in STRATEGIES:
        raise ValueError("unknown_strategy")
    if arm == "adaptive":
        return observation["adaptive"]["text"]
    return evidence_turn(arm, observation["evidence"])


def prepare_project(root, project):
    with tempfile.TemporaryDirectory(prefix="edit-input-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(root / project["id"], work, project["revision"])
        observations = prepare_evidence(work, project, True)
        for case in project["cases"]:
            item = observations[case["id"]]
            source, _ = source_bytes(work, case)
            item.update(sourceSha256=sha(source.encode()), promptSha256=sha(prompt(case, source).encode()))
            if item.get("error") or not item["coverage"]["targetObserved"]:
                item["error"] = item.get("error", "target_unavailable")
            elif item["evidence"]["finding"] == "not_evaluated":
                item["standardError"] = "not_evaluated"
        return observations


def run_session(args, row, case, observation):
    with tempfile.TemporaryDirectory(prefix="edit-trial-") as tmp:
        folder = Path(tmp)
        work = folder / "workspace"
        checkout(args.projects / row["project"], work, row["revision"])
        source, files = source_bytes(work, case)
        question = prompt(case, source)
        if sha(question.encode()) != observation["promptSha256"] or sha(source.encode()) != observation["sourceSha256"]:
            raise RuntimeError("edit_source_changed")
        evidence = projection(row["arm"], observation)
        prefix = session_prefix(args.behavior_model, args.constrained)
        session = f"{prefix}-{row['repeat']}-{row['task']}-{row['arm']}"
        row.update(sessionId=session, promptSha256=sha(question.encode()), evidenceSha256=sha((evidence or "").encode()),
                   evidenceBytes=len((evidence or "").encode()))
        home = folder / "session"
        grammar = expression_grammar(case) if args.constrained else None
        if grammar:
            row["grammarSha256"] = sha(grammar.encode())
        with local_server(args, folder, grammar) as (endpoint, version):
            row["engineVersion"] = version
            job = {"endpoint": endpoint, "sessionId": session, "prompt": question,
                   "evidence": evidence, "readableFiles": files, "disableTools": args.constrained}
            result = invoke_worker(args, work, home, job)
        row.update(result)
        row["totalTokens"] = total_tokens(result)
        try:
            verify_checkout(work, row["revision"])
        except RuntimeError:
            row["checkoutClean"] = False
            raise
        row["checkoutClean"] = True
        if args.retain_sessions and (result.get("usage") or {}).get("status") == "present":
            try:
                row["nativeSnapshot"] = retain_native_snapshot(args.output / "sessions", home / "benchmark.sqlite", session)
            except OSError:
                row["nativeSnapshot"] = {"status": "unavailable", "reason": "snapshot_retention_failed"}


def persist(report, path):
    report["measurement"] = measurement(report["rows"], STRATEGIES)
    save(report, path / "proposals.json")


def collect(args):
    model = args.behavior_model
    projects = corpus(bool(model))
    cases = {c["id"]: c for p in projects for c in p["cases"]}
    report = {"format": BEHAVIOR_FORMAT if model else EDIT_FORMAT, **contract_digests(bool(model)),
              "nexusBaseRevision": git(["rev-parse", "HEAD"], HERE),
              "implementationSha256": implementation_digest(), "rows": plan(projects, args.repeats, True),
              "observations": {}, "runtime": {"status": "pending"}}
    if model:
        report["cohort"] = model
    persist(report, args.output)
    try:
        report["runtime"] = runtime(args, MODELS[model][1]) if model else runtime(args)
    except FAILURES as error:
        report["runtime"] = {"status": "unavailable", "reason": describe_failure(error)}
    if args.constrained:
        report["runtime"].update(constrained_settings(bool(model)))
    for project in projects:
        try:
            report["observations"].update(prepare_project(args.projects, project))
        except FAILURES as error:
            for case in project["cases"]:
                report["observations"][case["id"]] = {"error": describe_failure(error)}
    for row in report["rows"]:
        observation = report["observations"][row["task"]]
        reason = unavailable_reason(observation, row["arm"], report["runtime"])
        if reason:
            row.update(execution="unavailable", error=reason)
        else:
            row["execution"] = "running"
            persist(report, args.output)
            try:
                run_session(args, row, cases[row["task"]], observation)
            except FAILURES as error:
                row.update(execution="trial_error", error=describe_failure(error))
        persist(report, args.output)
        print(row["repeat"], row["task"], row["arm"], row["execution"], flush=True)
    return 0 if report["measurement"]["status"] == "complete" else 2


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--projects", required=True, type=Path, help="directory with d3-array and ramda Git clones")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--retain-sessions", action="store_true")
    parser.add_argument("--constrained", action="store_true", help="separate expression grammar cohort with no tools")
    parser.add_argument("--behavior-model", choices=MODELS, help="new tasks with behavior evidence and fixed decoding")
    parser.add_argument("--repeats", type=int, default=1, choices=range(1, 9))
    for name in ("hermes", "python", "llama-server", "gguf"):
        parser.add_argument("--" + name, type=Path)
    parser.set_defaults(model="qwen2.5-coder-1.5b", threads=3)
    args = parser.parse_args()
    if args.behavior_model:
        args.model, args.threads, args.constrained = MODELS[args.behavior_model][0], 6, True
    args.projects = args.projects.resolve()
    try:
        args.output.mkdir(mode=0o700)
        if args.retain_sessions:
            (args.output / "sessions").mkdir(mode=0o700)
    except OSError:
        raise SystemExit("--output must be a new directory under an existing writable parent")
    return collect(args)


if __name__ == "__main__":
    raise SystemExit(main())
