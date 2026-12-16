# Reconsidering blocked Git object groups

After a group exceeds the pending payload limit, reading just the
triggering object and reconsidering the remainder reduced calls in
929 of 1,904 paired comparisons. The other 975 tied. A separate
three-group test exposed a regression from five to seven calls.
Keep this option **off by default** in the benchmark. The installed
Hermes integration, path permissions and contract execution are unchanged.

## Comparison

The [protocol](reconsider-groups-protocol.md) froze the comparison
before replay. The [baseline](import-order-evaluation.md) supplies
seven overlapping PDF.js graphs, all sharing the same two large
objects. Each cold visit requests every object once. Use the same
four primary traversals and 64 deterministic variations per graph.
These orders model possible demand. They provide no runtime timings
or independent project sample. The original nested paths remain
outside the contract reader's grammar.

**Fixed** leaves every member of a blocked group on individual
reads for the rest of the visit. **Progressive** removes only the
member just served individually, subtracts its payload and framing,
and checks the remainder when next needed. It retains the original
packing order. A singleton stays individual. An invalid reply still
discards the entire response and forces individual reads for that
group without retry. Each visit uses a fresh reader.

Tables show fixed → progressive. Calls count individual and batch
object reads. Extra calls count reads beyond one per original group.
The p95 uses nearest rank. Higher peak counts pairs with an increase
in outstanding payload, including the triggering member at admission.
Added bytes measure the change in modeled pipe traffic across all
visits, counting one long listing, batch input and all object output.

### Primary orders, 28 pairs per policy

| Policy | Calls | Median | p95 | Extra calls | Fewer / tied / more | Higher peak | Added bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sized | 265 → 130 | 10 → 4 | 20 → 10 | 205 → 70 | 22 / 6 / 0 | 9 | 14939 |
| Ends | 271 → 138 | 10 → 4 | 20 → 12 | 211 → 78 | 22 / 6 / 0 | 9 | 14473 |
| Fence | 152 → 129 | 4 → 4 | 11 → 8 | 36 → 13 | 6 / 22 / 0 | 3 | 2708 |
| Demand | 144 → 115 | 3 → 3 | 17 → 10 | 52 → 23 | 4 / 24 / 0 | 4 | 3079 |

The 112 pairs used 832 calls under the fixed policy and 512 under
progressive admission. All 54 reductions came with more pipe bytes
because batch requests include object IDs and replies include headers.
Progressive admission recovered 25 of 25 blocked Sized groups,
22 of 25 Ends groups, six of six Fence groups and four of four Demand
groups. The 25 blocked Sized groups encountered 70 denied attempts.
Counting each attempt as a distinct blocked group would overstate
how often the reader first hits the limit.

### Priority variations, 448 pairs per policy

| Policy | Calls | Median | p95 | Extra calls | Fewer / tied / more | Higher peak | Added bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Sized | 4373 → 2347 | 10 → 5 | 20 → 11 | 3413 → 1387 | 366 / 82 / 0 | 159 | 228048 |
| Ends | 4441 → 2352 | 10 → 5 | 20 → 11 | 3481 → 1392 | 366 / 82 / 0 | 160 | 228663 |
| Fence | 2330 → 2057 | 4 → 4 | 11 → 8 | 474 → 201 | 79 / 369 / 0 | 54 | 32923 |
| Demand | 2304 → 1780 | 3 → 3 | 17 → 9 | 832 → 308 | 64 / 384 / 0 | 59 | 54883 |

All four policies met the protocol's call reduction criterion on
these orders. Each saved calls in both sets with no paired regression.
An independent pass over the request lists counted 579,716 extra
pipe bytes across both sets. Every reduction in calls increased
traffic. The peak increased in 432 variations and 25 primary pairs.
The highest pending payload reached 262,039 bytes with Fence, leaving
105 bytes below the cap. This measures outstanding object bytes only.
Memory for the process, reply decoding and caches is outside that measure.
The number of distinct blocked groups increased from 79 to 85 for
Fence on the variations, even as the number of calls fell.

### Largest graph

On the 29 paths under `src/display/editor/annotation_editor_layer.js`,
the four primary visits cost 73 → 36 calls for Sized, 79 → 44 for
Ends, 44 → 31 for Fence and 68 → 39 for Demand. Demand saved all
29 of its primary calls here. Its extra calls fell from 52 to 23,
while its maximum pending payload rose from 200,753 to 251,598 bytes.
Fence also used fewer calls than Demand across this graph's 64
variations after recovery (505 against 564). Demand still used the
fewest calls across all seven graphs in both sets.

## Separate regression control

After replay, we added an [executable counterexample](../../tests/contract-reconsider-groups.test.js)
outside the frozen sample. Sized packs nine objects into three groups.
Indices are zero based.

| Group | Indices | Payloads in bytes |
| --- | --- | --- |
| First | 0, 1 | 90000, 150000 |
| Second | 2, 3, 4 | 130000, 1000, 70000 |
| Third | 5, 6, 7, 8 | 62000, 1000, 1000, 140000 |

Request objects in order `0 2 1 3 6 7 5 8 4`. Both readers must
serve object 2 alone. Once object 1 is consumed the progressive
reader admits 3 and 4 together. The resulting 70,000 pending bytes
prevent the third group of 204,000 bytes from fitting. Even after
reading 6 and 7 individually, the remaining pair still cannot fit.
The last member becomes a singleton.

| Decision | Requests in order | Calls |
| --- | --- | ---: |
| Fixed | [0,1] [2] [3] [5,6,7,8] [4] | 5 |
| Progressive | [0,1] [2] [3,4] [6] [7] [5] [8] | 7 |

Saving one call in the second group cost three calls in the third.
The next comparison should measure how often this happens on
independently generated visits with three or more groups. Test
whether reserving capacity for another untouched group prevents
displacement and quantify how many savings that gives up. Include
the frozen orders as a separate comparison.

## Evidence and verification

The [replay](../../scripts/benchmarks/replay-reconsider-groups.mjs)
verifies the baseline digest and saved summary, then uses inert
buffers of the original lengths with unrelated flat names of matching
byte lengths. No PDF.js code runs. For all 112 primary pairs, seven
disposable Git repositories reproduced the requests, blocked attempts,
traffic and delivered bytes under both decisions. The same 24-object
cap, independent 256 KiB limits on framed replies and pending payload,
and 64 KiB large-object threshold apply.

The [checker](../../scripts/benchmarks/check-reconsider-groups.mjs)
rebuilds the groups from metadata and reconstructs each member's
pending interval from admission through first use. It checks every
[recorded trace](reconsider-groups-traces.json) and generates the
[paired summary](reconsider-groups-results.json). The first checker
run failed with `ReferenceError: large is not defined` after extraction
of the reference partition. Moving the size predicate to module scope
fixed the failure. Thirteen previous reports reproduced byte for byte,
and all 234 focused tests passed. The trace digests cover parsed data
serialized with `JSON.stringify`.

## Reproduction

Use Bash, Git with SHA-1 repositories and Node 22 from the repository
root. After dependency installation the checks run offline.

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/replay-reconsider-groups.mjs | \
  cmp - docs/development/reconsider-groups-traces.json
node scripts/benchmarks/check-reconsider-groups.mjs \
  docs/development/reconsider-groups-traces.json | \
  cmp - docs/development/reconsider-groups-results.json
node scripts/benchmarks/replay-reconsider-groups.mjs --git \
  docs/development/reconsider-groups-traces.json
node --test tests/contract-{import-order,reconsider-groups}.test.js
```
