"""Replay a frozen first proposal and expose only one measured public failure to a correction."""
import json
import re

from cross_patches import apply_edits, check_scope
from edit_patches import environment
from grade_cross import identical
from grade_edits import require
from pair_evaluation import parse
from paired_hermes import HERE, run_command, sha
from paired_repository_cases import unique_fields
from repository_report import paired_outcomes, total_tokens

ARMS = ("review", "feedback")
DOCS = HERE.parents[1] / "docs/development"
PROBE = HERE / "feedback-probe.mjs"
PROTOCOL = DOCS / "paired-feedback-protocol.md"
# Use one distinct, executable Examples answer per task. Never select by hidden score.
SOURCES = {"d3-leastindex": "1.5b", "ramda-mean": "7b"}
DIGESTS = {"1.5b": "bbb03734bdae1b23b2c85b8e9653f661caf611d629ec9e2124c1bc55c65f6b93",
           "7b": "79c0a6e5789e99583ff34e2c023db5803e95db6c9305fc97005056cac1c0fc88"}
PREFIX_TOKENS = {"d3-leastindex": {"review": 88, "feedback": 105},
                 "ramda-mean": {"review": 113, "feedback": 143}}
INITIAL_SHA = "712c3f29a3b0adb600007b5dd0729a4a4936a915ab5d57f438a034fad1477b35"


def bindings():
    return dict(firstProposalsSha256=DIGESTS, feedbackProbeSha256=sha(PROBE.read_bytes()),
                feedbackProtocolSha256=sha(PROTOCOL.read_bytes()))


def startup_bindings(polls):
    protocol = DOCS / "paired-feedback-startup-protocol.md"
    return dict(initialProposalsSha256=INITIAL_SHA, startupProtocolSha256=sha(protocol.read_bytes()),
                serverHealthPollLimit=polls)


def initial():
    contents = (DOCS / "paired-feedback-7b-proposals.json").read_bytes()
    require(sha(contents) == INITIAL_SHA, "changed_initial_study")
    return json.loads(contents, object_pairs_hook=unique_fields)


def unstarted(size, rows):
    """Schedule only requests that did not reach a worker, with fresh identifiers."""
    require(size == "7b", "wrong_startup_cohort")
    selected = []
    for row, prior in zip(rows, initial()["rows"], strict=True):
        require(all(row[k] == prior[k] for k in ("project", "task", "arm", "revision")), "wrong_prior_trial")
        if prior["execution"] != "trial_error" or prior.get("error") != "local_model_startup_timeout":
            continue
        require(not {"engineVersion", "usage", "answer", "turnApiCalls", "nativeSnapshot"}.intersection(prior),
                "prior_worker_activity")
        selected.append(dict(row, initialSessionId=prior["sessionId"]))
    require(len(selected) == 3, "unexpected_unstarted_count")
    return selected


def verify_original(task, observation):
    require(identical(initial()["observations"][task], observation), "changed_startup_inputs")


def original(task, observation):
    size = SOURCES[task]
    contents = (DOCS / f"paired-examples-{size}-proposals.json").read_bytes()
    require(sha(contents) == DIGESTS[size], "changed_first_proposals")
    raw = json.loads(contents, object_pairs_hook=unique_fields)
    require(raw["cohort"] == size and identical(raw["observations"][task], observation), "changed_first_inputs")
    matches = [r for r in raw["rows"] if r["task"] == task and r["arm"] == "examples"]
    require(len(matches) == 1 and matches[0]["execution"] == "completed", "missing_first_answer")
    row = matches[0]
    require(row["promptSha256"] == observation["inputs"]["examples"]["promptSha256"], "wrong_first_prompt")
    return dict(cohort=size, sessionId=row["sessionId"], answer=row["answer"], totalTokens=total_tokens(row),
                promptSha256=row["promptSha256"])


def prefixes(common, answer, failure):
    require(re.fullmatch(r"true|false|0|-?[1-9][0-9]{0,15}", failure["actual"]), "invalid_public_result")
    shared = common + "Previous proposal:\n" + answer + "\n"
    instruction = "Review this proposal once. Return a complete corrected pair for the original request below.\n"
    diagnostic = f"Public check failed. {failure['call']} returned {failure['actual']}, expected {failure['expected']}.\n"
    return {"review": shared + instruction, "feedback": shared + diagnostic + instruction}


def rebuild(work, case, observation):
    """Apply the prior patch only in the disposable input checkout, after reading the original sources."""
    first = original(case["id"], observation)
    parsed = parse(case, "named", first["answer"])
    require(parsed["status"] == "proposed" and parsed["requiredCall"] is True, "ineligible_first_answer")
    expected, patch = apply_edits(work, case, parsed["expressions"])
    first["patchSha256"] = sha(patch)
    job = dict(task=case["id"], directory=str(work), examples=case["declared"])
    cmd = ["node", "--no-warnings", "--experimental-vm-modules", "--max-old-space-size=96", str(PROBE)]
    failure = json.loads(run_command(cmd, work, environment(), json.dumps(job)), object_pairs_hook=unique_fields)
    check_scope(work, case, expected)
    change = case["declared"]["change"]
    require(set(failure) == {"call", "actual", "expected"} and failure["call"] == change["call"]
            and failure["expected"] == change["after"] and failure["actual"] != change["after"], "bad_public_feedback")
    return dict(firstAttempt=first, publicFailure=failure,
                prefixes=prefixes(observation["prefixes"]["examples"], first["answer"], failure))


def corrections(evaluator, cases, observations, size, rows):
    """Score originals separately after collection. A transferred answer is a different experiment."""
    results = {}
    directory = evaluator.output / "first-attempts"
    directory.mkdir()
    for task, case in cases.items():
        first = observations[task]["firstAttempt"]
        seed = evaluator.evaluate(case, parse(case, "named", first["answer"]), directory)
        require(seed["patchSha256"] == first["patchSha256"] and seed["score"] != "pass", "wrong_first_patch")
        require(seed["visible"] and not seed["visible"]["after"], "unconfirmed_public_failure")
        role = "sameModel" if first["cohort"] == size else "otherModel"
        pair = [r for r in rows if r["task"] == task]
        results[role] = dict(task=task, firstAttempt=first, firstScore=seed["score"],
                             feedbackMinusReview=paired_outcomes(pair, *ARMS))
        for row in pair:
            row["source"] = role
            row["repeatedPatch"] = (row["patchSha256"] == first["patchSha256"]) if "patchSha256" in row else None
            row["recovered"] = (row["score"] == "pass") if row["execution"] == "completed" else None
            visible = row.get("visible")
            row["publicCheckFixed"] = visible["after"] if visible else None
            row["combinedTokens"] = (first["totalTokens"] + row["totalTokens"]
                                     if None not in (first["totalTokens"], row["totalTokens"]) else None)
    return results


def decision(reports):
    """Apply the rule to verified same-model outcomes, independent of transfer interruptions."""
    if (sorted(r["cohort"] for r in reports) != sorted(SOURCES.values())
            or any(r["format"] != "nexus-feedback-outcomes-v1" for r in reports)):
        return "incomplete"
    primary = []
    for report in reports:
        group = report["corrections"]["sameModel"]
        if SOURCES[group["task"]] != report["cohort"] or group["feedbackMinusReview"]["scoredPairs"] != 1:
            return "incomplete"
        primary.append(group["feedbackMinusReview"])
    return "feedback" if any(p["wins"] for p in primary) and not any(p["losses"] for p in primary) else "review"
