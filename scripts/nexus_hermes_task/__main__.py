"""Run one revision-bound task through the selected Hermes CLI profile, without a model."""

import contextlib
import inspect
import json
import os
from pathlib import Path
import re
import sys

PROFILES = {"orchestrator", "architect", "implementer", "tester", "reviewer", "documenter"}
TOOLSET = "project_intelligence"
CONTEXT, IMPACT = "project_task_context", "project_impact"
LIMIT = 65536


class TaskError(Exception):
    """Fixed diagnostic codes only. Do not echo tool errors or request contents."""


def parse_request(raw):
    def unique(pairs):
        record = dict(pairs)
        if len(record) != len(pairs):
            raise TaskError("duplicate_key")
        return record

    if len(raw) > LIMIT:
        raise TaskError("request_too_large")
    try:
        request = json.loads(raw.decode("utf-8"), object_pairs_hook=unique)
        if not isinstance(request, dict) or set(request) != {"projectId", "worktree", "expectedRevision", "task"}:
            raise TaskError("invalid_request")
        task = request["task"]
        if not isinstance(task, dict) or not isinstance(task.get("paths"), list) or not task["paths"]:
            raise TaskError("task_paths_required")
        if not isinstance(task.get("id"), str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", task["id"]):
            raise TaskError("task_id_required")
    except (ValueError, RecursionError):
        raise TaskError("invalid_request") from None
    return request


def profile_home():
    home = Path(os.environ.get("HERMES_HOME", ""))
    if not home.is_absolute() or home.name not in PROFILES or home.parent.name != "profiles":
        raise TaskError("development_profile_required")
    return home


def dispatcher(home, task_id):
    # Load the user's installed plugin via Hermes discovery, never directly
    # from the source checkout. Respect both the saved selector and final veto.
    from hermes_cli.config import load_config_readonly
    from hermes_cli.plugins import discover_plugins
    from tools.registry import registry
    from tools.toolsets import _get_platform_tools
    import model_tools

    discover_plugins()
    config = load_config_readonly()
    selected = _get_platform_tools(config, "cli", include_default_mcp_servers=False)
    disabled = config.get("agent", {}).get("disabled_toolsets", [])
    if TOOLSET not in selected or TOOLSET in disabled:
        raise TaskError("toolset_not_enabled")
    definitions = model_tools.get_tool_definitions(
        enabled_toolsets=[TOOLSET], disabled_toolsets=disabled, quiet_mode=True, skip_tool_search_assembly=True)
    names = {item["function"]["name"] for item in definitions}
    expected = home / "plugins" / "hermes-nexus" / "tools.py"
    for name in (CONTEXT, IMPACT):
        entry = registry.get_entry(name)
        if name not in names or entry is None or entry.toolset != TOOLSET:
            raise TaskError("required_tool_unavailable")
        if Path(inspect.getfile(inspect.unwrap(entry.handler))).resolve() != expected.resolve(strict=True):
            raise TaskError("unexpected_handler")

    def invoke(name, arguments):
        result = model_tools.handle_function_call(
            name, arguments, task_id=task_id, enabled_tools=[CONTEXT, IMPACT],
            enabled_toolsets=[TOOLSET], disabled_toolsets=disabled)
        return json.loads(result)

    return invoke


def accepted(result, name):
    if result.get("ok") is not True or result.get("tool") != name or not isinstance(result.get("data"), dict):
        raise TaskError(name + "_failed")
    return result["data"]


def check_task(pack, task):
    section = pack["sections"]["task"]
    if section["status"] != "available" or section["truncated"] is not False or len(section["items"]) != 1:
        raise TaskError("task_unavailable")
    echo = section["items"][0]
    if (echo.get("id") != task["id"] or echo.get("title") != task["title"].strip()
            or echo.get("description") != task.get("description", "").strip()
            or sorted(echo["symbols"]) != sorted(symbol.strip() for symbol in task.get("symbols", []))
            or sorted(echo["paths"]) != sorted(task["paths"])):
        raise TaskError("task_changed")


def check_origins(impact, paths):
    if ("originPath" in impact) == ("targets" in impact):
        raise TaskError("ambiguous_impact_origins")
    origins = ([impact["originPath"]] if "originPath" in impact
               else [item["originPath"] for item in impact["targets"]])
    if sorted(origins) != sorted(paths):
        raise TaskError("impact_origins_changed")


def run(request, invoke):
    pack = accepted(invoke(CONTEXT, request), CONTEXT)
    check_task(pack, request["task"])
    revision = pack["revision"]
    identity = {"repositoryId": revision["repositoryIdentity"], "worktreeId": revision["worktreeId"]}
    expected = {**request["expectedRevision"], **identity}
    arguments = {"projectId": request["projectId"], "worktree": request["worktree"],
                 "expectedRevision": expected, "paths": request["task"]["paths"], "includeTests": True}
    impact = accepted(invoke(IMPACT, arguments), IMPACT)
    check_origins(impact, request["task"]["paths"])
    token = pack["analysis"]["snapshotToken"]
    if not isinstance(token, str) or not token or token != impact["snapshotToken"]:
        raise TaskError("snapshot_changed")
    if (pack["projectId"] != request["projectId"] or impact["projectId"] != pack["projectId"]
            or any(impact["revision"].get(k) != v for k, v in expected.items())):
        raise TaskError("identity_changed")
    tests = impact["affectedTests"]
    return {"ok": True, "taskId": request["task"]["id"], "projectId": pack["projectId"],
            "revision": expected, "snapshotToken": token, "contextPackId": pack["contextPackId"],
            "contextStatus": pack["analysis"]["status"], "impactStatus": impact["status"],
            "findingState": impact["findingState"], "testStatus": tests["status"],
            "files": [item["path"] for item in pack["sections"]["files"]["items"]],
            "affected": [item["path"] for item in impact["affectedFiles"]],
            "tests": [item["path"] for item in tests.get("candidates", [])]}


def main():
    try:
        with contextlib.redirect_stdout(sys.stderr):
            request = parse_request(sys.stdin.buffer.read(LIMIT + 1))
            home = profile_home()
            result = run(request, dispatcher(home, request["task"]["id"]))
            result["profile"] = home.name
    except TaskError as error:
        result = {"ok": False, "error": str(error)}
    except Exception:
        result = {"ok": False, "error": "hermes_task_unavailable"}
    print(json.dumps(result, ensure_ascii=True))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
