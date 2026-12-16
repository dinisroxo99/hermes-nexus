# Compare two task scopes

`POST /api/intelligence/projects/:projectId/task-conflicts` compares two proposed task intents against
fresh project evidence. Its response identifies observed file overlaps and which tasks produced them.
A single request can compare tasks planned on one clean linked checkout or on independently observed
sibling worktrees of the same registered project and repository. Each scope binds its own checkout
and commit. Sibling commits may differ.

The [paired merge evaluation](task-conflict-evaluation.md) compares these
recommendations with actual Git merges in both directions. In that sample
all nine serialization alerts identified shared writes, and five of those
merges conflicted. Five other conflicts had no severity. Check `status` and
`reasons` before using an empty result.

## Request

Supply exactly `left` and `right`. Each value is a request for the existing
[effective-task-scope endpoint](../effective-task-scope-http-route.md). Use two different task IDs.
The route validates both requests before building either scope. It takes the project ID from the URL
and produces its own Context Packs, Impact observations and scope classifications.

For example, the following Bash example compares two proposed changes to the same file on a clean
linked worktree. Set the project ID, root, relative checkout and target to values in your registry.

```bash
url='http://127.0.0.1:8770/api/intelligence/projects/PrJ_Example'
locator='{"rootId":"dev","relativePath":"checkout-feature"}'
target='src/orders.ts'

pack=$(jq -n --argjson tree "$locator" '{task:{title:"Observe revision"},worktree:$tree}' |
  curl --fail-with-body -sS -H 'Content-Type: application/json' --data-binary @- "$url/task-context")
rev=$(jq -ce '.data.revision | select(.status == "available" and .isLinkedWorktree and .dirty == false)
  | {status,commitSha,branch,dirty,isLinkedWorktree,repositoryId:.repositoryIdentity,worktreeId}' <<<"$pack")
jq -n --argjson rev "$rev" --argjson tree "$locator" --arg path "$target" '
  def intent($id): {task:{id:$id,title:$id,paths:[$path]},worktree:$tree,expectedRevision:$rev,
                    includeTests:true,changeSemantics:{category:"local_implementation"}};
  {left:intent("fix-order"),right:intent("refactor-order")}' |
  curl --fail-with-body -sS -H 'Content-Type: application/json' --data-binary @- "$url/task-conflicts"
```

Use the registered link's own locator and separately observed revision for each side of a sibling
comparison. When the registered project is already the selected checkout, omit the worktree locator
from the Context Pack lookup and include its registered locator in the two scope requests.

## Reading the evidence

| Same-snapshot overlap | Severity | Interpretation |
| --- | --- | --- |
| WRITE with WRITE or RESERVED | high | Serialize or replan the overlapping work. |
| WRITE with WATCH | warning | Revalidate the dependency before combining the changes. |
| Other shared classifications | info | Inspect the cited path if relevant to the change. |

Each result orders the task IDs and category pairs deterministically. A shared binding identifies
a single observation. For siblings, `binding` is null and `scopeBindings` records the two separate
revisions and snapshot tokens. `dimensions` reports which of the file, dependency and declaration
comparisons produced evidence. A structural provider witness identifies a structural relation.
A semantic provider witness retains its provider identity, semantic basis and trust label.

### Comparing sibling worktrees

| Observed facts | Finding |
| --- | --- |
| Both tasks explicitly write the same path and both Impact observations retain identical file bytes | High severity, with the shared SHA-256. |
| Two distinct commits contain different observed bytes at a path both tasks explicitly write | Warning with `basis: "same_path_distinct_content"` and the two hashes in task order. Revalidate before merging. |
| A task writes a consumer that the other task classifies as WATCH | Warning when both snapshots independently show reverse impact from the same explicit origin and both endpoint hashes agree. |
| A task writes a file retained only as transitive IMPACT | Informational when both snapshots independently corroborate the attributed reachability. |
| No shared bytes or corroborating relationship is available | No cross-snapshot dependency is established. |

After constructing both sibling scopes the service re-observes each checkout. It checks the project,
locator, full revision identity and snapshot token. A changed binding yields HTTP 409
`impact_sources_changed`. Where dependency corroboration is needed, the same read queries the
other task's origin paths. A request performs at most two additional Impact observations.

For example, task A writes `src/one.ts` and task B writes `tests/one.test.ts`. When Impact
on A's snapshot finds that the test imports `one.ts`, the service queries Impact for the same
origin in B's checkout. It accepts the second observation only if the project, locator, commit,
worktree identity, snapshot token and requested origins match its binding. The consumer hash must
match B's explicit target and both observations must agree on the origin hash. A tsconfig change
that redirects an unchanged import to another file can therefore remove this finding. A dependency
record cites the origin, endpoint hashes, provider and witness IDs from each observation. The
distance is one for a direct edge. For larger distances Impact retains an attribution and the final
edge witness. The response does not reconstruct the intermediate graph.

If both tasks declare the same symbol, a WRITE/WRITE row can also report `declarations`. The
service reuses the declaration witness already accepted for each task's ETS, including its path,
unique name, source hash and snapshot-specific declaration ID. A shared-snapshot match requires
the same declaration ID. IDs on distinct snapshots are local to their snapshot, so the comparison
requires an independently witnessed unique declaration of that name in the same byte-identical
file. Two different declarations in the same file still produce a file-level WRITE overlap.

`revalidation.distinctCommits` reports whether the two compared revisions differ. Any such
result requires revalidation. Each finding describes those bounded observations only. No merge base,
future merged tree or scheduling authorization is inferred. Missing, partial or truncated evidence
cannot establish safety. The service retains up to 16 paths, highest severity first, plus the total
count and truncation flag. Task scheduling and tool permissions belong to Hermes.

The request and existing overlap fields are compatible with the first comparison API. The result
now identifies `task-conflict-comparison-v2` and adds `dimensions`, `revalidation`, and optional
dependency or declaration citations on positive overlap rows.

### Preventive advice when scope analysis is inconclusive

The HTTP response can include `sharedPathAdvisory` when a scope exceeds its
binding budget or Impact cannot evaluate it. Both tasks must declare the
same exact permitted path in clean, revision-bound linked worktrees of one
project and repository. The service rechecks both snapshots before returning
advice. A changed binding at that check fails the request with HTTP 409.
Stale, mismatched, dirty, main-checkout, operation and symbol intents do not
qualify. Redacted and excluded paths are omitted.

```json
{
  "kind": "shared_declared_paths",
  "declaredOnly": true,
  "trust": "untrusted_request_text",
  "revalidationRequired": true,
  "paths": [{ "path": "src/one.ts", "observedOnBoth": true }],
  "totalPaths": 1,
  "truncated": false
}
```

Treat paths as untrusted display text. At most 16 are returned in lexical
order. `observedOnBoth` means both Impact targets retained source hashes.
Those hashes need not match. If a target lacks a source and collection hit
`source_limit`, the path can still appear with `observedOnBoth: false`.
Its existence is unknown. A missing source without that limit is excluded.

The result stays `not_evaluated` with `severity: null`, empty overlaps and
`recommendedAction: "reobserve"`. The advisory establishes neither a write
nor a Git conflict. It never grants access or directs Hermes to serialize
tasks. Its absence cannot establish safety. See the [merge evaluation](shared-path-advisory.md).

An [offline edit comparison](edit-range-evaluation.md) tested whether two
complete drafts could lower the priority of a subset of these advisories.
The endpoint accepts the same task intents as before. Keep proposed file
contents out of the request. The experiment leaves all runtime decisions
and serialization recommendations unchanged.

A [follow-up draft study](draft-drift-evaluation.md) compared the declared
files and proposed contents with the actual Git objects on each side.
Rechecking the final commits recovered conflicts that an earlier draft
could not reveal. This is a local benchmark. The endpoint does not receive
drafts or inspect other tasks' branches.

The [final interval study](final-range-evaluation.md) compared a single
enclosing interval with separate edits read from the exact final Git
objects. Both simulations preserve serialization and keep priority when
evidence is incomplete or ambiguous. They run in disposable benchmark
fixtures. They add no API fields, live scheduling behavior or permissions.

The [clean merge study](merge-contract-evaluation.md) found two pairs
where separated edits broke a contract only in combination. A clean Git
merge establishes textual compatibility alone. Preserve the existing
advisory and distinguish failures in either task from failures introduced
by their interaction.

An [offline coverage experiment](selection-evaluation.md) selected
executable checks from the original tree before merging. Keeping checks
that reached either changed line preserved the observed failures on the
sample. Missing coverage remains unknown. The endpoint accepts no test
code, coverage profiles or proposed file contents.

The [coverage fallback study](fallback-evaluation.md) checked insertions,
moves and edits across four files. A profile can lose the only failing
check while retaining the correct revision and source hashes. The study
ran the entire affected suite on a mismatch with trusted coverage. An
absent executable contract still leaves the outcome unknown.

In the [timing experiment](timing-evaluation.md), only intact coverage in
d3-array saved time consistently across two processes. No strategy paid
for profiling in the first batch. Reducing the number of checks alone
does not establish an elapsed time saving or justify a scheduling change.

The [Git read experiment](blob-evaluation.md) reused verified source
bytes within one clone and batch. Every module lookup still checked the
requested tree, path and mode. Each execution rebuilt the VM and module
graph for its tree. Reuse saved time with full and selected checks on both
libraries. These measurements do not change the live conflict policy.

The [tree lookup experiment](tree-evaluation.md) replaced per-module
Git queries with one bounded listing at a time. Invalid listings and
missing entries require individual queries. All four strategies used
the same clone, tree, path, mode and blob evidence for each requested
module and repeated the full contracts in fresh VMs per tree.

The [listing limit experiment](limit-evaluation.md) confirmed fallback
one entry or byte above the limits. Remembering an overflow only removes
the second listing attempt for the same clone, tree and source directory
in that batch. The reader still checks each requested path in Git.
All observed failures survived the split into independent check groups.

The [explicit path comparison](explicit-path-evaluation.md) used the
original module names as hints for each tree. New dependencies and
missing paths triggered exact queries. Stale candidates disabled the
whole listing. Including discovery, this beat both alternatives in four
of six Ramda scenarios and none on d3-array. Conflict alerts, contract
selection and worker grants remain unchanged.

The [cross-task study](path-reuse-evaluation.md) retained only original
module names and their identity key. Each task still read the requested
trees and reran all checks. Reuse consistently saved time on Ramda only.
Neither task scope nor conflict decisions use these experimental hints.

When [tasks alternated between module graphs](alternating-path-evaluation.md),
one slot evicted four times per sequence. Two slots served three hits
and still used exact queries for new imports. The shared byte limit
covers both the serialized identities and the original paths.

The [directory comparison](tree-policy-evaluation.md) verified the same
edits after adding unrelated files. Recursive listing won most rounds
when the directory fit. Above either limit all 25 attempts per sequence
fell back to individual queries. Two path lists avoided those failed
attempts while preserving exact reads for new imports.

The [adaptive reader](overflow-switch-evaluation.md) used the first
valid listing for the base visit. A confirmed overflow switched the
sequence to two path lists, reducing rejected attempts from 25 to one.
Changing the base discarded both lists and the decision. A real Git
response beyond the detection buffer triggered individual lookups
and a retry on the next task. The study leaves conflict scoring and
Hermes scheduling unchanged.

The [larger probe](bounded-confirmation-evaluation.md) confirmed
overflow with a complete 72 KiB reply. The 64 KiB limit for using
listing entries stayed in place. At 73,729 bytes both adaptive readers
fell back to exact lookups on every visit. No partial listing could
change the decision for a later task.

The [single-task fallback](task-fallback-evaluation.md) skipped four
optional listings only after an interrupted base probe exhausted its
buffer. The next task probed again. It saved 20 calls in five tasks
when every tree exceeded the limit. In the mixed control, skipping
four usable listings added 68 calls on Ramda. This remains offline.

The [path collection study](task-paths-evaluation.md) resolved names
from the initial exact reads in each later Git tree. In the same
mixed control it recovered those 68 calls. Each task discarded the
list after use. New imports still required exact queries. No change
was made to conflict scoring or scheduling.

The [confirmed overflow study](confirmed-paths-evaluation.md) reused
the base paths across tasks only after a complete overflow and a
successful batch. A failed check against the reference forced the
retry to collect paths again. This reduced the first Ramda task from
105 to 86 Git calls. Neither library met the timing threshold for
five alternating tasks against the previous adaptive reader.

The [bounded batch study](batch-blobs-evaluation.md) grouped Git object
reads within each clone and task. It reduced Ramda blob invocations
from 308 to 67 across five tasks. A damaged batch supplied no bytes
to the VM. The reader retried requested IDs individually. All 28,800
contract outcomes matched. No change was made to the Git merge oracle
or the conflict predictor.

The [shrinking graph study](shrinking-graphs-evaluation.md) used clean
merges that removed imports on one side and broke contracts on the
other. It retained every negative result across both merge directions.
Stopping speculative reads in the affected clone halved unused bytes
for batches that fit. The timing advantage over fixed groups of 24
did not repeat. The reader remains an offline experiment.

The [byte sizing study](sized-blobs-evaluation.md) used live Git tree
metadata to bound each batch including its framing. The new reader
avoided output overflow in all six cases. Incomplete listings forced
exact path resolution. Mismatched sizes invalidated the whole batch.
The same module evidence and verdicts were preserved in both merge
directions. The Git merge oracle and conflict scoring remain unchanged.

The [on-demand read study](demand-blobs-evaluation.md) compared edits
that drop an import with controls that retain it under a local alias.
All readers preserved the contracts and ordered evidence. Separating
large objects saved bytes on shrinking graphs and added calls in the
timed cases. The additional Ramda probe shows why replay must account
for pending bytes from earlier replies in the same visit.

The [object position study](blob-position-evaluation.md) moved large
objects to the ends of the packing order without changing tree
listings, demand or contract evidence. This avoided pending payload
blocks in the padded Ramda cases. Neither pinned project had a
regular JavaScript source file at the cutoff without padding.
Conflict scoring and the installed plugin remain unchanged.

The [public graph inventory](natural-graphs-evaluation.md) inspects
bare Git stores without linking or evaluating upstream modules.
Seven PDF.js roots reached a shared large pair within the volume
limits. Their nested paths are outside the current contract grammar.
Static reachability alone does not establish a conflict, an observed
read order or a passing contract.

The [import order comparison](import-order-evaluation.md) modeled
single visits on the seven bounded graphs. A change of traversal
order changed which policy predicted the fewest reads. The replay
uses only saved metadata. It adds no observed execution, contract
outcome or conflict evidence to a task.

The [blocked group experiment](reconsider-groups-evaluation.md)
reconsidered the remaining objects after an individual read. The
four packing policies all saved calls on the saved orders. An
additional test shows that admitting one group can block another.
This option stays off by default. Each visit keeps its own pending
objects and no contract result is reused.

## Repository example

In a disposable registered clone of Hermes Nexus at `8f8aa98d1793b4270bdfcd1515f09bf8f0380791`,
two task IDs targeted `src/lib/effective-task-scope-policy.js` in the same clean linked worktree.
The comparison reported a high-severity WRITE/WRITE overlap there and an informational WATCH/WATCH
overlap in `src/lib/effective-task-scope-adapter.js`. Its overall status was `incomplete`: the
Context Pack and Impact both reported incomplete coverage, and RESERVED remained incomplete.
