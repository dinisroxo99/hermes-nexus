# Target Architecture

> **Roundtable review v4:** REVISED — approved with refinements — 2026-09-17  
> Companion review: `reviews/03_TARGET_ARCHITECTURE_ROUNDTABLE.md`

## Approved direction — NEX-ARCH-01

Approved in M4 as architectural direction only. This is not approval of a concrete
mechanism, implementation, installation, test run or deployment.

1. **ICM is the source of coordination.** Versioned project documents own task
   intent, stages, dependencies and declared inputs. The engine resolves a task
   by ID, checks evidence and derives readiness without conversation history.
   Keep declared status, observed evidence, human approval and runtime state
   distinct. An index is a rebuildable projection, not a second task system.
2. **Project isolation and independent execution.** Nexus is a shared,
   deterministic service independently usable without Hermes or AI models. A
   Hermes profile isolates one logical project; Advanced Delegation supplies
   temporary roles, not a fixed fleet of specialist profiles. Hermes owns model
   selection, credentials, permissions, dispatch and runtime state. A
   multi-repository workspace explicitly groups registered members without
   merging their identities, revisions or worktrees. Neither a profile name nor
   workspace membership grants data access or permission to write.
3. **Modular extension.** Modules have explicit contracts and dependency
   directions. Language and framework support enters through registered
   extensions with versioned capabilities, evidence and coverage, not new
   language-specific branches in the core. Inventory languages, frameworks and
   required capabilities only in projects later authorised by the operator;
   detection is not proof of coverage. Make installation and adoption repeatable
   for new projects without creating a fleet of profiles or changing the default
   deployment surface.
4. **Adoption order.** Use Nexus itself first to prove cold, read-only task
   resumption without Hermes or a model. Use Faturas as a real external reference
   only within a separately authorised scope. Preserve the existing delivery
   track and integration until equivalent behaviour and rollback have been
   demonstrated.
5. **Bounded context and safe reuse.** Set context budgets per task and temporary
   specialisation; preserve provenance and incomplete/unknown states when the
   budget is exhausted. Share verified observations within a request before
   reusing derived data across requests. Aim for incremental indexing and
   selective invalidation from explicit dependencies; rebuild or refuse when
   freshness or authority cannot be shown. Measure calls, tokens, cost and
   end-to-end time per accepted task before claiming savings.

### Module boundaries — NEX-ARCH-02

M4 accepted the direction and incremental migration, not implementation.
The [target layout and migration map](modular-migration.md) elaborate these
boundaries without introducing a new deployment unit.

| Module | Responsibility and dependencies |
| --- | --- |
| Identity and access | Resolve registry members, revision and worktree from trusted observations; enforce the read boundary before collecting sources. |
| ICM and task resumption | Read versioned declarations and check linked evidence; derive stage, dependencies, missing inputs and readiness from authorised observations. No dispatch. |
| Snapshot analysis | Collect bounded sources and run registered language/framework extensions through the same evidence contract; report coverage by member and capability. |
| Project intelligence | Compose context, impact, scope and conflict evidence from available observations. ICM enriches operations that can use it; missing ICM does not disable independent operations. Missing cross-repository evidence remains unknown; a scope is not a grant. |
| Derived state and evidence | Maintain provenance and reusable indexes under revision, source and policy boundaries; never promote stale history or reuse approvals as cached authority. |
| Interfaces and runtime adapters | Expose the service to local and external consumers. The Hermes adapter consumes evidence; model calls and execution remain outside the deterministic core. |

The [ICM support levels and task-resumption contract](icm-task-resumption.md)
define what can be asserted about observed ICM capabilities.

### Automated boundary checks

These are target rules for NEX-ARCH-05, not installed checks. NEX-ARCH-04 proves
the resumption boundary in its own slice; the rest of the code converges one
module at a time.

| Rule | Condition to verify |
| --- | --- |
| Isolated ICM core | The resumption decision operates on authorised data. It cannot reach Context Pack, routes, concrete analyzers, Hermes, models, filesystem, processes or network, directly or transitively. Actual observation belongs at the read boundary. |
| Independent identity and analysis | Identity/revision resolution does not import detectors or compilers. The selector and analysis contract do not import concrete producers; composition binds them. Producers do not import routes, runtime adapters or Intelligence use cases. |
| One-way composition | Intelligence does not import HTTP or runtime adapters. Scope consumes Context/Impact contracts; Conflicts consumes Scope/Impact observations, without reverse edges. Optional inputs such as ICM do not become prerequisites for independent operations. Routes translate results; they do not supply decisions to the core. |
| Transition without shortcuts | Reexports and `src/lib/` paths cannot hide forbidden dependencies. Do not introduce forbidden edges or cycles between modules. Record each legacy exception with origin, target, reason, owner and removal task; exceptions do not waive the rules for the new path. |

Check resolved imports, reexports and identifiable loading edges, including
literal dynamic imports. Unresolved loads in the protected area are not proof
of no dependency. The automated check must fail with the import chain, rule
and origin. Acceptance covers an allowed edge, a forbidden direct edge, a
transitive edge through a reexport, a cycle and misuse of a legacy exception.
Also verify independent behaviour without ICM: a missing import does not
prove that property. Checker selection and CI wiring remain out of this M4.

### Open decisions

| Decision still open | What it gates |
| --- | --- |
| Client authentication, project/workspace binding, and member-level access policy | Shared multi-project exposure and the Hermes adapter; not the design of single-repository local resumption. |
| Persisted task/receipt syntax, transport, storage and concrete observation mechanism | The logical resumption contract is approved. The first implementation still requires the NEX-ARCH-03 reference baseline and separate authorisation. |
| Inventory scope and authorisation; extension registration, trust boundary and framework coverage priorities after inventory | Closing the extension contract and loading new extensions. |
| Index storage, dependency keys, invalidation and context-budget defaults | Cross-request reuse and promotion of compact context; first prove equivalence and safe refusal. |
| Architecture checker and CI wiring; benchmark fixtures, acceptance thresholds and permission to measure | Enforcing the boundaries and promoting optimisations on comparable evidence. |
| Installation and migration mechanism, compatibility window and rollback | Adoption and any change of defaults. No concrete mechanism or Faturas access was approved in M4. |

> **Historical design below:** retained from the earlier architecture baseline.
> Its diagrams, profile model and then-current statuses are not the approved
> direction above or a live capability inventory. See [Current status](../CURRENT_STATUS.md)
> for dated implementation and operational evidence.

## Goal

Build an impact-aware Project Intelligence layer that makes Hermes agents:

- receive smaller and more relevant context;
- understand the active project;
- coordinate safely;
- avoid editing overlapping code;
- reuse project history;
- generate structured data for continuous improvement.

## High-level architecture

```text
                         USER
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│                       HERMES                            │
│                                                         │
│ Profiles / SOULs / Providers / Models                  │
│                                                         │
│ Kanban                                                  │
│ ├─ tasks                                                │
│ ├─ dependencies                                         │
│ ├─ dispatcher                                           │
│ ├─ workers                                              │
│ ├─ claims                                               │
│ └─ worktrees                                            │
│                                                         │
│ Honcho                                                  │
│ └─ long-term agent/user memory                          │
│                                                         │
│ Project Guard Plugin                                    │
│ ├─ task-claimed integration                             │
│ ├─ bounded context injection                            │
│ ├─ mutation guard                                       │
│ └─ completion telemetry                                 │
└───────────────────────────┬─────────────────────────────┘
                            │
                         MCP/HTTP
                            │
                            ▼
┌─────────────────────────────────────────────────────────┐
│                 HERMES PROJECT MAP                      │
│                                                         │
│ Project Registry / Discovery                            │
│           │                                             │
│           ▼                                             │
│ Project Intelligence                                    │
│ ├─ structure                                            │
│ ├─ symbols                                              │
│ ├─ references                                           │
│ ├─ dependency graph                                     │
│ ├─ tests                                                │
│ └─ bounded project context                              │
│           │                                             │
│           ├───────────────┐                             │
│           ▼               ▼                             │
│        ICM Resolver    Impact Engine                     │
│           │               │                             │
│           └───────┬───────┘                             │
│                   ▼                                     │
│             Context Pack                                │
│                   │                                     │
│                   ▼                                     │
│             Scope Resolver                              │
│        WRITE / RESERVED / WATCH / IMPACT                │
│                   │                                     │
│                   ▼                                     │
│            Conflict Intelligence                        │
│                                                         │
│ Project Expert                                          │
│ └─ read-only QA over current + historical knowledge     │
│                                                         │
│ Learning / Observability                                │
│ └─ events, runs, metrics, feedback, training data       │
└─────────────────────────────────────────────────────────┘
```

## Responsibility boundary

### Analyzer provider layer — Step 2.5

Project Intelligence consumes a normalized AnalyzerProvider contract over the
existing native .NET and TypeScript/JavaScript analyzers and an optional,
snapshot-scoped external evidence boundary. This is language-analysis provider
selection, **not** LLM/model/provider routing owned by Hermes.

Capabilities, language coverage and fallback are explicit; unsupported languages
must not masquerade as complete empty graphs. Results remain single-provider,
revision-associated and project-local. External tools never own project identity,
Git truth, ICM, Context Packs or cache policy. Optional Serena/Python execution
now uses an immutable image over a bounded read-only snapshot, with no runtime
network, live repository mount or agent/MCP dispatcher. It supplies semantic
evidence only. See `19_ANALYZER_PROVIDER_LAYER.md`. The bounded Impact v2 pure
composer, live service and project-ID HTTP adapter are now implemented separately;
Effective Scope, conflicts and Hermes enforcement remain future work.

### Hermes

Must remain responsible for execution mechanics:

```text
agent lifecycle
profile/SOUL
provider/model usage
task lifecycle
worker scheduling
worktrees
runtime sessions
```

### Project Map

Must remain responsible for project-specific intelligence:

```text
where am I?
what exists?
what is relevant?
what will this change affect?
what context should the agent see?
can this task safely run beside another task?
what does the project history say?
```

## Primary data flow

```text
Kanban Task
   ↓
Resolve project / git revision
   ↓
Resolve ICM stage / contract
   ↓
Project Intelligence search
   ↓
Relevant symbols
   ↓
Impact
   ↓
Context Pack
   ↓
Scope Resolver
   ↓
Conflict Check
   ↓
Hermes worker starts
   ↓
Guard enforces allowed mutation scope
   ↓
Tests/review/result
   ↓
Execution events + historical project knowledge
```

## Read path vs write path

### Read path

Agents can ask Project Map for:

```text
project_info
project_search
project_context
project_impact
project_insights
icm_context
task_context
ask_project
```

### Write/control path

The Project Map should have only narrowly scoped state writes:

```text
task technical metadata
scope snapshots
conflict snapshots
execution events
project-history observations
```

It should not become the owner of Hermes task lifecycle.

## Source-of-truth hierarchy

Current code facts:

```text
Git revision
→ project analyzers / language services
→ Project Intelligence
```

Process truth:

```text
canonical ICM/project docs
```

Task runtime truth:

```text
Hermes Kanban / worker state
```

Experiential memory:

```text
Honcho / project historical event store
```

Never reverse that hierarchy.


## Separate design-memory plane

Future ideas/proposals must not be mixed with current project truth.

```text
Project Map
  = what exists now

Design Memory
  = what is proposed / considered / rejected / planned
```

Project Expert may query both, but must label proposed/historical material and obey source precedence.

See:

```text
27_DESIGN_MEMORY_AND_IDEA_LIFECYCLE.md
28_KNOWLEDGE_PRECEDENCE_AND_DRIFT.md
```

## Control, data and knowledge planes

To avoid accidental responsibility overlap, treat the design as three planes:

```text
CONTROL PLANE
Hermes tasks/workers/profiles + scope/conflict policy

DATA PLANE
Git/worktrees/tool execution/build/tests

KNOWLEDGE PLANE
Project Intelligence + ICM + Project Expert + validated history
```

Cross-plane state ownership follows `30_STATE_AND_DATA_MODEL.md`.
