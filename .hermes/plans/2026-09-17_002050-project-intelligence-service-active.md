# Project Intelligence Service — Active Implementation Plan

## Current checkpoint

Use the [implementation snapshot](../../docs/CURRENT_STATUS.md#implementation-snapshot)
for delivered functionality and [coordination status](../../coordenacao/STATUS.md)
for handoffs. This plan tracks delivery and architecture separately. Earlier
step descriptions are not a list of outstanding implementation tasks.

### Existing delivery track

The 2026-12-16 priority remains completing the local Hermes integration and
validating delivery on real projects. This is separate from architecture design.
Use the [development release criteria](../../docs/development/hermes-development.md#release-criteria).
Check actual profile registration, the service revision and task handoff
before extending functionality. Verify the complete path from a real
assignment to a tested patch, including negative checks and independent
review. Preserve existing grants, profile exclusions and deployment
boundaries. Defer secondary optimizations until the release checks pass.

The [installed development checkpoint](../../docs/development/hermes-development.md#installed-development-checkpoint-2026-12-16)
records six verified profiles, a native Kanban tester session, a guarded
patch and independent acceptance on d3-array. The full proof on a second real
project remains pending and is independent of NEX-ARCH-06a. It needs a named,
authorized project, revision, task and operational scope. Verify the whole
assignment-to-patch flow without changing profile settings. Record which
handoffs require operator action. Include stale identity, competing intent,
out-of-scope checks and the recovery checks in the release criteria. The local
stabilization promotions do not substitute for this proof. Keep deployment
and unattended runtime enforcement separate from these development proofs.

### Architecture evolution — NEX-ARCH-01 / NEX-ARCH-02

The [approved direction](../../docs/project-intelligence/03_TARGET_ARCHITECTURE.md#approved-direction--nex-arch-01)
supersedes fixed specialist profiles as product direction, not as the existing
delivery baseline. [NEX-ARCH-02](../../coordenacao/tarefas/NEX-ARCH-02.md) completed
Plan in M4: the operator reported a favourable final independent review and
approved the [logical contract](../../docs/project-intelligence/icm-task-resumption.md).
[NEX-ARCH-03](../../coordenacao/tarefas/NEX-ARCH-03.md) is complete: the operator
accepted the commit-only verified reference (`b299cc82`).
[NEX-ARCH-04](../../coordenacao/tarefas/NEX-ARCH-04.md#aceitação-do-operador) is
implemented and formally accepted at `e134e2d`, with 82 baseline suite failures
retained on record.
[NEX-ARCH-05](../../coordenacao/tarefas/NEX-ARCH-05.md#aceitação-do-operador) is
complete and formally accepted for cuts A–D at `f5f94db`, based on local
validation and independent review. The local suite retains eight pre-existing
failures in its CRLF record; the same cases passed on the M6 LF replica. Remote
CI Lite #234 passed at `0be785e` according to the operator; it does not
validate stabilization. No publication or rollout.
The operator closed [NEX-STAB-01](../../coordenacao/tarefas/NEX-STAB-01.md#encerramento-no-âmbito-localgit)
at `2fb1616` for the current local/Git scope. The in-memory receipt limitation
is deferred, not corrected. The scoped M6 Git publication GO does not authorize
push, remote CI, rollout, or production use.
[NEX-STAB-02](../../coordenacao/tarefas/NEX-STAB-02.md) is closed and accepted at
`92ce1bc` for the M2 functional scope. The [Context Pack contract](../../docs/project-intelligence/04_ICM_AND_CONTEXT_PACK.md#explicit-path-priority)
distinguishes collection order from delivery and documents bounded omissions.
The two commits match the validated delta; the 94 focused tests, `npm run check`,
and independent review were reused.
The scoped Git publication GO is not authorization to push or deploy. See the
[accepted stabilization record](../../docs/project-intelligence/09_IMPLEMENTATION_ROADMAP.md#stabilization-before-nex-arch-06)
for the subsequent diagnosis, local promotions and NEX-STAB-05 documentary
decision. None of these reopens the NEX-ARCH-04/05 acceptances.
The [NEX-ARCH-06 handoff](../../coordenacao/tarefas/NEX-ARCH-05.md#passagem-de-trabalho-para-a-nex-arch-06)
is prepared but not started. The next architectural step is 06a (inventory).
Starting it requires new authorization; collecting evidence on real projects
requires explicit project scope. Use the inventory before reviewing the
provider contract or migrating providers. Follow the
[coordination status](../../coordenacao/STATUS.md) for separate gates.
The [modular migration and task sequence](../../docs/project-intelligence/modular-migration.md)
do not renumber the historical steps below. Concrete mechanisms, code, tests,
installation, measurements and external-project access remain separately gated.
The missing second-project receipt blocks existing delivery, not this design
task; the design task cannot replace it or the remaining release criteria.

### Historical evaluation and implementation evidence

The earlier Step 9 comparisons are retained as evidence.
See the [current evidence and gaps](../../docs/CURRENT_STATUS.md#development-checkpoint-2026-12-16)
and [paired results](../../docs/development/paired-repository-results.md). The initial scope covers
30 dependency and test-selection questions on two revisions, a five-question Hermes subset,
an opt-in static import brief and explicit ICM context selection. Preserve the earlier fixture
and its acceptance criteria for comparisons.

The [paired edit study](../../docs/development/paired-edit-results.md) adds four changes on d3-array
and Ramda. Each strategy scored 0/4 in both the primary and exploratory comparisons. All four
reference edits passed. The standalone grader covers bounded expression changes. The stock
guarded worker still requires an environment with Bubblewrap.

The [behavior study](../../docs/development/paired-behavior-results.md) compared four fresh edits
with the same inputs on two local models. Full led at 1.5B. At 7B all three Nexus arms passed
3/4 against 2/4 for Baseline. Adaptive used the fewest tokens among the Nexus arms. The shared
divide regression shows why independent preservation checks remain necessary.

The [two-module comparison](../../docs/development/paired-cross-results.md) used four new requests
on the same libraries. Changing just the provider broke 12 caller checks. The references passed
all 71 primary checks. None of the 32 model answers passed. Only 11 could be tested as patches.
The shared response format allowed pairs of numbers that omitted the required call.

The [format calibration](../../docs/development/paired-format-results.md) tested two new
development tasks on 1.5B and 7B with no extra evidence. Named produced one accepted edit
in four matched comparisons and lost none. The frozen selection rule chose Named.

The [Named comparison](../../docs/development/paired-named-results.md) retained 32 first
attempts across both models on four new tasks. Four stopped for repetition at 1.5B.
All 28 completed answers parsed. Eleven lost or duplicated the required invocation, six
left an edit unchanged and all 11 executable patches broke a caller contract. No arm won.
All four 7B percentile changes passed the provider checks and broke the same six median checks.

The [caller grammar calibration](../../docs/development/paired-once-results.md) verified
the first invocation in real module graphs. Once retained one unconditional call in 3/3
completed primary answers. All 16 Once invocation checks passed but all three caller
contracts regressed. Two sessions stopped for repetition. The supplementary development
check produced the same 7B transpose success with both grammars. Keep the primary decision
incomplete and the supplementary data separate.

The [executable example study](../../docs/development/paired-examples-results.md) compared
Compact with three inline checks under Named. All eight first messages were verified.
Both 1.5B Ramda turns stopped. Neither arm passed a change. All three executable proposals
failed the visible examples and regressed in the hidden caller checks. Keep the comparison
incomplete. No evidence supports a larger first-attempt example trial yet.

The [single correction study](../../docs/development/paired-feedback-results.md) retained the
two distinct failing Examples patches. Five corrections finished. Neither review method
recovered a change. Three 7B startup timeouts left one primary pair incomplete. Keep the
separate startup check out of that decision. Preserve Named, the current defaults and grants.

The [stage input comparison](../../docs/development/stage-inputs.md) exercised the optional
name check on two pinned projects with controlled ICM declarations. It found all 14
missing names, with no false positives or omissions. Twelve cases lacked sufficient
evidence. All 22 opt-out packs matched the previous revision. A name match alone
cannot establish that the referenced artifact is current.

The [reference comparison](../../docs/development/stage-references.md) compared both
directions between two releases of each project. The optional digest check reported
20 matches, eight mismatches and four unobserved files. Eight additional controls
remained unknown. It reused the existing snapshot and preserved the name-only behavior.

The [dependency comparison](../../docs/development/stage-dependencies.md) found
six reachable cycles, four acyclic graphs and 14 unknowns in 24 paired cases.
Both mixed graphs retained the unresolved dependency beside the cycle. All
512 directed three-stage graphs agreed with independent transitive closure.
These checks do not determine whether a particular transition is valid.

The [transition comparison](../../docs/development/stage-transitions.md) assessed
32 directed pairs on the two pinned projects. Four were explicitly declared,
six contradicted and 22 unknown. Four unknowns had no retained source item.
The comparison preserved all 32 controls and all three previous ICM reports.
These are controlled declaration checks. They do not measure scheduling or
the safety of simultaneous changes.

The [parallel task study](../../docs/development/task-conflict-evaluation.md)
compared 32 pairs in both orders against actual Git merges. Serialization
identified five of ten conflicts at 55.6% precision. Every missed conflict
lacked a severity. The shared-path baseline caught all ten at the same
precision. A supplementary 128 KiB budget recovered three d3-array conflicts
and flagged three extra clean merges. Preserve both measurements.

The [preventive advisory](../../docs/development/shared-path-advisory.md)
retains the original findings and revalidation requirement. It recovered
five missed conflicts on 32 replay pairs and five on 16 fresh pairs at
the cost of four and five extra clean-merge reviews respectively. Both
sets met the frozen limits. The fresh sample left no margin for another
false alarm. Keep the advisory informational.

The [offline edit comparison](../../docs/development/edit-range-evaluation.md)
reduced clean-merge reviews by four, five and three on 32, 16 and 20 pairs.
All 22 detected conflicts retained priority. Both methods missed the two
undeclared competing writes. Keep the online shared-path advisory unchanged.

The [draft inspection study](../../docs/development/draft-drift-evaluation.md)
recovered both undisclosed conflicts in 20 prior pairs. On 24 fresh
pairs, rechecking the exact merge inputs detected three more conflicts
and added one clean review over a single inspection. Ten clean merges
still triggered review. Keep the comparison offline.

The [final interval comparison](../../docs/development/final-range-evaluation.md)
retained all 30 detected conflicts and reduced clean reviews from 31 to
19 over 68 pairs. Twelve remaining clean merges had serialization
recommendations, five lacked usable evidence and two had ambiguous
alignments. Keep the final interval policy offline.

The [clean merge study](../../docs/development/merge-contract-evaluation.md)
found seven interactions in 16 eligible pairs. A separate calibration
found an eighth on the same edits. Both runs showed that separated
intervals would lose two warnings relative to final draft priority.
Keep the failed primary expectation and the calibration separate.

The [contract selection study](../../docs/development/selection-evaluation.md)
retained all six interactions and six isolated regressions with 96 of
120 requests by keeping checks that reached either changed line. Requiring
both lines missed one of each. Both rules returned unknown on all 20
withheld catalogues. Keep this single-line experiment offline.

The [fallback study](../../docs/development/fallback-evaluation.md)
used 26 fresh task pairs. Checking each suite against trusted coverage
recovered five of eight interactions missed with a damaged trace.
Verified selection preserved all ten isolated failures. After profiling,
the saving with partial coverage was two of 1,190 executions.

The [timing experiment](../../docs/development/timing-evaluation.md)
retained every observed failure in eight new pairs. Intact coverage on
d3-array won all 16 rounds and recovered setup after two and seven
batches. Ramda, partial coverage and stale coverage showed no repeatable
advantage. Keep contract selection offline.

The [Git read experiment](../../docs/development/blob-evaluation.md)
reused verified blob bytes within a clone and batch. It won 60 of 64
paired comparisons while retaining every observed failure. Full checks
saved 5.5–6.8% on d3-array and 18.8–24.2% on Ramda. Selection showed
no repeatable additional gain. Keep reuse offline.

The [tree lookup experiment](../../docs/development/tree-evaluation.md)
won 63 of 64 comparisons with individual queries. Listing reduced tree
calls from 40 to 20 on d3-array and from 400 to 20 on Ramda. Ordered
module evidence and every contract outcome matched. No timed listing
exceeded either bound. Keep the experiment offline.

The [listing limit experiment](../../docs/development/limit-evaluation.md)
won 48 of 48 comparisons with individual queries at the exact limits
and 10 of 48 above. Remembering an overflow halved failed attempts
and beat retrying in 36 of 48 overflow rounds. Neither listing policy
consistently beat individual queries beyond the caps. Keep it offline.

The [explicit path experiment](../../docs/development/explicit-path-evaluation.md)
included fresh discovery. It consistently beat individual reads in five
of six Ramda cases and none on d3-array. Against both alternatives it
won four Ramda cases above the caps. Uncovered imports and stale hints
used exact lookups. Keep this experiment offline.

The [cross-task experiment](../../docs/development/path-reuse-evaluation.md)
retained only original paths and their identity across five tasks.
Ramda saved 18.3–21.5% over fresh discovery and 38.0–40.2% over
individual reads. Neither gain repeated on d3-array. Keep reuse offline.

The [alternating experiment](../../docs/development/alternating-path-evaluation.md)
gave both readers the same 2,048-byte budget. Two slots beat one in
both projects. Ramda saved 40.4–41.3% over individual reads. The
d3-array comparison missed the threshold. Keep the reader offline.

The [directory comparison](../../docs/development/tree-policy-evaluation.md)
found that Recursive beat Two in 22 of 24 rounds on original directories.
Two beat Recursive in 47 of 48 above the limits. Its advantage over
individual reads on d3-array did not repeat. Keep this study offline.

The [adaptive reader](../../docs/development/overflow-switch-evaluation.md)
beat fixed path lists in 31 of 32 rounds on original directories and
recursive listings in all 64 rounds at the overflow boundaries.
The repeat captured direct counters and matched all 86,400 contract
outcomes. On d3-array at 65,537 bytes, gains over individual reads
missed the threshold. A change of base cleared the decision. A larger
listing still required exact fallback.

The [bounded confirmation study](../../docs/development/bounded-confirmation-evaluation.md)
found that a 72 KiB probe beat the previous switch in 31 of 32 rounds
at 73,728 bytes. All 86,400 contract outcomes matched. One byte above
that boundary both readers paid for 25 failed listings per five tasks.
On d3-array, Wide lost all 16 rounds to individual reads in that case.

The [single-task fallback](../../docs/development/task-fallback-evaluation.md)
saved 20 Git calls per five tasks above 72 KiB. It beat repeated listing
in 15 of 16 d3-array rounds and 10 of 16 Ramda rounds. Ramda missed
the threshold. When four smaller trees followed a large base, skipping
their usable listings cost 68 extra calls on Ramda. All 86,400 timed
contract outcomes matched.

The [path collection study](../../docs/development/task-paths-evaluation.md)
used exact base reads to supply paths for the rest of each task.
At 73,729 bytes it beat the previous fallback in 30 of 32 rounds and
recovered the 68 calls lost in the mixed Ramda control. The comparison
with two reusable lists missed the threshold. All 86,400 timed contract
outcomes matched.

The [confirmed overflow study](../../docs/development/confirmed-paths-evaluation.md)
collected paths during contract execution and admitted them after
successful grading. At 73,728 bytes the first Ramda task won 15 of 16
comparisons against separate discovery. Neither library met the
five-task threshold. All 86,400 outcomes matched. Ramda still spent
44.3–44.7% of the last three tasks reading blobs.

The [bounded blob study](../../docs/development/batch-blobs-evaluation.md)
grouped up to 24 objects within a clone and task. On Ramda, Batch
won all 16 comparisons with individual reads and saved 45.1–45.6%.
The d3-array comparison missed the timing threshold. All 28,800
outcomes matched. All 160 deliberately truncated batch replies
triggered exact recovery. Every measured group member was requested.

The [shrinking graph study](../../docs/development/shrinking-graphs-evaluation.md)
halved unused bytes when groups fit. Trim missed the timing threshold
against Batch in every case. The largest replies overflowed even with
groups of four on d3-array. All 17,280 contract results matched despite
288 real buffer failures and 1,712 individual retries.

The [byte sizing study](../../docs/development/sized-blobs-evaluation.md)
used live tree listings to bound framed Git replies. In the largest
cases Sized won all 32 rounds against fixed groups of 24 and avoided
every overflow. Its timing advantage did not repeat where groups
already fit. All 17,280 timed outcomes and 810 control outcomes
matched. Sized still discarded 293,722 bytes per task on Ramda with
132 KiB of padding per file.

The [on-demand read study](../../docs/development/demand-blobs-evaluation.md)
reduced pipe traffic by 14.3% on d3-array and 30.9% on Ramda in the
largest shrinking cases. Demand added two calls per task and took more
time than Sized in both processes. All 34,560 timed results matched.
Moving the large files into the middle of the Ramda listing caused
three pending payload blocks per Sized task. After correcting replay,
Demand used 19 versus 43 calls with a dropped import and 21 versus 54
with all imports retained. This diagnostic did not measure speed.

The [object position study](../../docs/development/blob-position-evaluation.md)
matched all 34,560 timed results. Ends prevented three blocked groups
and saved 39.5–44.1% against Sized in the two primary Ramda cases.
There was no repeatable win at 96 KiB or with large objects already
at the ends. None of the 419 regular JavaScript source files across
the two unpadded public revisions reached the 64 KiB cutoff.

The [public graph inventory](../../docs/development/natural-graphs-evaluation.md)
found 17 naturally large files among 1,402 paths on five additional
public revisions. Twenty-five roots reached a pair. Seven PDF.js
roots resolved within the volume limits. They all share the same two
large objects and use unsupported nested paths. No root met the
existing reader's criteria. No upstream module was evaluated.

The [static order study](../../docs/development/import-order-evaluation.md)
compared Sized, Ends, Fence and Demand on the seven bounded PDF.js
graphs with four primary orders and 64 variations per root. Demand
predicted 144 reads against 152 for Fence in the primary cases.
On the 29-path graph one blocked Demand group cost 13 extra reads.
All 112 primary predictions matched synthetic transport controls.
No upstream code ran.

The [blocked group experiment](../../docs/development/reconsider-groups-evaluation.md)
saved calls in 929 paired comparisons and tied in 975. All 112
primary pairs matched disposable Git controls. The progressive reader
increased peak pending payload in 457 comparisons. An additional
three-group test raised the call count from five to seven when
recovering one group displaced another. Keep this option off by default.

Deferred experiment after the release checks. Measure this regression on independently generated visits with
three or more groups. Compare fixed and progressive admission with
reserving capacity for another untouched group. Count regressions
and lost savings on the generated cases and frozen orders separately.
Keep the study offline. Preserve path permissions, the 256 KiB reply
and pending limits, isolation, contracts, scheduling and grants.

For the November implementation, see the [verified roadmap checkpoint](../../docs/CURRENT_STATUS.md#development-checkpoint-2026-11-09).
It records file and directory operation evidence, cross-revision task comparisons, project-bound isolated
Hermes edits, native run and worker usage observations, local cited synthesis, compact task briefs, paired experiments, and
operational recovery. The original unrestricted runtime flags below retain their historical revision
scope. Installing a gateway or accepting fleet-wide confinement requires distinct operational evidence.

Operational status (current code vs reported install vs executed proofs vs
limitations) is recorded in
[CURRENT_STATUS](../../docs/CURRENT_STATUS.md). This plan is not a rival pin
list and does not auto-track `origin/main` HEAD.

Dated **2026-10-01**, accepted Option B (`t_00e97e20` run 766;
independent PASS `t_e3f0d399` run 767) defers Track A and keeps the held
Step 4/Track A path operationally blocked on a missing Hermes-owned runtime
capability; the confinement epic is not being started. See
[the Option B checkpoint](../../docs/CURRENT_STATUS.md#accepted-option-b--deferred-hermes-runtime-dependency)
for exact flags and UNKNOWNs. WRITE remains classification, not Nexus
execution/admission/mutation-permission authority. The hostile-agent
requirement and previous findings/holds remain intact; implementation is
not authorized and no enforcement model is selected. This roadmap deferral
is neither safety acceptance nor an OS-sandbox mandate and does not replace
missing producer-backed evidence. The isolated-core-development risk
dispositions below do not authorize this held path.

Dated 2026-09-28: observed `origin/main`
`643eb3ab6433389f99264bc2b0a1aff7389ddc5d` (PR #37 `--merge`) is a dated
observation, now an ancestor of public checkpoint
`050540d0ebb3899198a5695eaec913de59cb1b8d` (PR #38 merge), included in this
revision and **not copied into local installations**. Live service
remains `bc8b52d7280e7adc83f05cb20df97fbb3199804c`. Native caller `tools.py`
overlay sha256 `5dabeda0…` is on that observed main and remains at this
checkpoint; content equality ≠
ancestry of historical `e62463e`. Step 3 is historically accepted at
`4d8d23e564e355d84916b93d890762ac0c7498ee`.
[DEV-ADOPTION-1](../../docs/hermes-plugin-installation.md#dev-adoption-1--approved-development-adoption)
approves the tracked Context/Impact plugin for six development profiles, including
concurrent workers. Two-tool publication and six-profile H-only offline adoption
are accepted in
[plugin installation](../../docs/hermes-plugin-installation.md#dev-adoption-1--approved-development-adoption).
INFRA-1 current operation is accepted at the live service SHA above, with WSL-restart boot
not demonstrated and rollback not proved; that is not a boot, 24/7, G1 PASS, or
unit-runs-this-HEAD claim. G1 remains REJECTED; R1/R2 remain open/deferred, HIGH
severity and LOW/non-blocking development priority. Nine legacy tools remain
deferred. The frozen v1 WRITE/WATCH precursor is not Step 4. Step 4 Slice 1
is IMPLEMENTED + VERIFIED + MERGED at
bc0e4eaa71efb92f47f159770e240010d8b7f87a as effective-task-scope-v2 pure
domain only. Slice 2 is the merged data-only envelope adapter
`composeEffectiveTaskScopeFromEnvelopes`
(`src/lib/effective-task-scope-adapter.js`,
`tests/effective-task-scope-adapter.test.js`; implementation
`02d5784701c4c0cbc1688e04a38b8a73dd238b38`; merge
`c6be8caf436405924d22b812e3aa84b12f64f725`). Earlier "not Slice 2"
wording described the Slice 1 delta, not current Git absence. Slice 3 is
MERGED via PR #46 (source-bound explicit file deletion intent;
schemaVersion=2 / effective-task-scope-v2 / policyVersion
`step4-foundation-2`; merge
`d54315325f37e777bd03b8781ca8b879c9da364d` / tree
`76dc7d69ff6d27f16ef84fb6695423699178234b`). Historical code candidate
`f4d09cedf374872c865125d4c27fdcc602af523d` remains candidate evidence,
not a not-merged claim. Slice 4 selection (`t_b563da81` run 730)
produced NO-GO; `STEP4_SLICE4_READY_TO_IMPLEMENT = NO`; SLICE4 = NOT
STARTED; no Slice 4 merge SHA is invented. Next prerequisite is a
producer-backed evidence contract (tracks A
SYMBOL-RESOLUTION-EVIDENCE-CONTRACT and B
DIRECT-COUPLING-EVIDENCE-CONTRACT recorded, neither chosen at that
selection checkpoint; Track A is now DEFERRED as recorded above). Step 4
remains INCOMPLETE and is not coordination/enforcement; RESERVED remains
`not_evaluated`; Steps 5/6 are NOT STARTED; runtime exposure is NO. The entry
contract's ef3df8d36561d56b90c535e1b8ad85993200a674 / SPECIFIED_NOT_STARTED
text records its historical baseline, not current code. G1 remains REJECTED;
R1/R2 remain OPEN/DEFERRED.
`STEP4_CORE_DEV_ALLOWED_WITH_EXISTING_DEFERRED_RISKS`;
`RUNTIME_EXPOSURE_REQUIRES_SEPARATE_RISK_GATE`. Canonical:
[38_STEP4_ENTRY_CONTRACT.md](../../docs/project-intelligence/38_STEP4_ENTRY_CONTRACT.md).

### DIRECT-COUPLING-EVIDENCE-CONTRACT — accepted definition

**ACCEPTED AS DEFINITION / NOT IMPLEMENTATION**

Dated **2026-10-02**, the operator accepted the definition from `t_5ca6c036`
(run 794) and examples from `t_3e470c07` (run 795), recorded by
`t_777f8aec` against baseline `9ebb0587cdb69cb3b410388d15f597df2d15d332`.
`adopted_as_implementation = false`. This record accepts evidence semantics
only, not a wire schema, producer implementation or downstream classification
rule. There is no producer, and Slice 4 is not selected.

#### Definition

Strong direct coupling means that two identified source artifacts are bound
by an explicit, machine-checkable cross-artifact invariant, and that a
precisely stated change to the first would violate that invariant unless the
second is changed consistently. This is a direct co-change obligation under
stated conditions, not merely possible downstream impact, and not a claim
that every edit to either artifact requires editing the other.

A producer would have to emit:

- The exact pair and direction of the obligation, with source locations for both.
- The invariant and its source-backed authority, rather than an agent-authored assertion.
- The triggering change conditions and a checkable witness explaining the
  one-sided violation and the required consistency obligation at the other endpoint.
- Producer identity/version, the rule and analysis capability used, and common
  project/repository/worktree/revision/source-observation binding.
- Explicit coverage, assumptions and unresolved/omitted evidence affecting
  this particular witness.

Direct means the invariant itself binds the two endpoints, not that a
traversal reaches one from the other. Strong means the witness establishes
the conditional consistency obligation, not a confidence score. Missing or
ambiguous support for any required part leaves the candidate unestablished;
partial evidence does not establish safety or absence of coupling.

Imports, uses and references identify relationships, not an obligation to
change both endpoints. `minimumDistance`, including `minimumDistance = 1`,
establishes neither the invariant nor the co-change necessity. Heuristic
inference, naming or directory similarity, co-change frequency, confidence
scores and affected-test candidates do not count. Calling an edge semantic,
adding provenance or retaining a direct traversal witness does not supply
the missing positive evidence; no heuristic fallback is authorized.

#### Positive producer-evidence example

Illustrative fixture only, not a claim about files, a producer or executed
results in Hermes Nexus.

- **Pair:** A = `example/order-schema.json` at `/properties/status/enum`,
  containing `["pending", "paid"]`; B = `example/status-labels.json` at its
  root object, containing `{"pending":"Pending","paid":"Paid"}`.
- **Direction:** A → B for the specific change adding `"refunded"` to A's
  status enum while retaining the existing members.
- **Invariant:** the keys of B must equal the members of A's status enum,
  with a nonempty string label for every member. Its authority would be the
  fixture's explicit contract `example/order-label-contract.json` at
  `/rules/status-labels`, identifying both locations and requiring exact
  enum/key equality and nonempty labels; this authority is stipulated for
  the example, not inferred from naming.
- **Witness:** a producer would emit the observed enum members and label
  keys, the exact proposed addition, and a checkable set-difference witness
  identifying `"refunded"` as absent from B after the A-only change. With
  that change retained and the contract fixed, B must gain a nonempty
  `"refunded"` label; adding `"refunded":"Refunded"` illustrates a
  consistent B-side change, not the uniquely required wording. The witness
  must establish both the initially satisfied invariant and the conditional
  one-sided violation, rather than merely report a possible effect.
- **Binding:** the producer would emit its actual identity/version, exact
  enum/key-equality rule/version and supported analysis capability, and one
  common persisted project ID, repository ID, worktree ID, revision and
  source-observation binding for A, B and the authority, including their
  observed content hashes and locations; the proposed A-side delta must be
  bound to that observed A content. These are required real observations,
  not fabricated IDs or hashes supplied by this example.
- **Coverage:** the complete literal enum, complete label object and
  authority, assuming unique enum members, no duplicate JSON keys, no
  computed/merged content, and the stated change and fixed contract;
  unresolved or omitted witness inputs leave the candidate unestablished.

No such producer output was obtained in the example handoff or this record.

#### Negative import / minimumDistance example

Illustrative fixture only: `example/checkout.js` imports `formatMoney` from
`example/money.js`, and an Impact result for `example/money.js` retains
`example/checkout.js` with `minimumDistance = 1`. This establishes the import
relationship and its proximity, not a source-authorized cross-artifact
invariant or a change-specific witness proving that `checkout.js` must also
change. A `money.js` implementation edit can preserve the exported interface
and behavior without requiring a `checkout.js` edit. Thus the import and
`minimumDistance = 1` fail the positive definition; even genuine
revision/provenance binding would not supply the missing obligation witness.
This does not prove absence of coupling or safety.

#### Non-authorization

Accepting these examples still leaves IMPLEMENTATION_AUTHORIZED=NO, does not
create a producer, and does not select Slice 4.

### Historical pin list (not current)

2026-09-27 text previously said this checkout is
`c7aaf44ed2f407b4941b020160ccf1178f36eb69`, plugin/caller pin
`6ebb7aaa7ae7027c3e590a51bdbf5b5935651776`, service pin
`85e511e7f65061cda861c98cd1acfbe9d79526b1`, and adoption source baseline
`feat/nexus-profile-integration@10d1f348fd4c6ddbb5319d972c71b426e51e574a`.
Those remain historical checkpoints. See CURRENT_STATUS.

<a id="next-pipeline-distinct-from-steps-19"></a>

### Historical pipeline (distinct from Steps 1–9)

These slices are not a renumbering of historical Steps 1–9. E0–E7 merged as
PRs #17–#24. B1–B4 remain existing holds, not implemented, and are not the next
product queue.

Closed: Pipeline 1 docs · 2 docstring · 3A WRITE∩WRITE · 3B hook gap · 4 inventory.
Closed-pipeline Main `44baa8678974614bc6cc4519c71772e6648434e4`. Dispatcher `t_01dc13a8` PASS.
Historical (not current) main pin in this plan was `c7aaf44ed2f407b4941b020160ccf1178f36eb69`.
etapa 4 `NO_COMPARABLE_LOGS` (inventory `t_85a6ae43`; Historical Step 7 remains; no comparison table).
3B stands: Hermes 0.21.5 does not prove a hook.

Merged slices: E0 (docs pin, PR #17 `d929a125b6a975c16c5630984c9bc8b835f1d02d`) →
E1 WRITE×WATCH observável (PR #18 `9939c197761e2a0d6c4d11ad6d1feb9c1b04274b`) →
E2 docs 06_SCOPE_IMPACT_CONFLICTS.md one sentence (PR #19
`fb98b7e82f97ae3267231d04a8a2517420d0551e`) → E3 Step 7 collect-forward log
contract (PR #20 `b9dc4b0618cf8b8a9cdd4e575a286e694b33fcb3`) → E4 plugin install
test (PR #21 `fdff6494fa8dc5ee97691b37842cdd0e2669f724`) → E5 Context Pack
PROJECT.md+CURRENT_STATUS @ 44baa86 (PR #22
`a86ac94fbdf0e8c1c28c52011f4c30bc8743f781`) → E6 CI leve (`t_a329b8c3`, PR #23
`1ed21b597136cd15cc26359ff4af51ae01a17df0`) → E7 reader dirty (PR #24
`c7aaf44ed2f407b4941b020160ccf1178f36eb69`): plugin Python only; live service
at that historical note was still `85e511e7f65061cda861c98cd1acfbe9d79526b1`,
out of scope. Later accepted live pin is recorded in CURRENT_STATUS.

- **B1** Guard / Step 6 — waits proven Hermes hook. FORA until hook: Guard, lock, lease, pre_tool_call, Step 6 enforcement
- **B2** RESERVED / full Conflict Engine (11) — waits E1 accepted + change semantics; RESERVED stays not_emitted
- **B3** Project Expert (Step 8) / learning (Step 9) / 24/7 — after E3 has real logs
- **B4** R1/R2 — OPEN/HIGH; do not close via docs

FORA always this queue: `t_2dd80a60`, hermes update, recopy `~/.hermes`, close R1/R2, third name in provides_tools, service `src/` without contract. WRITE/WATCH do not dispatch cards. Incomplete ≠ safety.

### Historical pre-acceptance MC10 checkpoint

Branch:

`feat/impact-v2`

Latest implementation checkpoint (pending independent MC10 validation/acceptance):

`080b15c fix: avoid duplicate impact response writes`

Impact v2 Step 3 now has the accepted pure single/multi-target composer, optional
affected-test candidates, an observation-bound live project service, and a
read-only `POST /api/intelligence/projects/:projectId/impact` operation. The live
boundary resolves persisted identity/worktrees, excludes nested projects, uses
the existing trusted single-provider policy, and reobserves sources, revision,
project identity and exclusions before returning success. Domain compact-result
bytes remain 64 KiB default / 128 KiB maximum; the complete compact HTTP success
body has a separate fixed 160 KiB ceiling. This checkpoint is implemented and
locally verified. The full suite reports 502 tests: 488 passed, 0 failed and 14
skipped opt-in real Docker/Serena cases. It is not yet an independent acceptance
record.

Previous Serena/Python implementation/test checkpoint:

`bd8fce6 fix: harden Serena sandbox conformance and cleanup`

Optional Serena/Python integration: **COMPLETE**, disabled by default until a
trusted immutable local image is configured. This checkpoint's documentation
update records its canonical contract. It is historical context for the later
Impact v2 work above.

Previous Serena/Python final verification:

- 46 focused provider/Context Pack/integration tests passed; 0 failed/skipped.
- 338 full-suite tests passed; 0 failed/skipped (`SERENA_DOCKER_TESTS=1 npm test`).
- 14 explicit real Docker tests passed; 0 failed/skipped.
- npm run check and git diff --check passed; 14 changed JS files and 2 Python
  files passed explicit syntax checks.
- independent final re-review: no remaining concrete security or logic blockers;
  reviewer independently ran 29 targeted tests, all passing.
- real container probes verify non-root, network none, read-only source/root,
  no live/.git/HOME/socket exposure, bounded tmpfs/CPU/memory/PIDs and cleanup.
- native .NET/TypeScript/JavaScript behavior preserved; identity/revision,
  source collection, Context Pack composer and existing cache implementations
  are unchanged.
- no host dependency installation, host Docker configuration change, Git config
  mutation, persistent external project index, Hermes/Honcho integration or push.

Implementation micro-commits:

1. `1e82e15 feat: add pinned Serena Python semantic image`
2. `1478205 feat: normalize Serena Python definitions and references`
3. `4b72225 feat: sandbox snapshot-bound Serena provider requests`
4. `7372b7b feat: consume optional Serena evidence in task context`
5. `bd8fce6 fix: harden Serena sandbox conformance and cleanup`

The Step 1/2/2.5 checkpoints and working-tree notes below are historical records
from `feat/project-intelligence-service`, not the current checkout status.

Step 1 starting checkpoint:

`775ef78 feat: validate persisted project identities`

Final Step 1 checkpoint:

`f8adc7c docs: describe stable project identity and revision boundaries`

Step 2 starting checkpoint:

`a92d215 docs: checkpoint project identity step`

Final Step 2 implementation/test checkpoint:

`93e2dd3 test: verify task context isolation and bounded output`

Final Step 2 canonical documentation checkpoint:

`5faa91e docs: describe bounded task context pack contract`

Step 2 final verification (at `5faa91e`):

- 285 tests passed
- 0 failed
- 0 skipped
- npm run check: passed
- 23 changed JavaScript files: explicit syntax checks passed
- git diff --check: passed
- independent re-review: no remaining security or logic findings
- real loopback task-context HTTP test: passed
- 40-function fixture: graph + ICM 9,422 compact bytes; targeted pack 4,780 bytes
- working tree: pre-existing `.env` and `data/projects.json` user changes remain
  unstaged; no claim of a globally clean working tree
- no dependency, registry-data or environment changes included in Step 2 commits

Step 2.5 starting checkpoint:

`8b4fb08 docs: checkpoint task context pack step`

Final Step 2.5 implementation checkpoint:

`cf5fd59 refactor: consume analyzer providers in task context`

Final Step 2.5 canonical documentation checkpoint:

`b7a590f docs: describe polyglot analyzer provider boundaries`

Step 2.5 final verification:

- 306 tests passed; 0 failed; 0 skipped
- npm run check: passed
- 14 changed JavaScript files: explicit syntax checks passed
- git diff --check: passed
- final targeted independent review: no remaining security or logic findings
- no dependency/service installation, persistent external index or Impact v2
- project identity/revision semantics and cache ownership unchanged
- pre-existing `.env` and `data/projects.json` edits remain unstaged and excluded
  from all Step 2.5 commits; working tree is not globally clean

Architecture pack checkpoint:

`14d9ee0 docs: align project intelligence roadmap with current architecture`

Step 1 final verification (at `f8adc7c`):

- 252 tests passed
- 0 failed
- 0 skipped
- npm run check: passed
- git diff --check: passed
- working tree: clean

## Implemented capabilities

This foundation inventory ends at the original Impact HTTP delivery. For later
operations, use the [service catalogue](../../docs/SERVICE_REFERENCE.md#project-intelligence-api).

- centralized project configuration
- safe project roots
- manual/discovered/effective registry
- atomic discovered registry persistence
- deterministic project discovery
- bounded project overview
- canonical AGENT.md manifest parser
- Workspace Index
- bounded contextual ICM document index
- canonical Project ICM Index
- workspace scope contracts
- task paths → workspace scope matching
- stable persisted projectId
- legacy ID-less records remain supported
- ambiguous lookup fails safely
- configured-root isolation
- Git revision metadata
- linked worktrees resolve under parent project identity
- worktrees are not enrolled as separate projects through discovery registration
- analysis cache revision/worktree isolation
- .NET symbol cache revision/worktree isolation
- safe identity/revision overview
- bounded project-local source observations with descriptor verification
- existing ICM/analyzer reuse through isolated source snapshot inputs
- deterministic, versioned Task Context Pack with per-section limits/provenance
- declared-only ICM constraints and untrusted-text separation
- current project/worktree revision and observed-change rejection
- read-only projectId-based task-context HTTP endpoint
- no Task Context Pack persistence or cache reuse
- normalized AnalyzerProvider contract and explicit language/capability discovery
- native .NET and TypeScript/JavaScript provider adapters
- Node.js projects resolved through the existing JavaScript-capable native
  TypeScript analyzer while retaining `nodejs` project classification
- deterministic single-provider priority/fallback with explicit partial coverage
- snapshot-bound, data-only external/LSP adapter boundary (no tool execution)
- provider-independent Context Pack provenance and capability-aware statuses
- optional pinned Serena SolidLSP/Pyright semantic symbols/definitions/references
  for Python, through a fixed offline snapshot-only Docker worker
- observed mounted-source binding, explicit transport failure/fallback reasons,
  real sandbox conformance and default-off trusted image configuration
- Impact v2 pure bounded single/multi-target reverse-impact evidence
- optional affected-test candidates with retained per-origin witnesses
- live persisted-project/worktree Impact observation and fail-closed reobservation
- read-only project-ID Impact HTTP endpoint with independent domain/transport caps

## Architecture boundary

### Hermes owns

- profiles and SOULs
- agents
- model/provider execution
- Kanban
- dispatcher
- task lifecycle
- worktrees
- runtime execution

### hermes-nexus owns

- project discovery and registry
- Project Intelligence
- ICM
- Context Packs
- impact analysis
- effective task scopes
- conflict intelligence
- Project Expert project knowledge

### Git owns

- current repository content
- repository revision truth
- final code diff

### Honcho owns

- experiential long-term memory

Honcho is not authoritative current-code truth.

## Completed implementation steps

### Step 1 — Project Identity / Revision Model: COMPLETE

Completed by extending the existing registry without introducing a second identity store.

Do not create a second project identity system if the existing model can
be extended safely.

Verified result:

- stable project identity
- repository revision identity
- worktree → parent project relationship
- no cross-project ambiguity

Known Step 1 limitations:

- legacy records require explicit identity assignment before ID-dependent workflows;
- relocation remains explicit registry maintenance;
- public HTTP lookup is still name-based and fails on ambiguity;
- PowerShell registration remains a legacy single-root tool;
- dirty-content fingerprints are deferred.

### Step 2 — Task Context Pack: COMPLETE

Implemented bounded, deterministic, revision-aware task context from:

- task
- task paths
- workspace matches
- Project ICM Index
- relevant files
- relevant symbols
- relevant tests
- architecture constraints
- provenance

No LLM.

No routing.

No agent selection.

Verified contract and limitations:

- `POST /api/intelligence/projects/:projectId/task-context` requires an existing
  persisted ID; legacy name-based endpoints remain unchanged.
- Schema version 1 / analysis version `task-context-v1`; safe Git/worktree
  evidence, bounded sections, per-source hashes and explicit trust labels.
- Dirty/unborn/non-Git/unavailable revision states are working-tree observations;
  no cache reuse. Reobserved source/revision changes reject the pack.
- `generatedAt` is null and volatile capturedAt is omitted for determinism.
- Linux/WSL `/proc/self/fd` verification is required for source retrieval;
  unavailable verification fails closed to partial metadata-only results.
- Source limits can omit evidence; no atomic filesystem snapshot, full dirty
  fingerprint, analyzer wall-clock guarantee or complete secret-DLP claim.
- TypeScript/JavaScript and .NET symbol extraction reuse existing analyzers;
  mixed snapshots prefer .NET. Test candidates are heuristic, not coverage proof.
- Excerpts are opt-in bounded prefixes, not full files or symbol-centered views.
  Expansion is resubmission with narrower targets, not a new endpoint.
- No persistent Context Pack cache, stage resolver, Hermes high-level tool,
  scheduling, provider/model routing, agent selection or runtime implementation.

Canonical contract: `docs/project-intelligence/04_ICM_AND_CONTEXT_PACK.md`.

### Step 2.5 — Polyglot Analyzer Provider Layer: COMPLETE

Project Intelligence now consumes a normalized language-analysis provider
contract. This is not Hermes LLM/model/provider routing.

Verified result:

- existing native analyzers retained; snapshot extension recognition is
  case-insensitive without renaming paths;
- explicit unsupported/structural/semantic operation levels for detection,
  bounded source analysis, symbols, definitions, references, dependencies,
  implementations and diagnostics;
- .NET then TypeScript/JavaScript then configured external priority/fallback;
  explicit capability/quality/language requirements; no silent graph merging;
- Node.js graph/search/context/expand routes through the existing native
  TypeScript/JavaScript analyzer; no separate Node.js provider is registered;
- bounded external JSON must match project, revision/worktree snapshot,
  provider ID/version and normalized descriptor request token;
- unauthorized paths/URIs, absent files, undeclared operations, invalid locations
  and ambiguous IDs fail validation; external input cannot execute code or IO;
- Context Pack retains schema/sections and existing security, with additive
  provider/coverage metadata, per-item external trust, source lines where known,
  and partial/not_analyzed statuses preserved through byte trimming;
- printable bounded polyglot symbol names no longer require JavaScript syntax.

Original Step 2.5 limitations and approval gate (historical; Python gate fulfilled below):

- installed native analysis remains .NET and TypeScript/JavaScript;
  Python/Go/Rust/Java/Bash/PowerShell observation is not semantic support;
- native graph extraction is structural/heuristic; precise definitions,
  implementations and compiler diagnostics are not advertised natively;
- external boundary is data-only, not an installed Serena/LSP transport or a
  sandbox for arbitrary plugins; tests use explicit external protocol fixtures;
- no new dependency/service, persistent external memory/index/database or cache;
- existing Linux/WSL descriptor-verification and bounded-source limitations remain;
- optional Serena/Pyright integration requires separate approval of pinned
  dependencies, a snapshot-only sandbox and real-server conformance tests.

Canonical contract and exact integration proposal:
`docs/project-intelligence/19_ANALYZER_PROVIDER_LAYER.md`.

### Optional external provider — Serena/Python: COMPLETE

Separately authorized continuation of Step 2.5, **not Step 3**.

- Pipeline: existing authorized bounded snapshot → private exported `.py` sources
  → fixed Docker sandbox → Serena SolidLSP/Pyright → normalized external evidence
  → existing Context Pack sections. Case-insensitive suffixes preserve paths.
- Serena source `f8f53b77f04e50aadf9e5789841ec6a95c874514` / `1.7.1.dev0`,
  Pyright `1.1.403`, Python `3.11.13`, Node `22.18.0`; base image digests and
  dependency/artifact hashes pinned, with exact inventory in
  `docker/serena-python/versions.json` and `requirements.lock`.
- Verified local image:
  `sha256:77379ee3d115e8f2b9f8b4223fbf1195b2d4b6b9b06b385a2bc30949d4af26c8`.
  Rebuilds must record their own immutable ID; runtime tags/pulls are rejected.
- Structural detection/bounded analysis; semantic symbols/definitions/references.
  Dependencies, implementations and diagnostics remain unsupported.
- 2 CPUs / 1 GiB / 30-second request budget / 256 KiB response. Non-root,
  read-only source/root, network none, capabilities dropped, no-new-privileges,
  64 MiB tmpfs, 1 MiB shared memory, 64 PIDs; separate 2-second cleanup budget.
- Existing projectId/revision/worktree/descriptor token bindings plus recomputed
  mounted-source observation token; strict URI/path/location/ID/edge validation.
- No agent/MCP server, edits, shell tools, memory, project switching or runtime
  dependency download. No live checkout, `.git`, HOME, credentials or socket mount.
- Optional trusted `SERENA_PYTHON_IMAGE` or internal `serena: { image }` option;
  no HTTP-body runtime controls. Single-provider native-first selection remains.
  Unavailable/timeout/crash/invalid/oversize/cleanup failure permits explicit
  fallback; missing Python semantics stays incomplete/not_analyzed.
- Remaining limitations: synchronous bounded transport blocks Node; incomplete
  snapshots/dependencies and dynamic Python may limit evidence; no `.pyi`
  extension expansion, persistent index/cache, whole-worktree snapshot or complete
  DLP. Host/daemon outage may prevent cleanup. Other languages remain deferred.

Canonical runtime contract: `docs/project-intelligence/19_ANALYZER_PROVIDER_LAYER.md`.
Build/enablement guide: `docker/serena-python/README.md`.

<a id="current-development-frontier"></a>

## Historical step contracts and acceptance

The original numbered step records below are retained for their technical
contracts and acceptance history. They do not override the two tracks in the
[current checkpoint](#current-checkpoint). For later implemented slices, use
[Current status](../../docs/CURRENT_STATUS.md) and the relevant source contract.

<a id="step-3--impact-v2-implemented-pending-independent-mc10-acceptance"></a>

### Step 3 — Impact v2: ACCEPTED

Accepted historical revision: `4d8d23e564e355d84916b93d890762ac0c7498ee`.
The former pending-MC10 status above is retained as historical evidence.

The bounded file/multi-file traversal, project composer, optional affected-test
candidates, live service and HTTP operation are implemented on `feat/impact-v2`.
Impact v2 remains separate from legacy exploration impact. Results are
revision/worktree-bound evidence only, never authorization or effective scope.
The canonical contract is documented in
`docs/project-intelligence/06_SCOPE_IMPACT_CONFLICTS.md`.

Approved foundation constraints:

- statuses: `available`, `partial`, `unsupported`, `unavailable` and
  `not_requested` for optional sections;
- per-evidence outcomes: `evidence_found`, `no_evidence_found`, `not_evaluated`,
  where `no_evidence_found` is not proof of safety or no impact;
- completeness dimensions: source, provider, traversal and output;
- evidence basis: semantic, structural, heuristic or unknown;
- one selected provider graph per result; no cross-provider federation;
- optional Serena/Python references can be conservative evidence, but definitions
  are not dependency edges and `<module>` reference owners are not proven callers;
- traversal depth default `2`, maximum `5`; depth `0` does not expand neighbors;
- multi-target results require a witness for every retained origin;
- affected tests are candidates, not coverage guarantees;
- no LLM, persistent Impact cache, telemetry, Project Expert, Git-diff impact,
  Effective Scope, Conflict Engine or Guard in this foundation slice.

Implemented incrementally:

1. file impact
2. multi-file impact
3. affected tests
4. live project service and bounded HTTP operation

Git-diff impact remains deferred. Step 4 is not authorized by this checkpoint.

### Step 4 — Effective Task Scope

Slice 1 is IMPLEMENTED + VERIFIED + MERGED as effective-task-scope-v2 pure
domain only at bc0e4eaa71efb92f47f159770e240010d8b7f87a. Slice 2 is
IMPLEMENTED + MERGED as `composeEffectiveTaskScopeFromEnvelopes` in
`src/lib/effective-task-scope-adapter.js` (tests
`tests/effective-task-scope-adapter.test.js`; implementation
`02d5784701c4c0cbc1688e04a38b8a73dd238b38`; merge
`c6be8caf436405924d22b812e3aa84b12f64f725`). Slice 3 is MERGED via
PR #46: source-bound explicit file deletion intent;
schemaVersion=2 / effective-task-scope-v2 / policyVersion
`step4-foundation-2`; merge
`d54315325f37e777bd03b8781ca8b879c9da364d` / tree
`76dc7d69ff6d27f16ef84fb6695423699178234b`. Historical code candidate
`f4d09cedf374872c865125d4c27fdcc602af523d` remains candidate evidence,
not a not-merged claim. Slice 4 selection (`t_b563da81` run 730)
produced NO-GO; `STEP4_SLICE4_READY_TO_IMPLEMENT = NO`; SLICE4 = NOT
STARTED; no Slice 4 merge SHA is invented. Create / rename / directory
expansion were not selected; delete is already Slice 3. Next
prerequisite is a producer-backed evidence contract (tracks A
SYMBOL-RESOLUTION-EVIDENCE-CONTRACT and B
DIRECT-COUPLING-EVIDENCE-CONTRACT recorded, neither chosen at that
selection checkpoint; Track A is now DEFERRED as recorded above). Step 4
remains INCOMPLETE and is not coordination/enforcement; RESERVED is
not_evaluated / coupling_evidence_not_supported; runtime
exposure is NO. Frozen v1 adoption is separate. The prepared entry contract
describes its historical baseline; see CURRENT_STATUS for the implemented
foundation.

Entry contract:
[38_STEP4_ENTRY_CONTRACT.md](../../docs/project-intelligence/38_STEP4_ENTRY_CONTRACT.md).
G1 REJECTED; R1/R2 OPEN/DEFERRED.
`STEP4_CORE_DEV_ALLOWED_WITH_EXISTING_DEFERRED_RISKS`;
`RUNTIME_EXPOSURE_REQUIRES_SEPARATE_RISK_GATE`.

The following remains the full Step 4 target; the merged foundation implements WRITE/WATCH/IMPACT with RESERVED not_evaluated:

Derive:

- WRITE
- RESERVED
- WATCH
- IMPACT

from:

- explicit task targets
- workspace scopes
- Project Intelligence
- impact
- change semantics

### Step 5 — Conflict Engine

Compare active task scopes and return explainable conflict evidence.

### Step 6 — Hermes Guard integration

Hermes Nexus calculates context/scope.

Hermes enforces execution.

### Step 7 — Hermes telemetry ingestion

Reuse Hermes task/run/tool/model telemetry.

Do not create a competing task runtime.

### Step 8 — Project Expert

Read-only and retrieval-first.

### Step 9 — Learning and evaluation

Only after sufficient validated execution data exists.

## Deferred

Do not implement now:

- custom Hermes Agent OS
- custom Kanban
- Global Orchestrator inside Hermes Nexus
- Agent Factory
- Team Factory
- Project Factory
- model/provider execution inside Hermes Nexus
- Project Expert fine-tuning
- autonomous agent swarm generation
