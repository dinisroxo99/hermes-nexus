"""Trusted constants for separate paired edit studies. Report fields never select arbitrary files."""
from paired_hermes import HERE, sha
from paired_repositories import MODEL_SHA

MANIFEST = HERE / "edit-cases.json"
ORACLE = HERE / "edit-acceptance.mjs"
PROTOCOL = HERE.parents[1] / "docs/development/paired-edit-protocol.md"
FOLLOWUP = PROTOCOL.with_name("paired-edit-grammar.md")
GRAMMAR = HERE / "edit-expression.gbnf"
BEHAVIOR_MANIFEST = HERE / "behavior-cases.json"
BEHAVIOR_ORACLE = HERE / "behavior-acceptance.mjs"
BEHAVIOR_PROTOCOL = PROTOCOL.with_name("paired-behavior-protocol.md")
EDIT_FORMAT = "nexus-edit-proposals-v1"
BEHAVIOR_FORMAT = "nexus-behavior-proposals-v1"
BEHAVIOR_IDS = ("d3-variance", "d3-maxindex", "ramda-divide", "ramda-or")
MODELS = {
    "1.5b": ("qwen2.5-coder-1.5b", MODEL_SHA),
    "7b": ("qwen2.5-coder-7b", "509287f78cb4d4cf6b3843734733b914b2c158e43e22a7f4bf5e963800894d3c"),
}


def contract_digests(behavior):
    files = (BEHAVIOR_MANIFEST, BEHAVIOR_ORACLE, BEHAVIOR_PROTOCOL) if behavior else (MANIFEST, ORACLE, PROTOCOL)
    return dict(zip(("manifestSha256", "acceptanceSha256", "protocolSha256"), [sha(f.read_bytes()) for f in files]))


def constrained_settings(behavior=False):
    settings = {"tools": [], "grammarSha256": sha(GRAMMAR.read_bytes())}
    if not behavior:
        settings["followupSha256"] = sha(FOLLOWUP.read_bytes())
    return settings


def cohort(report):
    if report["format"] == EDIT_FORMAT and "cohort" not in report:
        return None
    if report["format"] == BEHAVIOR_FORMAT and report.get("cohort") in MODELS:
        return report["cohort"]
    raise ValueError("unknown_proposal_format")


def session_prefix(model, constrained):
    if model:
        return "behavior-" + model.replace(".", "")
    return "grammar" if constrained else "edit"


def replacement_span(case, source):
    expression = case["anchor"]
    span = "return " + expression + ";" if case["id"] in BEHAVIOR_IDS else expression
    if source.count(span) != 1:
        raise ValueError("ambiguous_edit_anchor")
    start = source.index(span) + span.index(expression)
    return start, start + len(expression)
