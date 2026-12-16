"""CLI handoff tests. Live profile dispatch is covered by the installation checks."""
import copy
import importlib.util
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch

PATH = Path(__file__).parents[2] / "scripts/nexus_hermes_task/__main__.py"
SPEC = importlib.util.spec_from_file_location("nexus_hermes_task", PATH)
cli = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cli)


class TaskCommandTests(unittest.TestCase):
    def setUp(self):
        rev = dict(status="available", commitSha="a" * 40, dirty=False, branch=None, isLinkedWorktree=True)
        self.request = dict(projectId="p", worktree=dict(rootId="tasks", relativePath="feature"),
                            expectedRevision=rev, task=dict(id="task1", title="Fix mean", paths=["src/mean.js"]))
        self.pack = dict(projectId="p", contextPackId="pack",
                         revision=dict(rev, repositoryIdentity="b" * 64, worktreeId="c" * 64),
                         analysis=dict(snapshotToken="s", status="partial"),
                         sections=dict(files=dict(items=[dict(path="src/mean.js", excerpt="private")])))
        task = dict(copy.deepcopy(self.request["task"]), description="", symbols=[])
        self.pack["sections"]["task"] = dict(items=[task], truncated=False, status="available")
        self.impact = dict(projectId="p", snapshotToken="s", status="partial", findingState="evidence_found",
                           originPath="src/mean.js",
                           revision=dict(rev, repositoryId="b" * 64, worktreeId="c" * 64),
                           affectedFiles=[], affectedTests=dict(status="partial", candidates=[dict(path="test/mean.js")]))
        self.calls = []

    def dispatch(self, name, args):
        self.calls.append((name, args))
        return dict(ok=True, tool=name, data=self.pack if name == cli.CONTEXT else self.impact)

    def test_partial_evidence_stays_partial_and_has_no_excerpts(self):
        before = copy.deepcopy(self.request)
        result = cli.run(cli.parse_request(json.dumps(self.request).encode()), self.dispatch)
        self.assertEqual(self.request, before)
        self.assertEqual([x[0] for x in self.calls], [cli.CONTEXT, cli.IMPACT])
        self.assertEqual(self.calls[1][1]["expectedRevision"], self.impact["revision"])
        self.assertEqual(self.calls[1][1]["paths"], ["src/mean.js"])
        self.assertTrue(self.calls[1][1]["includeTests"])
        self.assertEqual(result["testStatus"], "partial")
        self.assertEqual(result["tests"], ["test/mean.js"])
        self.assertNotIn("private", json.dumps(result))

    def test_stops_on_rejected_context(self):
        def rejected(name, args):
            self.calls.append(name)
            return dict(ok=False, error="do not echo")
        with self.assertRaisesRegex(cli.TaskError, "^project_task_context_failed$"):
            cli.run(self.request, rejected)
        self.assertEqual(self.calls, [cli.CONTEXT])

    def test_rejects_mixed_evidence(self):
        for target, key in [(self.impact, "snapshotToken"), (self.impact, "projectId"),
                            (self.impact["revision"], "worktreeId"), (self.impact["revision"], "commitSha")]:
            with self.subTest(key=key), patch.dict(target, {key: "changed"}):
                with self.assertRaises(cli.TaskError):
                    cli.run(self.request, self.dispatch)

    def test_bad_task_echo_stops_before_impact(self):
        section = self.pack["sections"]["task"]
        echo = section["items"][0]
        for field in ("id", "title", "description", "paths", "symbols"):
            self.calls.clear()
            with self.subTest(field=field), patch.dict(echo, {field: "other"}):
                with self.assertRaisesRegex(cli.TaskError, "task_changed"):
                    cli.run(self.request, self.dispatch)
                self.assertEqual(len(self.calls), 1)

    def test_origin_forms_cannot_be_mixed_or_rebound(self):
        with patch.dict(self.impact, {"targets": [{"originPath": "src/mean.js"}]}):
            with self.assertRaisesRegex(cli.TaskError, "ambiguous_impact_origins"):
                cli.run(self.request, self.dispatch)
        with patch.dict(self.impact, {"originPath": "src/median.js"}):
            with self.assertRaisesRegex(cli.TaskError, "impact_origins_changed"):
                cli.run(self.request, self.dispatch)
        cli.check_origins({"targets": [{"originPath": "b"}, {"originPath": "a"}]}, ["a", "b"])
        with self.assertRaises(cli.TaskError):
            cli.check_origins({"targets": [{"originPath": "a"}, {"originPath": "a"}]}, ["a", "b"])

    def test_requires_named_development_profile(self):
        for home in ("", "/home/user/.hermes", "/profiles/default", "/profiles/workspace-manager", "profiles/tester"):
            with patch.dict(os.environ, {"HERMES_HOME": home}), self.assertRaises(cli.TaskError):
                cli.profile_home()

    def test_rejects_ambiguous_or_unbounded_requests(self):
        for raw in [b"{}", b'{"a":1,"a":2}', b"x" * (cli.LIMIT + 1), b"\xff", b"[]",
                    json.dumps({**self.request, "task": {"id": "missing"}}).encode(),
                    json.dumps({**self.request, "url": "http://example.org"}).encode()]:
            with self.assertRaises(cli.TaskError):
                cli.parse_request(raw)
