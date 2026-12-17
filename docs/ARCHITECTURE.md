# Public architecture

[Home](../README.md) · [Vision](VISION.md) · [Concepts](CONCEPTS.md) · [Current status](CURRENT_STATUS.md)

Hermes Nexus is an external Project Intelligence service. Its existing
HTTP API and graph UI provide a foundation for the broader coordination layer.
It is not an agent runtime, scheduler or replacement for Hermes.

The diagrams distinguish current composition from planned integration. Solid
arrows show current evidence flow; dashed paths and labelled groups identify
future layers. **Planned/proposed nodes are labelled explicitly.** Consult
[Current status](CURRENT_STATUS.md) for the implementation snapshot.

## System boundary

```mermaid
flowchart TB
    U["User: architecture, task direction and validation"] --> H
    H["Hermes: agents, profiles, models, tasks and execution"]
    H -->|"HTTP client / tool adapter"| PI
    PI["Project Intelligence: context and repository evidence"]
    PI -->|"bounded results"| H
    PI --> G["Git: revision and worktree evidence"]
    PI --> R["Repository: current code, symbols and relationships"]
    PI --> I["ICM: contracts and canonical documents"]
    PI --> K["Local validated run history"]
    H -->|"Selected Kanban snapshot or explicit import"| K
```

The arrows show queries and evidence flow, not a transfer of lifecycle ownership.
Hermes owns agents, profiles/SOULs, model/provider execution, Kanban/tasks,
workers, dispatch, worktrees, sessions and retries. Git owns repository content
and revision truth. This service reads project evidence and derives intelligence.

The [Hermes plugin](hermes-tool-integration.md#tool-availability) calls Context
and Impact over HTTP. Its optional scope tool composes accepted results locally.
The archived `project_map_*` examples are not the plugin. Registration in a
particular profile and automatic runtime enforcement require separate evidence.

## Existing service foundation

| Component | Current role |
|---|---|
| Configuration, roots and registry | Resolve trusted locations, separate manual/discovered state and preserve persisted project IDs. |
| Discovery and overview | Return bounded candidate discovery and compact project/revision summaries. |
| Analyzer service and graph UI | Inspect supported code, search symbols and explore relationships; provide existing node-based graph impact/context. |
| ICM foundation | Parse workspace contracts, index contextual documents and match task paths to declared workspace scope. |
| Analyzer Provider Layer | Adapt native analyzers, select/fall back deterministically and validate snapshot-bound external JSON evidence. |
| Task Context Pack builder | Compose bounded, revision-aware evidence for a task without an LLM or persistent pack cache. |

Project Identity / Revision, Task Context Pack and the Analyzer Provider Layer
are **complete**. Installed native analysis remains structural; optional
Serena/Python execution supplies semantic evidence through the bounded Docker
worker. It is not enabled automatically and is not an agent/runtime service.

### Where to look in the repository

| Location | Responsibility |
|---|---|
| `src/server.js`, `src/routes/` | Register HTTP operations, validate transport inputs and map outcomes to responses. |
| `src/lib/` | Resolve projects, collect bounded sources and build context, impact, scope, comparisons, briefs and answers. |
| `src/analyzers/` | Select providers and extract evidence through native or external adapters. |
| `src/public/` | Present the graph and exploration controls. |
| `integrations/hermes-nexus/` | Map tool requests and check returned evidence against the caller's expected revision. |
| `integrations/hermes_guard/`, `integrations/hermes_usage_observer/` | Separate guarded execution from usage observation. Neither is required to serve the graph UI. |
| `scripts/` | Provide operator clients, history ingestion, recovery and evaluations. |

See the [service reference](SERVICE_REFERENCE.md) for the HTTP catalogue.

### A Context Pack is a join, not an ICM dump

The current builder resolves a persisted projectId and optional verified
worktree, observes bounded sources and Git state, then composes ICM declarations
and normalized analyzer-provider evidence. It returns bounded sections with
provenance and omission indicators, and rejects observed changes during
construction. It does not create a whole-repository atomic snapshot.

ICM describes declared process and workspace context; source analysis describes
what the code contains. Neither alone establishes safe task coordination.
A [Task Brief](development/task-brief.md) combines Context and Impact for
presentation. It does not replace the underlying evidence or authorize an edit.

## Task flow

The Context Pack and Impact v2 observe registered project sources and bind results to a revision.
The ETS service uses both results for one task. The comparison route builds the evidence for
two tasks and returns observed overlaps to its caller.

```mermaid
flowchart TD
    S["Bounded project sources"] --> P["Task Context Pack"]
    S --> I["Impact v2"]
    P --> B["Task Brief"]
    I --> B
    P --> E["Effective task scope"]
    I --> E
    E --> C["Task conflict comparison"]
    C -.-> H["Future Hermes scheduling integration"]
```

[Task conflicts](development/task-conflicts.md) documents the same-snapshot and sibling-worktree cases.

## Provider independence

The provider layer is a completed **extensibility boundary**, not universal
semantic analysis. It normalizes provider ID/version, operation levels and
language coverage for consumers such as Task Context Pack. The existing native
C#/.NET and TypeScript/JavaScript/JSX analyzers provide structural evidence;
precise definitions, implementations and compiler diagnostics are unsupported
natively. Python/Go/Rust/Java have language observation only by default;
Bash/PowerShell have bounded text observation, not semantic analysis.

Selection chooses one usable provider, with deterministic priority/fallback.
Partial coverage remains explicit instead of silently stitching graphs together.
The pack carries provider provenance and `partial`/`not_analyzed` section states
where evidence is incomplete or an operation is unsupported.

The external adapter validates bounded JSON against the authorized snapshot,
provider/version and request. It rejects out-of-snapshot evidence and unsupported
operation claims. This is not permission to run arbitrary plugins: the adapter
does not execute external code, perform transport or create a sandbox. Server-side
provider options are distinct from the public task-context HTTP body.

See [capability levels](CONCEPTS.md#structural-vs-semantic-evidence) and the
[AnalyzerProvider contract](project-intelligence/19_ANALYZER_PROVIDER_LAYER.md).

## Optional Serena / Python integration

**IMPLEMENTED, opt-in only.** A separately built immutable image supplies Python
semantic symbols, definitions and references using Serena's SolidLSP library,
not its agent/MCP server. Serena is pinned to source revision
`f8f53b77f04e50aadf9e5789841ec6a95c874514`, Pyright to `1.1.403`, Python to
`3.11.13` and Node to `22.18.0`. See the
[exact contract](project-intelligence/19_ANALYZER_PROVIDER_LAYER.md#implemented-optional-serenapython-checkpoint)
and [build/enablement guide](../docker/serena-python/README.md).

The verified runtime boundary enforces:

- a sandboxed, read-only **exported snapshot**, never a live repository mount;
- no `.git`, host HOME, credentials, other projects or container socket;
- no network egress or runtime dependency downloads;
- bounded private temporary storage, non-root execution and dropped capabilities;
- a semantic read-only tool allowlist, excluding editing, shell execution,
  project switching, memory actions and onboarding;
- bounded CPU, memory, process time and response size:
  two CPUs, 1 GiB, 30-second request budget plus bounded cleanup and 256 KiB output;
- pinned dependencies/image provenance, validated URI-to-snapshot mapping,
  process cleanup and real-server conformance tests backing capability claims.

The service validates normalized evidence again after that transport.
Tool configuration alone is not the sandbox. Additional language integrations
would require their own approval, pinned dependencies and capability tests.

## Scope and parallel work

Workspace scope declares general responsibility. Effective task scope is the
revision-bound interpretation for a particular change:

- **WRITE:** explicit classified mutation targets.
- **RESERVED:** evidence of strong coupling for a coordination decision, not a lock.
- **WATCH:** affected areas where policy may allow concurrency with revalidation.
- **IMPACT:** informational effects, not locks by default.

Worktrees isolate working directories; these semantics address logically
incompatible changes across them. The task comparison returns conflict evidence. Hermes owns scheduling and enforcement. Runtime checks must
also address shell mutations and final diff validation; file-tool hooks alone
are not a sandbox.

See the [parallel-agent diagram and example](CONCEPTS.md#write--reserved--watch--impact)
and [scope/impact/conflict design](project-intelligence/06_SCOPE_IMPACT_CONFLICTS.md).

## Project Expert

The [question CLI](development/project-symbol-location.md) and HTTP `ask-project`
operation answer bounded questions. Symbol, test, impact and Git-history queries
use project evidence. `validated-history` queries a separate local store;
`includeHistory` can attach receipts to a current answer. A changed identity
makes the attached history unavailable. A receipt for HEAD does not validate
uncommitted edits. Optional local synthesis adds a field, not a replacement
for the evidence.

```mermaid
flowchart LR
    Q["Project question"] --> E["Current project or Git evidence"]
    Q --> H["Validated history when requested"]
    E --> A["Answer with evidence"]
    H --> A
    A --> S["Optional local synthesis"]
```

Current truth is retrieved, not assumed from model weights. Historical
observations need project/revision provenance, validation and lifecycle status.
An agent's conclusion is a candidate observation, not automatically active
knowledge. Superseded decisions and proposals remain labelled as such.

Hermes retains the task lifecycle. [Run history](development/run-history.md)
imports selected observations, not a second live task board. Experiential
memory is not proof of current code. Model adaptation remains a separate proposal.

## Trust, state and limitations

- **Content is not policy.** `AGENT.md` front matter is authoritative for declared
  workspace fields; repository prose and request text cannot override runtime
  policy. Current Context Pack constraints are declared-only.
- **Identity is not location.** A persisted projectId survives explicit locator
  maintenance; checkout evidence identifies the observation. A worktree is not
  automatically enrolled as another project.
- **Derived state is disposable.** Current ICM indexes and Context Packs are
  composed on demand, without persistent stores. Existing analyzer caches have
  their own revision/worktree rules. Imported run receipts have separate
  provenance and must not be confused with a cache of the current checkout.
- **Bounded does not mean complete.** Current source retrieval requires
  Linux/WSL `/proc/self/fd` verification and can return partial evidence. No
  complete dependency, secret-detection or concurrent-filesystem guarantee is
  implied. Inspect diagnostics and truncation before using a pack.

## Deep architecture references

| Topic | Technical document |
|---|---|
| Responsibility boundary and target flow | [Target architecture](project-intelligence/03_TARGET_ARCHITECTURE.md) |
| Current pack contract and longer-term context design | [ICM and Context Pack](project-intelligence/04_ICM_AND_CONTEXT_PACK.md) |
| Normalized analyzers and proposed semantic integration | [Analyzer Provider Layer](project-intelligence/19_ANALYZER_PROVIDER_LAYER.md) |
| Client/guard integration | [Hermes integration](project-intelligence/05_HERMES_INTEGRATION.md) |
| Project/revision/worktree identity | [Identity and isolation](project-intelligence/18_PROJECT_IDENTITY_AND_ISOLATION.md) |
| Scope and conflict policy | [Scope, impact and conflicts](project-intelligence/06_SCOPE_IMPACT_CONFLICTS.md) |
| Data ownership and derived entities | [State and data model](project-intelligence/30_STATE_AND_DATA_MODEL.md) |
| Trust boundaries | [Threat model](project-intelligence/31_THREAT_MODEL_AND_TRUST_BOUNDARIES.md) |
| Runtime telemetry reuse | [Telemetry ingestion](project-intelligence/19_HERMES_TELEMETRY_INGESTION.md) |
| Read-only expert and validated history | [Project Expert data pipeline](project-intelligence/26_PROJECT_EXPERT_DATA_PIPELINE.md) |
| Evidence precedence and staleness | [Knowledge precedence](project-intelligence/28_KNOWLEDGE_PRECEDENCE_AND_DRIFT.md) |
| Evaluation direction | [Observability and learning](project-intelligence/08_OBSERVABILITY_AND_LEARNING.md) |

These technical documents contain target schemas and historical checkpoints as
well as implemented contracts. Their examples are not all available APIs.
The [technical index](project-intelligence/00_INDEX.md) explains how to read them.
