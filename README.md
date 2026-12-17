# Hermes Nexus

**Project Intelligence and coordination for AI coding agents**

AI models can produce more of the implementation. This project explores the
context, boundaries and project knowledge needed to make that work inspectable
and better coordinated, especially when several agents work on the same codebase.

Hermes Nexus evolved from **Hermes Project Map**, its original working name.

[Start locally](#try-the-current-service) · [HTTP API](docs/SERVICE_REFERENCE.md#project-intelligence-api) · [Hermes tools](docs/hermes-tool-integration.md#tool-availability) · [Documentation](docs/README.md)

## Why this exists

For the author, Codex began as a coding assistant. As more implementation was
delegated to AI, the human focus shifted toward architecture, decomposition,
direction and validation. Experiments with Hermes, reusable profiles and ICM
inspired a broader project-intelligence layer. This is the author's development
experience, not a universal claim about those tools. [Read the evolution →](docs/VISION.md)

## The problem

Multi-agent coding needs more than the ability to generate code:

- selective context, rather than a full repository dump;
- project identity and Git/worktree awareness;
- evidence of change impact;
- explicit task boundaries;
- coordination between concurrent changes, even across different files;
- project history that does not override current code.

ICM, discovered through Clif Notes, inspired structured, selective context.
**In this design, ICM is an input to Project Intelligence, not the entire
system.** Smaller prompts alone do not establish whether two changes are compatible.

## The approach

Current context composition:

```text
Task + Project Identity / Git Revision + ICM
     + Analyzer Providers / normalized code evidence
     → bounded Task Context Pack
```

This is deterministic evidence selection, not arbitrary LLM summarization.
Packs carry provenance, limits and incomplete-coverage signals. The separate
Impact v2 operation adds bounded change-impact evidence. The effective-scope and task-conflict routes
consume these observations. The current-project question CLI retrieves symbol, test, file-impact and Git-history evidence.

## Hermes relationship

| Hermes owns execution | This project owns project intelligence |
|---|---|
| Runtime, agents, profiles/SOULs | Project identity, understanding and ICM |
| Model/provider execution | Code analysis and bounded Context Packs |
| Kanban/tasks, workers, dispatch | Impact and effective task-scope intelligence |
| Worktrees, sessions, retries | Conflict intelligence and project knowledge |

This is an ownership boundary, not a completion checklist. **The service is not
a replacement for Hermes or another orchestrator.** An AnalyzerProvider analyzes
code evidence; it is not the LLM/provider routing that belongs to Hermes.
Automatic Hermes guard integration remains planned.

## Core concepts

[Concepts →](docs/CONCEPTS.md): Profile != Model · ICM != Runtime · Project
Identity · Git Revision / Worktree · Context Pack · Analyzer Provider Layer ·
Structural vs semantic evidence · Impact · Workspace vs Effective Task Scope ·
WRITE / RESERVED / WATCH / IMPACT · Conflict Intelligence · Project Expert.

## Current status

| Goal | Start here |
|---|---|
| Understand a checkout | [Register a project](docs/adding-projects.md#first-run-setup), then browse its graph or [ask a project question](docs/ARCHITECTURE.md#project-expert). |
| Prepare a change | Request a [Context Pack](docs/SERVICE_REFERENCE.md#task-context-pack), inspect [Impact v2](docs/SERVICE_REFERENCE.md#project-impact-v2) or use a [compact brief](docs/development/task-brief.md). |
| Coordinate two changes | Inspect [operation evidence](docs/development/project-operation-observation.md) and [compare task scopes](docs/development/task-conflicts.md). A recommendation is not a lock. |
| Check a workflow | Inspect [ICM declarations and stage inputs](docs/project-icm.md#phase-status). ICM is optional. |
| Use Hermes | [Install the plugin](docs/hermes-plugin-installation.md#installing-the-tracked-plugin), then [run a revision-bound task](docs/development/hermes-development.md). Guarded edits require a [separate worker](docs/development/hermes-guarded-worker.md). |
| Operate or evaluate Nexus | See [run history](docs/development/run-history.md), [recovery](docs/development/operations-and-recovery.md) and [evaluation records](docs/README.md#evaluation-records). |

Repository support does not establish a live installation. See the
[implementation snapshot](docs/CURRENT_STATUS.md#implementation-snapshot) for
current boundaries and [known issues](docs/KNOWN_ISSUES.md) for deferred risks.

Native C#/.NET, TypeScript, JavaScript/JSX and Node.js analysis is **structural**,
not compiler-grade semantic analysis. Node.js remains classified as `nodejs`, but
resolves to the existing TypeScript/JavaScript analyzer for graph/search/context/
expand. CommonJS `require()` relationships and `.mjs`/`.cjs` coverage are not
complete compiler truth. Python has semantic evidence only when the optional image
is built and enabled; Go/Rust/Java remain observation-only.
Bash/PowerShell have bounded text observation. Provider
extensibility does not mean semantic support for all languages or safe execution
of arbitrary plugins.

Context source retrieval requires Linux/WSL `/proc/self/fd` verification and
otherwise fails closed to partial metadata-only evidence. Packs are bounded
observations, not complete atomic snapshots or enforced WRITE permissions.

[Current status and evidence →](docs/CURRENT_STATUS.md) ·
[AnalyzerProvider contract and proposal →](docs/project-intelligence/19_ANALYZER_PROVIDER_LAYER.md)

## Architecture

The service works without Hermes. The plugin and validated history store
are configured separately.

```mermaid
flowchart LR
    U[User] --> H["Hermes: agents and runtime"]
    H -->|"HTTP client"| P["Independent Project Intelligence service"]
    P --> G["Git and repository evidence"]
    P --> I["ICM and canonical documents"]
    P --> K["Validated run history when configured"]
```

The service returns evidence to Hermes; it does not dispatch workers. The graph
UI and HTTP service remain independently usable.

[Public architecture and context-flow diagrams →](docs/ARCHITECTURE.md) ·
[Detailed technical documentation →](docs/project-intelligence/00_INDEX.md)

## Try the current service

Follow [first-run setup](docs/adding-projects.md#first-run-setup) to configure
roots and register a project without overwriting local files. For Context Pack
source retrieval, use Linux or WSL with `/proc/self/fd` and persist a project ID.
From the repository root in Bash:

```bash
npm ci
HOST=127.0.0.1 PORT=8770 npm start
```

Open `http://127.0.0.1:8770`. In another terminal, check
`curl http://127.0.0.1:8770/api/ready` before the
[first Context Pack request](docs/SERVICE_REFERENCE.md#task-context-pack).
Without `HOST`, the service listens on all interfaces. See the
[service reference](docs/SERVICE_REFERENCE.md) for Docker, health checks and troubleshooting.

## Roadmap

The [stabilization queue](docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06)
separates accepted fixes from proposals. The [active plan](.hermes/plans/2026-09-17_002050-project-intelligence-service-active.md)
keeps second-project verification and [release criteria](docs/development/hermes-development.md#release-criteria)
separate from architecture work. Results from a benchmark are not guarantees
of time or token savings on another project.

## Documentation

- [Vision](docs/VISION.md) — the author's experience and project direction.
- [Concepts](docs/CONCEPTS.md) — vocabulary, evidence levels and boundaries.
- [Architecture](docs/ARCHITECTURE.md) — current composition and future layers.
- [Current status](docs/CURRENT_STATUS.md) — checkpoint-backed capabilities.
- [Service reference](docs/SERVICE_REFERENCE.md) — current API and operations.
- [Documentation index](docs/README.md) — setup, integration and technical guides.
