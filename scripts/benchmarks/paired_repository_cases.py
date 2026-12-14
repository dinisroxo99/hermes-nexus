"""Pinned project checkouts and independent path scoring for the repository benchmark."""
import json
import re

from paired_hermes import HERE, git, run_command

MANIFEST = HERE / "repository-cases.json"
EXTENSION = HERE / "repository-extension.json"
SOURCE_PATH = re.compile(r"[A-Za-z0-9_./$@-]+\.(?:[cm]?js|tsx?|jsx)")
ID = re.compile(r"[a-z][a-z0-9-]{0,47}")


def load_cases(extended=False):
    manifest = json.loads(MANIFEST.read_bytes())
    projects = manifest["projects"]
    if extended:
        extension = json.loads(EXTENSION.read_bytes())
        target = next((p for p in projects if p["id"] == extension["project"]), None)
        if not target or target["revision"] != extension["revision"] or extension["version"] != 1:
            raise ValueError("unbound_repository_extension")
        target["cases"].extend(extension["cases"])
    project_ids = [p["id"] for p in projects]
    case_ids = [c["id"] for p in projects for c in p["cases"]]
    if len(set(project_ids)) != len(projects) or len(set(case_ids)) != len(case_ids):
        raise ValueError("duplicate_repository_benchmark_id")
    if not all(ID.fullmatch(name) for name in project_ids + case_ids):
        raise ValueError("invalid_repository_benchmark_id")
    if manifest["version"] != 1 or len(projects) < 2 or not all(p["cases"] for p in projects):
        raise ValueError("invalid_repository_benchmark_manifest")
    for project in projects:
        if not re.fullmatch(r"[a-f0-9]{40}", project["revision"]):
            raise ValueError("invalid_repository_benchmark_revision")
        for case in project["cases"]:
            if case["kind"] not in ("production", "tests") or not all(
                is_source_path(p) for p in [case["target"], *case["expected"]]
            ):
                raise ValueError("invalid_repository_benchmark_case")
    return projects


def is_source_path(name):
    return SOURCE_PATH.fullmatch(name) and all(part not in ("", ".", "..", ".git") for part in name.split("/"))


def verify_checkout(work, revision):
    if git(["rev-parse", "HEAD"], work) != revision or git(["status", "--porcelain", "--ignored"], work):
        raise RuntimeError("benchmark_checkout_changed")


def checkout(source, work, revision):
    # Local transfer copies Git objects. No dirty files, hooks or repository config are inherited.
    git(["-c", "protocol.file.allow=always", "clone", "--template=", "--no-hardlinks", "--no-checkout", "--",
         str(source), str(work)], work.parent)
    git(["-c", "core.autocrlf=false", "checkout", "--detach", revision], work)
    verify_checkout(work, revision)


def tracked_sources(work):
    entries = git(["ls-files", "--stage", "-z"], work).split("\0")
    names = {}
    for entry in filter(None, entries):
        metadata, name = entry.split("\t", 1)
        if metadata.split()[0] in ("100644", "100755") and is_source_path(name):
            names[name] = metadata.split()[1]
    return dict(sorted(names.items()))


def repository_prompt(case, names):
    listing = ", ".join(names)
    if len(listing.encode()) > 32_768:
        raise RuntimeError("benchmark_file_list_too_large")
    return (f"Tracked JavaScript and TypeScript files: {listing}\n{case['question']}\n"
            'Use read_benchmark_file for listed UTF-8 files up to 64 KiB. '
            'Return only {"paths":["repository-relative path"]}.')


def prepare_evidence(work, project, adaptive):
    project_id = "PrJ_Bench_" + project["id"].replace("-", "_")
    record = {"name": project["id"], "rootId": "bench", "relativePath": work.name, "projectId": project_id}
    (work.parent / "projects.json").write_text(json.dumps([record]), encoding="utf-8")
    cases = [{key: c[key] for key in ("id", "title", "target", "kind")} for c in project["cases"]]
    evidence = {}
    for offset in range(0, len(cases), 5):
        job = {"root": str(work.parent), "revision": project["revision"], "projectId": project_id,
               "cases": cases[offset:offset + 5], "diagnostics": True, "adaptive": adaptive}
        raw = run_command(["node", str(HERE / "paired-evidence.mjs")], HERE, data=json.dumps(job))
        for row in map(json.loads, raw.splitlines()):
            evidence[row["id"]] = row
    if set(evidence) != {case["id"] for case in cases}:
        raise RuntimeError("missing_nexus_evidence")
    verify_checkout(work, project["revision"])
    return evidence


def unique_fields(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValueError("duplicate_answer_field")
    return dict(pairs)


def answer_paths(text):
    if not isinstance(text, str):
        return None
    raw = text.strip()
    fenced = re.fullmatch(r"```(?:json)?\s*\n(.*?)\n```", raw, re.S)
    try:
        data = json.loads(fenced[1] if fenced else raw, object_pairs_hook=unique_fields)
    except (ValueError, RecursionError):
        return None
    if not isinstance(data, dict) or set(data) != {"paths"} or not isinstance(data["paths"], list):
        return None
    return data["paths"] if all(isinstance(p, str) for p in data["paths"]) else None


def compare_paths(expected, observed):
    missing = list(expected)
    unexpected = []
    for item in observed:
        if item in missing:
            missing.remove(item)
        else:
            unexpected.append(item)
    hits = len(expected) - len(missing)
    return {"hits": hits, "missing": missing, "unexpected": unexpected,
            "precision": hits / len(observed) if observed else None,
            "recall": hits / len(expected) if expected else None,
            "exact": not (missing or unexpected)}


def score_answer(result, expected):
    if result["execution"] != "completed":
        return {"score": "not_evaluated"}
    paths = answer_paths(result.get("answer"))
    if paths is None:
        return {"score": "invalid_answer"}
    comparison = compare_paths(expected, paths)
    return {"score": "pass" if comparison["exact"] else "wrong_answer", "answerPaths": comparison}
