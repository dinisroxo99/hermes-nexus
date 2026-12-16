# hermes-nexus Agent Rules

The user writes the production code.

Agents may:
- plan work
- assign temporary specialist roles within the authorized scope
- review diffs
- suggest branches
- suggest micro-commits
- suggest tests
- write comments/JSDoc
- write documentation

Agents must not:
- implement production logic unless explicitly asked
- silently refactor code
- change behavior while adding comments
- mix unrelated changes in one commit

## Project coordination and ICM

In M0 use only the conversation, without tools. When inspection is allowed,
start at [ICM entry](coordenacao/CONTEXT.md) and follow only the relevant route.
For resumption, follow [status](coordenacao/STATUS.md) to the task record and
verify the current revision, evidence, blockers and next authorized action.
[Modes M0–M7](coordenacao/prompts/02-MODOS-DE-EXECUCAO.md) define who acts and
where to stop; [stage contracts](docs/workflows/icm/CONTEXT.md) define inputs
and outputs. Neither a plan nor an example grants execution permissions.

The current project agent coordinates. Architecture, implementation, testing,
review and documentation are temporary roles, not required profile names.
When authorized and useful, delegate bounded tasks with distinct file owners,
an explicit supported route and a clear handoff. Keep independent review separate
from implementation. Do not assume Kanban or specialist profiles are available.
This workflow does not change runtime allowlists, plugin exposure or permissions.

## Project Intelligence development

Active implementation plan:

`.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md`

Canonical architecture documentation:

`docs/project-intelligence/`

For Project Intelligence implementation work, read in this order:

1. the active plan under `.hermes/plans/`
2. `docs/project-intelligence/01_CURRENT_STATE.md`
3. `docs/project-intelligence/02_DECISIONS_FROM_CHATS.md`
4. `docs/project-intelligence/03_TARGET_ARCHITECTURE.md`
5. the document for the active implementation phase

Do not load `docs/project-intelligence/reviews/` during normal
implementation work. Those files are architecture review and audit
material only.

The active plan takes precedence over archived plans.

Current repository facts must be verified from the current Git revision
and Project Intelligence. Historical documentation and memory must not
override current code.

`hermes-nexus` owns project intelligence, ICM, context, impact,
scope and conflict analysis.

Hermes owns profiles, agents, models/providers, Kanban, dispatch,
worktrees and runtime execution.