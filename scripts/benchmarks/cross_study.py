"""Rebuild two-module task inputs and select a bounded projection without using grading data."""
import json
import os
import re
import tempfile
from pathlib import Path

from edit_sessions import source_bytes
from edit_study import GRAMMAR
from paired_hermes import HERE, run_command, sha
from paired_repository_cases import checkout, unique_fields, verify_checkout

MANIFEST = HERE / "cross-cases.json"
ORACLE = HERE / "cross-acceptance.mjs"
PROTOCOL = HERE.parents[1] / "docs/development/paired-cross-protocol.md"
TOKENIZER_SHA = "7c3f70571062369fc096448742930ac934a7693473826fc7131186368946806e"
BUDGET = 192
FORMAT = "nexus-cross-proposals-v1"
NAMED_FORMAT = "nexus-named-proposals-v1"
NAMED_MANIFEST = HERE / "named-cases.json"
NAMED_ORACLE = HERE / "named-acceptance.mjs"
NAMED_PROTOCOL = PROTOCOL.with_name("paired-named-protocol.md")


def bindings(named=False):
    return {key: sha(file.read_bytes()) for key, file in (
        ("manifestSha256", NAMED_MANIFEST if named else MANIFEST),
        ("acceptanceSha256", NAMED_ORACLE if named else ORACLE),
        ("protocolSha256", NAMED_PROTOCOL if named else PROTOCOL), ("grammarTemplateSha256", GRAMMAR))}


def projects(named=False):
    manifest = NAMED_MANIFEST if named else MANIFEST
    data = json.loads(manifest.read_bytes(), object_pairs_hook=unique_fields)
    result = data["projects"]
    names = [c["id"] for p in result for c in p["cases"]]
    if data["version"] != 1 or [p["id"] for p in result] != ["d3-array", "ramda"]:
        raise ValueError("unexpected_cross_projects")
    expected = (["d3-minindex", "d3-quantile", "ramda-all", "ramda-times"] if named else
                ["d3-count", "d3-superset", "ramda-adjust", "ramda-drop"])
    if names != expected:
        raise ValueError("unexpected_cross_tasks")
    for p in result:
        for c in p["cases"]:
            if c["target"] == c["caller"] or [e["path"] for e in c["edits"]] != [c["target"], c["caller"]]:
                raise ValueError("invalid_grant")
    return result


def grammar(case, named=False, once=False):
    if once:
        if not named:
            raise ValueError("once_requires_named")
        return once_grammar(case)
    lines = GRAMMAR.read_text(encoding="utf-8").splitlines()[1:]
    rules = [r'root ::= space expression-p "\n" space expression-c']
    if named:
        rules = [r'root ::= "provider:" space expression-p "\ncaller:" space expression-c']
    private = re.compile(r"\b(expression|term|atom|variable)\b")
    for suffix, edit in zip(("-p", "-c"), case["edits"], strict=True):
        names = " | ".join(json.dumps(name) for name in edit["names"])
        for line in lines:
            if private.match(line):
                rules.append(private.sub(lambda token: token[0] + suffix, line).replace("ALLOWED_NAMES", names))
            elif suffix == "-p":
                rules.append(line)
    return "\n".join(rules) + "\n"


def once_grammar(case):
    """Force the original invocation before any other caller operand, including short circuits."""
    provider, caller = case["edits"]
    names = caller["names"]
    if ("result" in provider["names"] or names.count("result") != 1
            or caller["aliases"].get("result") != caller["anchor"].removeprefix("!")
            or not all(re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]*", name) for name in names)):
        raise ValueError("invalid_call_binding")
    remaining = [name for name in names if name != "result"]
    # Keep Named's provider language, labels, operators and literals. The suffix cannot derive result.
    rules = grammar(case, True).splitlines()
    rules[0] = r'root ::= "provider:" space expression-p "\ncaller:" space once'
    rules.append('once ::= ("!" | "-" | "+")? "result" (space operator space term-c)* '
                 '(space "?" space expression-c space ":" space expression-c)?')
    rules = [line for line in rules if not line.startswith("variable-c ::=")]
    if remaining:
        rules.append("variable-c ::= " + " | ".join(json.dumps(name) for name in remaining))
    else:
        rules = [line.replace(" | variable-c", "") for line in rules]
    return "\n".join(rules) + "\n"


def read_pair(work, case):
    sources = {}
    for edit in case["edits"]:
        text, _ = source_bytes(work, {"target": edit["path"]})
        if text.count(edit["span"]) != 1 or edit["span"].count(edit["anchor"]) != 1:
            raise ValueError("ambiguous_cross_span")
        sources[edit["path"]] = text
    return sources


def prompt(case, sources, named=False):
    lines = [case["request"], "Return two JavaScript expressions, one per line in order."]
    labels = ("provider", "caller") if named else ("Line 1", "Line 2")
    if named:
        lines.append("Start the first line with provider: and the second with caller:")
    for label, edit in zip(labels, case["edits"], strict=True):
        lines.extend([edit["path"], sources[edit["path"]].strip(),
                      f'{label}: replace {edit["anchor"]} in {edit["span"]}',
                      "Allowed variables: " + ", ".join(edit["names"])])
        for alias, text in edit["aliases"].items():
            lines.append(f"Use {alias} for the existing expression {text}.")
        if "result" in edit["aliases"]:
            lines.append("Evaluate result exactly once, unconditionally.")
    forbidden = "extra labels" if named else "labels"
    lines.append("Only variables above, literals, arithmetic, comparisons, logic and ternaries. "
                 f"No calls, properties, assignments, {forbidden}, semicolons or explanation.")
    return "\n".join(lines)


def evidence(arm, observation):
    brief = observation["brief"]
    if arm == "nexus":
        edge = brief["edge"]["witness"]
        graph = {"provider": edge["provider"], "basis": edge["basis"], "relationship": edge["relationshipKind"],
                 "caller": brief["caller"], "target": brief["target"], "coverage": "partial"}
        return json.dumps(graph, separators=(",", ":"))
    return {"baseline": None, "compact": brief["compact"], "adaptive": brief["text"]}[arm]


def token_count(args, text):
    if not text:
        return 0
    tokenizer = args.llama_server.resolve().with_name("llama-tokenize")
    if sha(tokenizer.read_bytes()) != TOKENIZER_SHA:
        raise RuntimeError("unsupported_tokenizer")
    env = {"PATH": os.environ["PATH"], "LD_LIBRARY_PATH": str(tokenizer.parent)}
    command = [str(tokenizer), "-m", str(args.gguf.resolve()), "--no-bos", "--ids", "--stdin", "--no-escape"]
    ids = json.loads(run_command(command, HERE, env, text))
    if not isinstance(ids, list) or not 0 < len(ids) <= BUDGET or not all(type(i) is int for i in ids):
        raise RuntimeError("invalid_evidence_budget")
    return len(ids)


def observe(work, project, named=False):
    name = project["id"]
    project_id = "PrJ_Bench_" + name.replace("-", "_")
    record = {"name": name, "rootId": "bench", "relativePath": work.name, "projectId": project_id}
    (work.parent / "projects.json").write_text(json.dumps([record]), encoding="utf-8")
    fields = ("id", "target", "caller", "examples")
    job = {"root": str(work.parent), "projectId": project_id, "revision": project["revision"],
           "cases": [{k: case[k] for k in fields} for case in project["cases"]]}
    raw = run_command(["node", str(HERE / "cross-evidence.mjs")], HERE, data=json.dumps(job))
    result = {v["id"]: v for v in map(json.loads, raw.splitlines())}
    for case in project["cases"]:
        entry = result[case["id"]]
        sources = read_pair(work, case)
        hashes = {k: sha(v.encode()) for k, v in sources.items()}
        brief = entry["brief"]
        if hashes != {brief[k]["path"]: brief[k]["hash"] for k in ("target", "caller")}:
            raise RuntimeError("cross_source_mismatch")
        entry.update(sourceSha256=hashes, promptSha256=sha(prompt(case, sources, named).encode()),
                     grammarSha256=sha(grammar(case, named).encode()))
    verify_checkout(work, project["revision"])
    return result


def prepare(root, project, named=False):
    with tempfile.TemporaryDirectory(prefix="cross-input-") as tmp:
        work = Path(tmp) / "workspace"
        checkout(root / project["id"], work, project["revision"])
        return observe(work, project, named)
