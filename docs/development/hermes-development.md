# Hermes development integration

## What the operator can verify

Run a task through the two installed Nexus tools on the selected
Hermes CLI profile without invoking a model. The command checks
the active tool selection, the handler location, the task echoed
by Context, the origins echoed by Impact, and a common snapshot
and revision. It prints a JSON receipt with file and test paths.
Partial evidence stays partial. A successful read never grants
permission to edit, approves a task or certifies test coverage.

The [installation procedure](../hermes-plugin-installation.md)
applies to the six development profiles. Pin the Nexus service and
the flat plugin copy to a reviewed revision. Keep a private backup
of each profile. Select the loopback service in the plugin settings
and explicitly add `project_intelligence` to the saved CLI selection.
Preserve existing toolsets and final vetoes. On Hermes hosts supporting
`register_tool(default_platforms=...)`, all tools in this plugin now
default to CLI only. Explicit host choices still apply. Older hosts
require the existing manual exclusion checks for other platforms.
Check effective toolsets and handler paths in fresh processes.

## Read a real task

Use the Python environment that loads the selected Hermes installation.
The command requires the host's plugin discovery, tool registry and
CLI selection APIs. Run from a trusted Nexus checkout. Do not load
Python modules from the project being evaluated.

```bash
export HERMES_HOME="$HOME/.hermes/profiles/architect"
export HERMES_ENABLE_PROJECT_PLUGINS=0
"$hermes_python" -B -m scripts.nexus_hermes_task < request.json
```

With a managed interpreter use its normal Hermes bootstrap before
running the module. Supply exactly `projectId`, `worktree`,
`expectedRevision` and `task` in the
[Context request format](../hermes-tool-integration.md#context-first-then-impact-at-the-same-identity).
Use the persisted parent ID and actual root-relative linked worktree.
Use the full observed commit, the real branch or null for a detached
checkout, and verified clean status. Task IDs must match
`[a-zA-Z0-9_-]{1,80}`. Include a title and one or more distinct,
normalized, project-relative paths. Neither a URL nor arbitrary
tool names can be supplied by the request.

The command stops on an unavailable tool, wrong handler, rejected
reply or mismatched task. Only after Context succeeds does it copy
the opaque repository and worktree IDs into an Impact request with
test discovery enabled. It accepts a single origin or an array of
targets, never both. Missing or mixed snapshots fail. The summary
excludes source excerpts and raw error responses. Treat it as
private project metadata. Resolve mismatches before trying again.

## Delivery checks

Use the [guarded worker](hermes-guarded-worker.md) with an exact
revision, explicit operator grants and a separate controlled runtime.
The current worker still pins its own supported Hermes revisions.
Seeing the two tools in a newer interactive runtime does not make
that runtime an accepted worker checkout.

The offline diff audit and the worker's own primary scope comparison
request the existing 128 KiB scope envelope. The HTTP default remains
64 KiB. Operator-supplied peer limits are preserved. Incomplete WRITE,
a changed identity, source mismatch or unresolved conflict still
prevents an accepted change. Log a failed check before changing any
input. Check the delivered patch against a pinned diff receipt and run
the project's original tests and independent acceptance tests in a
disposable copy. Preserve the user's checkout.

## Evidence on the development host

The selected host reported Hermes Agent 1.0.3 at `0d1146454c1f`.
The development profiles had the legacy map adapter or no Nexus
plugin. A separate local service and isolated profile were used for
the first checks. A fresh Hermes process on Python 3.14.9 dispatched
Context and Impact for `src/mean.js` in d3-array at
`94d4541626ae3ac6c847e3d4c6e31aca1a8879b4`.
Both observations were partial and shared a snapshot. The first
test candidate was `test/mean-test.js`. Only CLI selected the plugin
by default across the checked platforms.

The initial diff capture failed with `diff_write_evidence_unavailable`.
The scope API reported `scope_budget_exceeded` at 64 KiB.
The same input at 128 KiB produced a 101,451-byte scope with one
complete WRITE target and incomplete overall evidence. The revised
capture retained exactly that file. A concurrent task on the same
file produced a high-severity overlap and the guarded command
returned `guard_peer_conflict` with no patch.

The original worker could not start without Bubblewrap. The first
local checkout also lacked the pinned Git blobs and the old Python
environment used an interpreter symlink unavailable inside the
namespace. A complete pinned checkout and a separate Python environment
with a copied interpreter resolved those startup failures. The live
executor test passed. The full Node run passed 2,249 tests with 14
optional integration tests skipped. The targeted host suite passed
72 Python tests. The first independent review identified missing
task and origin checks. Both now have regression tests.
The follow-up review confirmed the fix.

### Assigned change and acceptance

The Hermes Kanban implementer proposed a replacement for `src/mean.js`
to keep a finite mean when adding large finite inputs overflows.
The implementer could consult the source and the selected upstream
test. The orchestrator supplied the task handoff and withheld the
independent checks. A separate guarded Hermes dispatcher at
`546f3b3032d6e21e72dc5240091da1275005d847` rejected a write to
`src/variance.js` and a stale source digest before producing a
single-file patch. The CLI profile proof, the Kanban assignment
and the pinned worker were separate operations.

| Check | Original | Patched copy |
| --- | ---: | ---: |
| Independent mean tests | 5/12 | 12/12 |
| Upstream Mocha tests | 529 passed, 1 pending | 529 passed, 1 pending |
| Upstream ESLint | passed | passed |

The independent failures covered positive and negative overflow,
cancellation, mixed scales, skipped missing values, a single-use
iterable with an accessor, and a negative infinity after finite
overflow. Empty, ordinary, infinite, opposing infinite and subnormal
cases passed on both versions. The initial upstream test invocation
lacked `d3-dsv`. The table records the rerun after installing the
test dependencies in the isolated copy. The audit compared the
linked checkout with its pinned receipt and reported one change
inside WRITE and no outside paths. Reversing the exact patch restored
the clean checkout. No upstream change was published.

## Installed development checkpoint, 2026-12-16

The local development service runs the reviewed code from
`704d4289cfce2f54209040e62b304acd1274212e` on loopback. It uses
a separate registry and a pinned checkout. The original services,
default Hermes profile, production gateways and private project
installations were left alone. There was no existing profile named
`orchestrator` on this host. The profile was created without copying
credentials, connecting a messaging channel or selecting a model.
This proves tool dispatch and makes no claim about model access.

The flat ten-file plugin matched the release on all six development
profiles. Private pre-install backups were retained. Fresh processes
verified the two selected CLI tools and checked every registered
platform, saved platform selection and an unknown platform. All other
checked surfaces excluded `project_intelligence`. All six actual
Context and Impact pairs matched the baseline revision, repository,
worktree, snapshot and first test path. Each pair reported partial
coverage. The installed plugin has no edit tools.

The first profile exposed a host-specific issue. The general enable
command also saved the toolset on eight messaging platforms. The
operator restored every affected list and verified the corrected
selection before continuing with explicit CLI configuration. The
final six configuration comparisons matched their backups with only
the intended Nexus entry, enabled plugin and CLI toolset additions.
Each role received an appended usage note. See the corrected
[installation steps](../hermes-plugin-installation.md#revision-pinned-installation-and-configuration).

A separate live Kanban task assigned to the tester called the native
tools. The exact worker session contained one Context and one Impact
call. The task's reported first candidate and snapshot prefix matched
the independent receipt. This was an explicitly requested tool use
in a fresh worker. Automatic use on every assignment is unverified.

The candidate command rejected an incorrect commit and an unavailable
service. After restarting the development service, the original
request returned the same snapshot. The user service was enabled
for future user sessions. Boot recovery has not been demonstrated.

## Release criteria

1. Verify installed plugin bytes, saved CLI selection, excluded
   platforms and actual matching requests on each approved profile.
2. Run an assigned task on a real project from clean baseline through
   scope, conflict, guarded patch and independent diff and test checks.
   Include a stale identity, a blocked overlap and an out-of-scope edit.
3. Prove a second project can use the same flow without hand-editing
   profile settings. Verify recovery from an unavailable service
   and repeat the checks after a user service restart.
4. Distinguish operator-invoked development checks from automatic
   worker use. Verify actual session use, the runtime's enforcement
   boundaries and operational recovery before claiming unattended use.
5. Record reproducible installation and rollback evidence, outstanding
   integration gaps and a sustained service observation before release.

The Git object optimization experiments are deferred. The live
installation and checked-in code have separate acceptance records.
Production rollout and automatic gateway enforcement remain outside
this development installation.
