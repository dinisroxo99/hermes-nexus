"""Compare revision-bound Nexus retrieval and optional local Hermes sessions on pinned public repositories."""
import argparse
import hashlib
from pathlib import Path
import subprocess
import tempfile
import time

from paired_hermes import (
    HERE, HERMES_PIN, evidence_turn, git, invoke_worker, local_server, retain_native_snapshot, setup_problem, sha,
)
from paired_repository_cases import (
    EXTENSION, MANIFEST, checkout, compare_paths, load_cases, prepare_evidence, repository_prompt, score_answer,
    tracked_sources, verify_checkout,
)
from repository_report import ARMS, persist, total_tokens

MODEL_SHA = "f530705d447660a4336c329981af164b471b60b974b1d808d57e8ec9fe23b239"
ENGINE_SHA = "523c55e2d680718afd84b0ac980f852531d96fea93a9a9762ab4ae52ce094422"
FAILURES = (OSError, RuntimeError, ValueError, subprocess.SubprocessError)


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path, help="new report directory")
    parser.add_argument("--hermes-nexus", type=Path, default=HERE.parents[1])
    parser.add_argument("--p-limit", type=Path, required=True, help="local clone containing the pinned p-limit commit")
    parser.add_argument("--with-hermes", action="store_true", help="run matched arms with the pinned Coder runtime")
    parser.add_argument("--adaptive", action="store_true", help="also measure task-specific static import briefs")
    parser.add_argument("--extended", action="store_true", help="also evaluate the additional frozen questions")
    parser.add_argument("--retain-sessions", action="store_true", help="keep private native SQLite snapshots in output")
    parser.add_argument("--repeats", type=int, default=1, choices=range(1, 9))
    for name in ("hermes", "python", "llama-server", "gguf"):
        parser.add_argument("--" + name, type=Path)
    parser.set_defaults(model="qwen2.5-coder-1.5b", threads=3)
    return parser.parse_args()


def runtime_settings(model="qwen2.5-coder-1.5b", threads=3):
    return {"model": model, "provider": "custom/llama.cpp", "threads": threads,
            "hermesRevision": HERMES_PIN, "maxIterations": 4, "maxOutputTokens": 160,
            "temperature": 0, "seed": 42, "serverContextTokens": 65536, "runBudgetSeconds": 110,
            "workerTimeoutSeconds": 135, "tools": ["read_benchmark_file"], "freshServerPerSession": True}


def runtime(args, expected_model_sha=MODEL_SHA):
    settings = runtime_settings(args.model, args.threads)
    for name in ("hermes", "python", "llama_server", "gguf"):
        if getattr(args, name) is None:
            return {**settings, "status": "unavailable", "reason": name + "_missing"}
    problem = setup_problem(args)
    if problem:
        return {**settings, "status": problem[0], "reason": problem[1]}
    if git(["status", "--porcelain", "--ignored"], args.hermes):
        return {**settings, "status": "unsupported", "reason": "nonisolated_hermes_checkout"}
    with args.gguf.open("rb") as model:
        settings["modelSha256"] = hashlib.file_digest(model, "sha256").hexdigest()
    settings["engineSha256"] = sha(args.llama_server.read_bytes())
    if settings["modelSha256"] != expected_model_sha or settings["engineSha256"] != ENGINE_SHA:
        return {**settings, "status": "unsupported", "reason": "model_or_engine_mismatch"}
    return {**settings, "status": "ready"}


def implementation_digest():
    root = HERE.parents[1]
    digest = hashlib.sha256()
    files = [*root.glob("src/**/*.js"), *HERE.glob("*.py"), *HERE.glob("*.mjs"), root / "package-lock.json"]
    for file in sorted(files):
        digest.update(file.relative_to(root).as_posix().encode() + b"\0")
        digest.update(hashlib.sha256(file.read_bytes()).digest())
    return digest.hexdigest()


def plan(projects, repeats, adaptive=False):
    arms = ARMS + ("adaptive",) if adaptive else ARMS
    orders = [arms[n:] + arms[:n] for n in range(len(arms))]
    orders += [tuple(reversed(order)) for order in orders]
    rows = []
    for repeat in range(1, repeats + 1):
        index = 0
        for project in projects:
            for case in project["cases"]:
                order = orders[(index + repeat - 1) % len(orders)]
                index += 1
                for arm in order:
                    rows.append({"project": project["id"], "revision": project["revision"], "task": case["id"],
                                 "repeat": repeat, "arm": arm, "execution": "pending", "score": "not_evaluated"})
    return rows


def initial_report(args, projects):
    cases = [{"project": p["id"], "revision": p["revision"], "source": p["source"],
              "task": c["id"], "kind": c["kind"], "expected": c["expected"]} for p in projects for c in p["cases"]]
    return {"format": "nexus-paired-repositories-v1", "manifestSha256": sha(MANIFEST.read_bytes()),
            "extensionSha256": sha(EXTENSION.read_bytes()) if args.extended else None,
            "nexusBaseRevision": git(["rev-parse", "HEAD"], HERE), "implementationSha256": implementation_digest(),
            "cases": cases, "adaptive": args.adaptive,
            "rows": plan(projects, args.repeats, args.adaptive) if args.with_hermes else [],
            "runtime": {"status": "pending" if args.with_hermes else "not_requested"}, "preparationSeconds": {},
            "usageSource": "Hermes native session counters, one isolated session per arm",
            "unmeasured": ["regressions", "retry_count", "human_interventions",
                           "conflict_accuracy", "unauthorized_writes_outside_checkout"]}


def record_evidence(case, observed):
    if "error" in observed:
        case.update(error=observed["error"], retrieval=None)
        return
    evidence = observed["evidence"]
    coverage = observed["coverage"]
    case.update(evidence=evidence, coverage=coverage, generationMs=observed["generationMs"])
    if not coverage["targetObserved"]:
        case.update(error="source_or_provider_unavailable", retrieval=None)
        return
    if evidence["status"] in ("unsupported", "unavailable") or evidence["finding"] == "not_evaluated":
        case.update(standardError="standard_evidence_unavailable", retrieval=None)
    else:
        paths = evidence["testCandidates"] if case["kind"] == "tests" else evidence["affected"]
        case["retrieval"] = compare_paths(case["expected"], paths)
    if "adaptiveError" in observed:
        case.update(adaptiveError=observed["adaptiveError"], adaptiveRetrieval=None)
    if "adaptive" in observed:
        case["adaptive"] = observed["adaptive"]
        selected = [item["path"] for item in observed["adaptive"]["items"]]
        case["adaptiveRetrieval"] = compare_paths(case["expected"], selected)


def retrieve(source, project, cases, adaptive):
    with tempfile.TemporaryDirectory(prefix="nexus-retrieval-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(source, work, project["revision"])
        names = tracked_sources(work)
        if not all({c["target"], *c["expected"]} <= set(names) for c in project["cases"]):
            raise RuntimeError("unbound_oracle_path")
        oversized = [name for name in names if (work / name).stat().st_size > 64 * 1024]
        start = time.monotonic()
        observations = prepare_evidence(work, project, adaptive)
        elapsed = round(time.monotonic() - start, 3)
        for case in cases:
            case["overReadLimit"] = oversized
            record_evidence(case, observations[case["task"]])
        return elapsed


def describe_failure(error):
    if isinstance(error, subprocess.CalledProcessError):
        return "git_checkout_failed" if error.cmd[0] == "git" else "evidence_producer_failed"
    return str(error) if isinstance(error, RuntimeError) else type(error).__name__


def run_trial(args, row, sample, example):
    source = getattr(args, row["project"].replace("-", "_")).resolve()
    with tempfile.TemporaryDirectory(prefix="nexus-trial-") as tmp:
        root = Path(tmp)
        work = root / "workspace"
        checkout(source, work, row["revision"])
        names = tracked_sources(work)
        prompt = repository_prompt(example, names)
        projection = (sample["adaptive"]["text"] if row["arm"] == "adaptive"
                      else evidence_turn(row["arm"], sample["evidence"]))
        session = f"repo-{row['repeat']}-{row['task']}-{row['arm']}"
        row.update(sessionId=session, promptSha256=sha(prompt.encode()),
                   evidenceSha256=sha((projection or "").encode()), evidenceBytes=len((projection or "").encode()))
        with local_server(args, root) as (endpoint, version):
            row["engineVersion"] = version
            job = {"endpoint": endpoint, "sessionId": session, "prompt": prompt,
                   "evidence": projection, "readableFiles": names}
            result = invoke_worker(args, work, root / "session", job)
        row.update(result)
        row["totalTokens"] = total_tokens(result)
        try:
            verify_checkout(work, row["revision"])
        except RuntimeError:
            row["checkoutClean"] = False
            raise
        row.update(checkoutClean=True, **score_answer(result, example["expected"]))
        if args.retain_sessions and (result.get("usage") or {}).get("status") == "present":
            db = root / "session" / "benchmark.sqlite"
            try:
                row["nativeSnapshot"] = retain_native_snapshot(args.output / "sessions", db, session)
            except OSError:
                row["nativeSnapshot"] = {"status": "unavailable", "reason": "snapshot_retention_failed"}


def unavailable_reason(case, arm, runtime_status):
    shared = case.get("error") or runtime_status.get("reason")
    if shared or arm == "baseline":
        return shared
    return case.get("adaptiveError" if arm == "adaptive" else "standardError")


def evaluate(args, projects, report):
    cases = {c["task"]: c for c in report["cases"]}
    examples = {c["id"]: c for p in projects for c in p["cases"]}
    for project in projects:
        group = [cases[c["id"]] for c in project["cases"]]
        source = getattr(args, project["id"].replace("-", "_")).resolve()
        try:
            report["preparationSeconds"][project["id"]] = retrieve(source, project, group, args.adaptive)
        except FAILURES as error:
            for case in group:
                case["error"] = describe_failure(error)
        persist(report, args.output)
    if args.with_hermes:
        try:
            report["runtime"] = runtime(args)
        except FAILURES as error:
            report["runtime"] = {"status": "unavailable", "reason": describe_failure(error)}
    for row in report["rows"]:
        case = cases[row["task"]]
        reason = unavailable_reason(case, row["arm"], report["runtime"])
        if reason:
            row.update(execution="unavailable", error=reason)
        else:
            row["execution"] = "running"
            persist(report, args.output)
            try:
                run_trial(args, row, case, examples[row["task"]])
            except FAILURES as error:
                row.update(execution="trial_error", error=describe_failure(error), score="not_evaluated")
        print(row["repeat"], row["task"], row["arm"], row["execution"], row["score"], flush=True)
        persist(report, args.output)


def main():
    args = parse_args()
    projects = load_cases(args.extended)
    try:
        args.output.mkdir(mode=0o700)
        if args.with_hermes and args.retain_sessions:
            (args.output / "sessions").mkdir(mode=0o700)
    except OSError:
        raise SystemExit("--output must be a new directory under an existing writable parent")
    report = initial_report(args, projects)
    persist(report, args.output)
    evaluate(args, projects, report)
    if any({"error", "standardError", "adaptiveError"}.intersection(c) for c in report["cases"]):
        return 2
    if args.with_hermes and report["measurement"]["status"] != "complete":
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
