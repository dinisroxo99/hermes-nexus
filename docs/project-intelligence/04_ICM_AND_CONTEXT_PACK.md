# ICM and Context Pack Design

> **Roundtable review v4:** REVISED — approved with refinements — 2026-09-17  
> Companion review: `reviews/04_ICM_AND_CONTEXT_PACK_ROUNDTABLE.md`


## Purpose

ICM provides a human-readable, versionable process layer.

Project Intelligence provides machine-derived knowledge of the current codebase.

The Context Pack can join both. ICM is optional: see the proposed
[support levels and standalone task resumption](icm-task-resumption.md).
The implemented Context Pack contract below is not a task-ID resolver.

## Implemented Step 2 contract

**Step 2.5 additive update:** bounded analysis now consumes the normalized
AnalyzerProvider layer. Existing schema/sections and selection policy remain;
`analysis` metadata adds provider/version, capabilities, language coverage,
snapshot binding, attempts and provenance. Symbol/reference sections retain
external trust labels and validated source lines. Missing operation support is
not_analyzed; partial language/operation coverage marks the pack incomplete.
External evidence is never authoritative. A separately enabled immutable
Serena/Python image now supplies real semantic symbols/definitions/references
through a snapshot-only Docker sandbox. The exact provider and runtime contract
is in `19_ANALYZER_PROVIDER_LAYER.md`; default native behavior is unchanged.

The HTTP route reads optional `SERENA_PYTHON_IMAGE` from trusted service config,
not the request body. It passes the existing composer a fixed Serena option.
The composer itself is unchanged: normalized evidence retains provider/version,
external trust, observed snapshot/revision association, existing source
reobservation, section bounds and no-store behavior. Unavailable/invalid/timed-out
Python analysis yields explicit attempts and incomplete/not_analyzed sections,
not a fabricated empty semantic graph. Definitions remain in the provider facade,
not a new Context Pack section. Mixed projects retain native provider priority;
trusted internal callers may require Python coverage explicitly.

`buildProjectTaskContext(request, options)` in `src/lib/task-context.js` is the
on-demand composer. HTTP exposure is **read-only**:

```text
POST /api/intelligence/projects/:projectId/task-context
```

The route ID must be an existing persisted project identity, not a project name.
Legacy ID-less records remain readable elsewhere but require explicit identity
assignment before this operation. No registry migration or identity generation
occurs. `worktree: {rootId, relativePath}` optionally selects a checkout through
the existing parent/worktree resolver; it never enrolls another project.

Request body:

```json
{
  "task": {"id": "task-1", "title": "Change One", "paths": ["src/one.ts"], "symbols": []},
  "workflowStage": {"id": "implementation", "contextPath": "icm/02-implementation/CONTEXT.md"},
  "includeExcerpts": false,
  "includeExecutionHints": true,
  "limits": {"files": 16, "symbols": 24}
}
```

`title` is required (1–200 characters); optional task `id` is at most 128,
`description` at most 2000, `paths` at most 32 entries of 1024 characters, and
`symbols` at most 8 names of 128 characters. Paths are relative, validated before
normalization, deduplicated and sorted. Unknown fields, including profile/model/
provider/routing inputs and a body-level projectId, are rejected. The body limit
is 64 KiB. The existing `{ok, data, message}` envelope and `Cache-Control: no-store`
are retained. Controlled failures use 400 for invalid input/budget, 404 for missing
or unavailable projects, 409 for ambiguity/worktree/observed-state conflicts,
413 for oversized bodies, and sanitized 500 for unexpected failures.

### Composition and relevance

The existing registry, revision reader, workspace matcher, Project ICM Index and
TypeScript/.NET extraction logic are reused. Optional `sourceFiles` input modes
let the existing ICM parsers and analyzers consume one bounded in-memory source
observation, without a second parser/index or persistent store. TypeScript runs
in an in-memory filesystem: external imports/config extends/plugins are not
loaded. Ordinary legacy analyzer/index callers retain their existing behavior.

Explicit file/directory paths and symbol names select targets; when both are
absent, bounded lexical matching uses task text. Direct graph neighbours can add
references, not transitive impact. Test candidates use explicit targets, direct
references or basename conventions and are labelled heuristic. Root canonical
documents remain available; localized documents follow task/workspace ancestry;
ADRs need explicit or lexical relevance. This is not a coverage guarantee.

When the bounded source snapshot contains `docs/CURRENT_STATUS.md`, task-context selection includes that exact path with the root canonical documents. Absence does not invent the path. No other `CURRENT_STATUS.md` path is canonical.

### Explicit path priority

For HTTP Task Context, Impact v2 and Task Brief, collection visits eligible
requested branches before unrelated subtrees. It uses canonical path order,
not request order, so the producers can compare the same bounded sources.
Priority does not bypass exclusions, nested project boundaries or scan limits.

Delivery is different. In `sections.files.items`, the Context Pack ranks targets
by their first normalized occurrence in `task.paths`, ahead of related files.
For example, with `["src/z.ts", "src/a.ts"]` and room for one file, `src/z.ts`
comes first **if both files were observed**. Reordering the request cannot
recover a source already lost during collection. Byte trimming removes optional
evidence before dropping explicit files from the end of the retained list.

Check `observation.incomplete` and `sections.diagnostics.items` together:

| Diagnostic | Interpretation |
| --- | --- |
| A source diagnostic for the target | Collection identified a specific reason. Preserve it rather than assuming the file is absent. |
| `explicit_path_not_observed` | No matching source was observed and no more specific reason was retained. |
| `explicit_path_file_section_limit` | The file section did not retain every observed match. |
| `explicit_path_pack_byte_limit` | The serialized pack budget removed a matching file. |

An explicit omission marks the pack incomplete. Diagnostics themselves are
bounded and can be dropped, including when `limits.diagnostics` is zero.
Absence from a pack is not proof of absence from the checkout.

### Explicit workflow context

The [ICM reference implementation](https://github.com/RinDig/Interpretable-Context-Methodology)
and [paper](https://arxiv.org/abs/2603.16021) describe stages with explicit
inputs, a process and inspectable outputs. Nexus selects the requested contract.
The caller decides whether the inputs are satisfied and the workflow may advance.

The optional top-level `workflowStage` selects one indexed `CONTEXT.md`
independently of workspace ancestry. Supply `id` and `contextPath`. The optional
fields `suppliedInputs`, `inputReferences`, `dependencyStages` and
`proposedTransition` enable the checks below.
The ID is a caller-provided label matching `^[a-z][a-z0-9-]{0,63}$`. The path
must be a canonical project-relative path ending in the exact filename
`CONTEXT.md` and pass the same source-boundary checks as other context paths.
Only the selected checkout's bounded ICM index and observed source bytes can
supply the document. Directory numbering has no routing semantics.

The request appears under `sections.documents.workflowStage` with
`declaredOnly: true`, `trust: "untrusted_request_text"` and a `sourceStatus`
of `indexed`, `unavailable` or `ambiguous`. An indexed stage has first priority
within the document count limit. Its retained item has
`provenance.reason: "requested_workflow_stage"`, a source path and SHA-256.
The usual `includeExcerpts` option controls text delivery. Check the returned
items for delivery, as the pack byte budget can evict an indexed document.
Unavailable or ambiguous stages and truncated excerpts mark the document
section partial. Item or byte omissions set `truncated`. Each of these cases
sets `observation.incomplete`, even when `limits.diagnostics` is zero.

The stage label and path identify the contract for selection and optional
checks. Source selection, workspace matching and execution hints continue
to use the task's own inputs.
The runtime owns execution and grants.

### Optional stage input check

Pass `workflowStage.suppliedInputs` to compare names with a stage declaration.
Omitting the field keeps the original response. An empty list explicitly
declares that the caller supplied nothing. For example, a review request may use
the following body.

```json
{
  "task": { "title": "Review the return value", "paths": ["src/scan.js"] },
  "workflowStage": {
    "id": "review",
    "contextPath": "icm/review/CONTEXT.md",
    "suppliedInputs": ["design"]
  }
}
```

The document can opt into this Nexus convention with a leading YAML header.
Existing prose needs no changes for ordinary selection.

```markdown
---
stage: review
requiredInputs: [design, tests]
---
# Review
Check the effect on callers.
```

Both lists allow up to 16 distinct names matching `^[a-z][a-z0-9-]{0,47}$`.
Names that would be redacted by the existing text policy are rejected. Send
identifiers only. Never include input contents or secrets. Invalid caller lists
return HTTP 400. The request names appear in sorted order under
`sections.documents.workflowStage.suppliedInputs` as untrusted request data.

With only input or reference checking, the first two `---` delimiter lines enclose a mapping
with exactly `stage` and `requiredInputs`. The first delimiter begins the file. The 2,048-byte
UTF-8 bound includes both delimiters and internal line endings. The stage must
match the request ID. Anchors, aliases, tags, duplicate names or keys, parser
warnings and unsupported fields invalidate the declaration. No additional
file is read. The check uses the indexed document in the observed snapshot.

Read `inputCheck` on the retained document with reason `requested_workflow_stage`.
The example returns the following fields even with excerpts off.

```json
{ "status": "missing", "required": ["design", "tests"], "missing": ["tests"] }
```

| Result | Meaning |
|---|---|
| `covered` | All declared names were supplied, including the case of an explicit empty requirement list. |
| `missing` | The sorted `missing` list names the unsupplied requirements. Additional caller names are allowed. |
| `unknown` | Only a reason is returned. The declaration is absent, incomplete, invalid, mismatched or the requested excerpt was truncated. |
| No stage item | No result is available. Inspect `sourceStatus` and document truncation for unavailable, ambiguous or omitted evidence. |

Unknown reasons are `no_declaration`, `incomplete_header`, `invalid_declaration`,
`stage_mismatch` and `truncated_excerpt`. Missing or unknown inputs mark the
document section partial and the observation incomplete, even with no diagnostics.
Removing the document for a count or byte limit also removes its check.
Other sections may independently make the pack incomplete.

The result inherits the stage document's path and SHA-256. It compares two
untrusted declarations. A name match alone says nothing about the artifact's
contents. See the [pinned comparison](../development/stage-inputs.md).

### Optional stage reference check

Pass `inputReferences` alongside `suppliedInputs` to compare SHA-256 digests with
files already in the selected project's bounded working tree observation.
For example, the following stage object uses a digest from d3-array v3.0.0.
It assumes a review declaration with `requiredInputs: [first]`.

```json
{
  "id": "review",
  "contextPath": "00-review/CONTEXT.md",
  "suppliedInputs": ["first"],
  "inputReferences": [
    {
      "name": "first",
      "path": "src/ascending.js",
      "sha256": "0ffaba50734cb6bb27ed1d515a2afa6c136d5235a19a97b1996c973f1b51b5f9"
    }
  ]
}
```

Each entry must contain exactly these three fields. Use at most one entry
per supplied name, a canonical allowed project-relative source path of at most
1,024 characters, and 64 lowercase hex digits. The digest covers the original
file bytes, including line endings. Invalid paths, paths requiring redaction,
unknown names, duplicate bindings and malformed digests give HTTP 400. A valid
reference never adds a task path, expands the observation or causes a file read.
Neither declaration changes grants, runtime profile selection or transitions.

On v3.2.4 the above request adds the following result under the retained
stage document's `inputCheck.references`.

```json
[{ "name": "first", "status": "mismatch" }]
```

`inputCheck.status` still reports name coverage. Check each reference before
relying on a handoff. A covered name can have a mismatching digest. Results
are ordered by required name. Extra supplied names do not trigger comparisons.
Omit `inputReferences` for the previous behavior. An explicit empty array
requests a comparison without any bindings.

| Reference status | Interpretation |
|---|---|
| `match` | Exact path and equal digest in the observation. |
| `mismatch` | Exact path and different digest. This establishes a content difference, with no inference about which version is newer. |
| `unknown` | Evidence is insufficient. Read the row's `reason`. |

Unknown reasons include `not_supplied`, `no_reference`, `not_observed`,
`ambiguous_stage` and `ambiguous_path`. The two existing Nexus name comparison
keys detect competing spellings of a leaf or ancestor among observed paths.
Matching always requires the exact path. Absent, skipped, excluded and
over-budget files all produce `not_observed`. The check cannot distinguish
absence from exclusion or rule out an unseen alias. If the stage itself is
unavailable, omitted or has an unknown declaration, there is no reference list.

Any mismatch or unknown row makes the document section partial and the
observation incomplete. The list is removed with its stage item during budget
trimming. The request metadata carries `inputReferencesSha256`, the SHA-256 of
the compact JSON array sorted by name with each object in `name`, `path`,
`sha256` order. This binds the request without echoing paths, digests or file
contents in the reference results. Existing source selection and provenance
rules still apply to independently selected files. The caller retains
responsibility for artifact identity, relevance, permissions and execution.
See the [comparison across four revisions](../development/stage-references.md).

### Optional stage dependency check

Include `workflowStage.dependencyStages` to check the prerequisites reachable
from the selected stage. Omit it to preserve the preceding behavior. An empty
array binds only the selected stage, so a self-reference can still be detected.

```json
{
  "workflowStage": {
    "id": "review",
    "contextPath": "icm/review/CONTEXT.md",
    "dependencyStages": [
      { "id": "prepare", "contextPath": "icm/prepare/CONTEXT.md" }
    ]
  }
}
```

Bind up to 15 additional stages. Each binding must have exactly `id` and
`contextPath`. The same stage naming and path rules apply. IDs and paths must
be unique across all bindings including the root. Redacted IDs or redacted
additional paths are invalid. Malformed requests return HTTP 400. The request
metadata includes `dependencyStagesSha256`, the SHA-256 of compact JSON sorted by
ID with keys in `id`, `contextPath` order. Binding a document never selects its
body, expands a task path or causes a read. Normal selection can include it
independently.

Each reachable contract must explicitly declare its prerequisites. For example,
the review document could start with this header.

```markdown
---
stage: review
requiredInputs: []
dependsOn: [prepare]
---
# Review
```

In the prepare document use `stage: prepare` and `dependsOn: []` for a leaf.
The existing header and YAML restrictions apply. Up to eight distinct stage
IDs are allowed per list. A two-field header can still supply an input check
but leaves dependencies unknown. Each reachable binding needs one indexed
context document at the exact observed path with the matching stage ID.
No stage is discovered by guessing a directory or reading prose.

Read `dependencyCheck` on the retained stage item. It disappears with that
item on count or byte eviction. An unavailable or ambiguous root has no item.

| Status | Evidence |
|---|---|
| `acyclic` | All reachable declarations resolved and no path returned to an ancestor. |
| `cycle` | `cycle` lists the first closed path in depth-first order with sorted prerequisites. Other branches may still have issues. |
| `unknown` | Some evidence was unavailable and no cycle was proved. |

Outside a proven cycle, `cycle` is null. The sorted `evidence` array reports each
resolved ID, source SHA-256 and sorted `dependsOn` list once. Unreachable bindings
are ignored. The first 16 unresolved IDs and reasons appear in `issues`, sorted
by ID. Check `issueCount` and `issuesTruncated` for overflow. Reasons include
`missing_binding`, `not_observed`, `ambiguous_document`, `ambiguous_path`,
`missing_dependencies` and the input declaration errors above. A truncated
root excerpt yields no graph evidence. An absent observation cannot establish
that a file is missing on disk.

Cycles and unknowns mark the section partial and the observation incomplete.
Input and reference checks remain separate. The result describes untrusted
declarations only. Hermes retains responsibility for execution, grants and
transitions. See the [paired dependency study](../development/stage-dependencies.md).

### Optional stage transition check

Set `workflowStage.proposedTransition` to a single destination binding. The
selected stage is the source. For example, this fragment asks whether the
two contracts explicitly declare a transition from review to verification.

```json
{
  "workflowStage": {
    "id": "review",
    "contextPath": "icm/review/CONTEXT.md",
    "proposedTransition": { "id": "verify", "contextPath": "icm/verify/CONTEXT.md" }
  }
}
```

In `icm/review/CONTEXT.md`, list the destination under `nextStages`.

```markdown
---
stage: review
requiredInputs: []
nextStages: [verify]
---
# Review
```

In `icm/verify/CONTEXT.md`, list the source under `previousStages`.

```markdown
---
stage: verify
requiredInputs: []
previousStages: [review]
---
# Verify
```

The optional lists use the same YAML restrictions, stage IDs and eight-entry
bound as `dependsOn`. Each declaration still needs `stage` and `requiredInputs`.
When checking a transition, the parser accepts all three list fields. Omitting
the proposal preserves the existing strict field rules. A dependency never
implies a transition. A proposal never adds a dependency binding.

Only `id` and `contextPath` are accepted in the proposal. Both bindings must
pass the existing path, ID and redaction rules. Reusing an ID or a path from
the source or dependency bindings requires the exact same pair. This permits
an explicit self-transition. Invalid requests return HTTP 400. Request metadata
includes `proposedTransitionSha256`, the SHA-256 of compact JSON with keys in
`id`, `contextPath` order. The proposal causes no additional file reads and
does not select the target body.

Inspect `transitionCheck` on the retained source item.

| Status | Meaning |
|---|---|
| `declared` | Both directional lists explicitly include the other endpoint. |
| `contradicted` | Both lists are available and at least one excludes the other endpoint. An empty list excludes every stage. |
| `unknown` | At least one endpoint lacks sufficient evidence, even if the other endpoint explicitly excludes the transition. |

`from` and `to` identify each endpoint and include its observed SHA-256 when
available. Each reports either a Boolean `listed` or a `reason`. Missing lists
produce `missing_next_stages` or `missing_previous_stages`. The same observation,
ambiguity and declaration checks as for dependencies apply. A truncated source
excerpt prevents a verdict. If the source item is unavailable, ambiguous or
evicted, there is no `transitionCheck`. Inspect the section's `sourceStatus`
and truncation metadata.

Both `unknown` and `contradicted` make the section partial and the observation
incomplete. A declared pair can coexist with a cycle, missing inputs or a
stale reference. Only Hermes can advance the workflow or grant access. See the
[paired transition study](../development/stage-transitions.md).

### Versioned output and provenance

The pack contains `schemaVersion: 1`, `analysisVersion: "task-context-v1"`,
`contextPackId`, `projectId`, a relative project locator, safe `revision`,
`observation`, `limits`, `sections` and expansion hints. Sections are `task`,
`policy`, `workspaces`, `documents`, `constraints`, `files`, `symbols`,
`references`, `tests` and `diagnostics`. Each has `items`, `limit`, `truncated`,
`status` and producer/project/revision provenance. Content-bearing items have
source metadata and relevance reasons; file evidence includes a relative path
and SHA-256. Public symbol references hash bounded analyzer identities instead
of exposing internal absolute IDs. Unknown exact symbol lines are `null`.

Trust classes distinguish fixed `trusted_policy`, `canonical_fact` declarations,
`derived_analysis`, `untrusted_repository_text` and `untrusted_request_text`.
Matched workspace constraints carry `declaredOnly: true`. When the request
sets `includeExecutionHints: true`, each retained constraint may also carry
`executionHints.requiredExecutor` and `executionHints.recommendedReviewers`.
These are the identifiers declared by the workspace's validated `AGENT.md`
front matter, with the constraint's existing manifest path and SHA-256
provenance. Overlapping matches can produce separate declarations for the same
task path. A valid matching manifest is required for each hint, and the existing
constraint and pack byte limits apply. The flag defaults to `false` and accepts
only a JSON boolean. Runtime profile resolution and execution authorization
remain the caller runtime's responsibility. Canonical Markdown titles and
excerpts remain untrusted repository text.
Ambiguous workspace/document identities are rejected; diagnostics and selected
results are deterministically ordered before public truncation.

### Bounds

| Section | Default | Maximum |
|---|---:|---:|
| Files | 16 | 32 |
| Symbols | 24 | 64 |
| References | 32 | 64 |
| Tests | 8 | 16 |
| Workspaces | 8 | 16 |
| Documents | 8 | 16 |
| Constraints | 16 | 32 |
| Diagnostics | 20 | 40 |

Task and fixed policy sections have fixed bounds. Numeric section requests are
clamped to non-negative integer limits; zero omits that section's items. Matched
paths and preconditions are bounded to eight per item. Excerpts are off by
default; opt-in excerpts use the first 12 lines and at most 512 UTF-8 bytes, with
common sensitive-pattern redaction. They are not full-file or symbol-centered
expansion. The default **compact serialized pack** budget is 64 KiB; `maxBytes`
is clamped to 16–128 KiB. Optional evidence is trimmed in a fixed order, with
honest truncation; a mandatory header that cannot fit is rejected. HTTP envelope
and pretty-print overhead are outside that compact-pack budget.

Source collection is capped at depth 8, 10,000 entries plus an overflow probe,
500 accepted files, 128 KiB per file and 4 MiB read bytes per observation (a
single extra byte can probe file growth). Rejected binary reads consume the
budget too. Collection runs twice to detect observed changes. Oversized
directories are omitted instead of retaining an enumeration-order-dependent
subset. Sensitive paths, symlinks, unsupported extensions, nested Git boundaries
and registered subprojects are excluded; both canonical-parent and selected-
worktree registrations contribute boundaries. Raw internal Git paths are absent.

Opened files and directory anchors are verified through kernel descriptor paths
before content reads. **Source collection currently requires Linux/WSL with
`/proc/self/fd`; unavailable descriptor verification fails closed**, yielding
partial metadata-only results rather than falling back to raceable path checks.

### Revision, determinism and limitations

Git state and bounded source observations are compared before/after composition;
observed changes reject the pack. Dirty, unborn, non-Git and unavailable states
retain explicit status and never masquerade as a clean committed snapshot.
`observation.basis` is `working_tree`; cache reuse is disabled for every state.
The observation source digest covers only collected sources, **not** the whole
worktree and not a new project identity or Git dirty-state fingerprint.

Equivalent normalized inputs and unchanged observed state produce byte-identical
pack JSON. `generatedAt` is deliberately `null`; volatile revision `capturedAt`
is excluded. Transport time may be conveyed by HTTP Date. This refines the older
timestamp sketches below without changing the Step 1 revision-reader contract.

There is no atomic whole-repository snapshot or analyzer wall-clock guarantee.
Source caps can omit relevant evidence; inspect truncation/incomplete flags.
Secret-pattern redaction is defense in depth, not a complete DLP system. Symbol
support is inherited from TypeScript/JavaScript and .NET analyzers, plus optional
sandboxed Serena/Python. Mixed-language snapshots retain native priority and
explicit partial coverage; unsupported languages have file/document evidence only.
Expansion means resubmitting narrower paths/symbols or opting into bounded
excerpts. Automatic stage inference, transition checks and workflow execution
remain outside this explicit selection contract. There is no expansion endpoint,
persistent Context Pack cache, LLM/provider routing, agent selection, scheduler or Hermes runtime.
Impact v2 has its own bounded service and HTTP operation. It leaves the Context Pack
contract and budget unchanged. See [current status](../CURRENT_STATUS.md) for
the separate Effective Scope, conflict comparison and guarded execution boundaries.

The remaining proposed APIs, richer tiers and output sketches in this document
describe the longer-term architecture, not the shipped Step 2 interface.

## ICM responsibilities

ICM should describe:

```text
stage
inputs
process
outputs
constraints
success criteria
handoff
references
```

ICM should not describe:

```text
specific provider
specific LLM
worker PID
runtime retry loop
GPU allocation
```

## Canonical document roles

### `AGENTS.md`

Bootstrap/project-level working instructions understood by the runtime.

### `AGENT.md`

Structured agent/workspace contract.

Front matter is intended to be machine-readable and enforceable.

### `PROJECT.md`

Stable project description / boundaries.

### `CONTEXT.md`

Stage/process routing and localized context.

### ADRs

Explicit architectural decisions and rationale.

## Proposed ICM resolver API

**PLANNED**

Internal service surface:

```text
discoverIcm(project)
parseIcmDocument(path)
buildIcmIndex(project)
resolveIcmStage(project, task)
validateIcm(project)
```

Suggested external operation:

```text
GET /api/intelligence/projects/:project/icm
```

or equivalent versioned route consistent with the current API.

Do not implement a new route shape until the current route conventions are re-read.

## Context Pack

The Context Pack is the main token-efficiency mechanism.

Input:

```text
task
project
git revision
ICM stage
requested symbol/module
profile
```

Derived evidence:

```text
relevant symbols
direct references
bounded graph
impact
affected tests
architecture rules
current task conflicts
relevant project history
```

Output:

```json
{
  "projectId": "...",
  "revision": "...",
  "taskId": "...",
  "stage": "...",
  "summary": "...",
  "constraints": [],
  "symbols": [],
  "files": [],
  "impact": [],
  "tests": [],
  "decisions": [],
  "history": [],
  "scopeHints": {}
}
```

## Bounded-context rules

1. Never return the complete graph by default.
2. Respect per-section limits.
3. Prefer symbols and evidence over raw full files.
4. Include file/line references when possible.
5. Expand on demand.
6. Mark the Git revision used to construct the pack.
7. Mark confidence/source for derived claims.
8. Do not include unrelated project memories.
9. Do not use historical memory as proof of current code state.

## Context Pack tiers

### FAST

Use for small tasks.

```text
task
+ local symbols
+ direct constraints
+ direct tests
```

### STANDARD

Use for most feature work.

```text
FAST
+ direct/transitive impact
+ relevant ADRs
+ ICM stage
+ conflict hints
```

### DEEP

Use for high-impact architecture/refactors.

```text
STANDARD
+ broader graph
+ historical incidents
+ multiple affected modules
+ richer review requirements
```

## Acceptance criteria

- deterministic for the same repository revision and inputs;
- bounded by configured limits;
- no unrelated project context;
- every code-derived assertion tied to current revision;
- does not require an LLM to discover basic project topology;
- can be consumed by multiple profiles without rebuilding the same analysis.

## Provenance and untrusted context

Every Context Pack section should retain source metadata.

Repository text/tool output is content, not runtime policy.

Context construction should label:

```text
trusted policy
canonical project facts
derived analysis
historical observations
untrusted repository/tool text
```

See `31_THREAT_MODEL_AND_TRUST_BOUNDARIES.md`.

## Adaptive evidence for localized edits

The opt-in [behavior brief](../development/paired-behavior.md) selects prior examples, edge cases
and restricted signatures for a named JavaScript or TypeScript module. It binds a separate bounded
snapshot to the registered project, revision and target. A matching assertion is a heuristic about
existing behavior. Each item retains a path, line, content hash and reason. Missing coverage remains
explicit. The original task controls which behavior should change and the operator controls the grant.

The edit comparison uses the internal producer directly. Default Context Pack sections, HTTP
contracts, provider preferences and runtime permissions remain unchanged.

## Cache/invalidation

Context Pack reuse follows `35_CACHE_AND_DERIVED_STATE.md`, including dirty-worktree handling.
