# Project Map API / MCP Contracts

> **Roundtable review v4:** REVISED — approved with refinements — 2026-09-17  
> Companion review: `reviews/20_API_MCP_CONTRACTS_ROUNDTABLE.md`


## Design versus delivered interfaces

The names and suggested payloads below are design vocabulary, not a callable
MCP catalogue. Choose the transport before constructing a request.

| Intent | Delivered interface | Important distinction |
|---|---|---|
| `task_context` | HTTP `task-context` or Hermes `project_task_context` | The tool requires worktree and expected revision; stage checks are HTTP-only. |
| `project_impact` | HTTP `impact` or Hermes `project_impact` | Path-based Impact v2 is separate from graph exploration by node. |
| `task_scope` | HTTP `effective-task-scope` | Optional `project_effective_task_scope` composes prior results locally; it is not an HTTP proxy. |
| `task_conflicts` | HTTP `task-conflicts` | Compares evidence for two tasks; does not dispatch or lock workers. |

Use the [HTTP reference](../SERVICE_REFERENCE.md#project-intelligence-api) and
[plugin schemas](../../integrations/hermes-nexus/schemas.py) for actual inputs.
The [plugin guide](../hermes-tool-integration.md#tool-availability) distinguishes
base tools from conditional registration. None of these mappings establishes
an MCP server or an installed profile.

## Principle

Expose a small stable semantic surface.

Do not expose every internal analyzer primitive as a separate agent tool.

## Read-oriented tools

### `project_info`

Purpose:

```text
identify project
revision
language/workspace summary
ICM availability
```

### `project_search`

Purpose:

```text
bounded semantic/structural search
```

### `project_context`

Purpose:

```text
bounded context around symbol/file/module
```

### `project_impact`

Purpose:

```text
direct/transitive blast radius
affected tests
evidence
```

Implemented HTTP surface:

```text
POST /api/intelligence/projects/:projectId/impact
```

This read-only adapter accepts only bounded target paths, an optional verified
worktree locator, `includeTests`, and existing Impact limits. The service resolves
persisted identity, observes authorized sources, uses the trusted native-first
single-provider layer, composes one accepted Impact v2 result, and reobserves
sources/revision/project boundaries before success. It returns the unchanged
domain result in the existing success envelope. Request bytes (65,536), compact
domain bytes (65,536 default / 131,072 maximum), and compact complete HTTP success
bytes (163,840) are separate limits. See `06_SCOPE_IMPACT_CONFLICTS.md` for exact
identity, trust, status, completeness, race, error and limitation semantics.

This HTTP contract does not define the plugin's client-side revision check,
the separate scope and conflict routes or an MCP adapter.

### `project_insights`

Purpose:

```text
bounded higher-level architecture/project summary
```

### `icm_context`

Purpose:

```text
resolve applicable process/stage/constraints
```

### `task_context`

Purpose:

```text
build complete bounded Context Pack for a task
```

### `task_scope`

Purpose:

```text
resolve WRITE / RESERVED / WATCH / IMPACT
```

### `task_conflicts`

Purpose:

```text
compare task scopes / active work
```

### `ask_project`

Purpose:

```text
read-only Project Expert question answering
```

## Tool output requirements

Every current-code-aware response should carry:

```text
projectId
revision
generatedAt
evidence/source metadata
boundedness/limit metadata
```

## Suggested `task_context` result

```json
{
  "projectId": "...",
  "taskId": "...",
  "revision": "...",
  "icm": {},
  "summary": "...",
  "symbols": [],
  "files": [],
  "tests": [],
  "constraints": [],
  "decisions": [],
  "history": [],
  "impact": {},
  "scopeHints": {}
}
```

## Suggested `task_scope` result

```json
{
  "projectId": "...",
  "taskId": "...",
  "revision": "...",
  "write": [],
  "reserved": [],
  "watch": [],
  "impact": [],
  "confidence": 0.0,
  "evidence": []
}
```

## Suggested `task_conflicts` result

```json
{
  "taskId": "...",
  "conflicts": [
    {
      "otherTaskId": "...",
      "severity": "...",
      "reason": "...",
      "overlap": [],
      "recommendedAction": "wait|allow|revalidate|replan"
    }
  ]
}
```

## API vs MCP

The core business logic must be transport-independent.

```text
service functions
    ├─ HTTP adapter
    └─ MCP adapter (proposed)
```

Do not implement different semantics for HTTP and MCP.

## Write surface

Keep Project Map write operations narrow.

Allowed examples:

```text
record technical task snapshot
record project observation
record telemetry link
invalidate derived snapshot
```

Project Map should not become the owner of:

```text
Kanban status
worker assignment
model credentials
provider configuration
```

## Versioning

Version external DTOs once multiple consumers depend on them.

Internal module types can evolve more rapidly.

## Error model

Prefer structured errors:

```json
{
  "code": "STALE_REVISION",
  "message": "...",
  "retryable": true,
  "details": {}
}
```

Useful classes:

```text
PROJECT_NOT_FOUND
OUTSIDE_PROJECT_ROOT
STALE_REVISION
ANALYZER_UNAVAILABLE
ICM_INVALID
CONTEXT_LIMIT_EXCEEDED
SCOPE_UNRESOLVED
CONFLICT_DETECTED
```

## Operational contract

External adapters should define:

```text
authentication/authorization when non-local
timeouts
maximum payload size
pagination for list/search endpoints
idempotency for write-like recording calls
capability/version discovery
```

MCP/HTTP transport errors must map to the same domain error model where possible.

## Compatibility

Expose an API capability/version endpoint so a Hermes plugin can refuse an incompatible Project Map version instead of failing unpredictably.
