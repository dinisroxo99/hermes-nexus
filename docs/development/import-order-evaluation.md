# Sensitivity of Git object reads to import order

**Demand predicted the fewest total object reads, while Fence had
the lowest 95th percentile.** Across 28 primary root and order
combinations, Demand required 144 reads and Fence 152. On the largest
graph, Fence consistently needed 11 reads against 17 for Demand.
Changing import order alone switched the minimum on `stamp.js`.

These are cold-visit predictions from [frozen PDF.js metadata](natural-graphs-evaluation.md).
The seven overlapping graphs share one pair of large objects. Their
nested paths remain outside the contract reader's permissions.
We did not load PDF.js, time Git or grade contracts. The results
give no deployment recommendation.

[Protocol](import-order-protocol.md) · [Input inventory](natural-graphs-inventory.json) ·
[Traces](import-order-traces.json) · [Results](import-order-results.json) ·
[Generator](../../scripts/benchmarks/replay-import-order.mjs) ·
[Checker](../../scripts/benchmarks/check-import-order.mjs) ·
[Tests](../../tests/contract-import-order.test.js)

## Primary orders

Start at one of the seven roots in PDF.js revision
`f56dc86014bb00c5a239680df53d2010e9aad0f8`. Visit each reachable
path once in depth-first or breadth-first order. In each traversal
use the saved request order or reverse the children of every parent.
Each root has four distinct primary sequences. All four policies
receive the same requests, starting with an empty store for every
combination. Each cell gives object reads in this order.

1. Sized packs objects in the original listing order.
2. Ends moves the first and last large objects to opposite ends before packing.
3. Fence ends a group at each large object and reads it individually on demand.
4. Demand reads large objects individually and packs smaller objects across gaps.

| Root under src/display | Paths | Depth | Depth reversed | Breadth | Breadth reversed |
|---|---:|---:|---:|---:|---:|
| annotation_layer.js | 15 | 2/2/4/3 | 2/2/4/3 | 2/2/4/3 | 2/2/4/3 |
| editor/annotation_editor_layer.js | 29 | 20/20/11/17 | 13/19/11/17 | 20/20/11/17 | 20/20/11/17 |
| editor/freetext.js | 17 | 8/8/4/3 | 8/8/4/3 | 8/8/4/3 | 8/8/4/3 |
| editor/highlight.js | 20 | 10/10/4/3 | 10/10/4/3 | 10/10/4/3 | 10/10/4/3 |
| editor/ink.js | 20 | 10/10/4/3 | 10/10/4/3 | 10/10/4/3 | 10/10/4/3 |
| editor/signature.js | 23 | 12/12/10/4 | 12/12/4/4 | 12/12/10/4 | 12/12/4/4 |
| editor/stamp.js | 16 | 10/10/4/3 | 2/2/4/3 | 10/10/4/3 | 2/2/4/3 |

On `stamp.js`, Sized and Ends issue one batch followed by
nine individual reads in the original traversal order. Reversing the children allows both groups to fit as they are
requested. The resulting two calls beat Demand's three. On
`signature.js`, reversing the children reduces Fence from ten calls
to four, tying Demand. On `annotation_editor_layer.js`, reversing
depth-first order reduces Sized from 20 to 13 calls. Fence still
uses fewer.

| Policy | Total calls | Median | p95 | Min–max | Blocked groups | Extra calls | Minimum incl. ties | Sole minimum |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Sized | 265 | 10 | 20 | 2–20 | 25 | 205 | 6 | 0 |
| Ends | 271 | 10 | 20 | 2–20 | 25 | 211 | 6 | 0 |
| Fence | 152 | 4 | 11 | 4–11 | 6 | 36 | 6 | 4 |
| Demand | 144 | 3 | 17 | 3–17 | 4 | 52 | 18 | 16 |

A minimum includes every tied policy. The sole minimum column counts
only untied cases. Demand used fewer reads than Fence in 22 primary
cases, more in four and the same number in two. The sums of modeled
pipe bytes ranged from 12,875,754 for Ends to 12,888,600 for Fence.
All policies deliver every object exactly once. Only framing and
request overhead differ.

## Why the largest graph changes the comparison

Both the framed reply and pending payload limits are 262,144 bytes.
A group has at most 24 objects. Each record costs the payload, 48
fixed bytes and the decimal digits of the length. The 65,536-byte
cutoff applies to payload. When a group is first requested, the
reader must have room for its entire payload alongside any unconsumed
bytes, before delivering the triggering object. A blocked group sends
no batch request. Each member then requires an individual read even
if space becomes available later.

In the original depth-first traversal of the 29-path editor layer,
Demand first requests a 13-member group containing 200,753 payload
bytes. Delivering the root leaves 171,136 bytes pending. The next
request, for `src/shared/util.js`, would add another 232,321 bytes.
The 14-member group is blocked and costs 13 extra calls. Together
with the first group and two individual large objects this makes 17.
Fence blocks a smaller group and finishes in 11 calls.

The four blocked Demand groups in the primary cases account for
52 extra calls. Fence blocks six groups but pays 36 extra calls.
Counting only blocks misses the number of objects forced into
individual reads.

## Sensitivity checks

For each root and seed from 0 through 63, assign each path a
SHA-256 priority as specified in the [protocol](import-order-protocol.md).
Choose the lowest-ranked discovered path that has not been visited.
All 68 sequences per root, including the primary four, were distinct.
The variations exercise different valid discovery orders. They have
no measured frequency in any runtime.

Each cell gives the range of calls over 64 variations and the number
of minima including ties in parentheses.

| Root under src/display | Sized | Ends | Fence | Demand |
|---|---:|---:|---:|---:|
| annotation_layer.js | 2 (64) | 2 (64) | 4 (0) | 3 (0) |
| editor/annotation_editor_layer.js | 13–20 (0) | 19–20 (0) | 11 (64) | 17 (0) |
| editor/freetext.js | 8 (0) | 8 (0) | 4 (0) | 3 (64) |
| editor/highlight.js | 2–10 (1) | 2–10 (1) | 4 (0) | 3 (63) |
| editor/ink.js | 10 (0) | 10 (0) | 4 (0) | 3 (64) |
| editor/signature.js | 12 (0) | 12 (0) | 4–10 (49) | 4 (64) |
| editor/stamp.js | 2–10 (17) | 2–10 (17) | 4 (0) | 3 (47) |

| Policy | Total calls | Median | p95 | Min–max | Blocked groups | Extra calls | Minimum incl. ties | Sole minimum |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Sized | 4373 | 10 | 20 | 2–20 | 417 | 3413 | 82 | 0 |
| Ends | 4441 | 10 | 20 | 2–20 | 407 | 3481 | 82 | 0 |
| Fence | 2330 | 4 | 11 | 4–11 | 79 | 474 | 113 | 64 |
| Demand | 2304 | 3 | 17 | 3–17 | 64 | 832 | 302 | 253 |

Demand used fewer calls than Fence in 335 of the 448 variations,
more in 64 and the same number in 49. All 64 losses occurred on the
29-path graph. This one graph offsets much of the saving on the other six. In
`highlight.js`, one variation gave Sized and Ends two calls each
instead of ten. No primary order exposed that change.

## Evidence and verification

The generator checks the original inventory digest and selects the
seven fully resolved graphs within the volume limits. It uses only
their path order, IDs, lengths and static edges. Positions in each
trace are zero-based indices into its original path list. Each array
in `requests` represents one object read. A singleton uses an exact
read. The `blocked` array records the triggering positions. Peak
pending bytes include the triggering member before delivery.

Modeled pipe traffic includes batch stdin, all object stdout and
one long listing. The object read count excludes that listing and
revision queries. The [report](import-order-results.json) records
the range of traffic and peak pending payload, along with per-order
costs. Medians use the middle pair for even counts. The p95 is
nearest-rank. Totals give every root and order equal weight.

The checker reconstructed each discovery sequence and compared
ordered request digests, pressure, calls and bytes against the
[existing predictor](../../scripts/benchmarks/check-shrinking-graphs.mjs).
A separate Python calculation reconstructed pending intervals and
confirmed all 1,904 predictions. For the 112 primary predictions,
the tests exercised the transport using only synthetic buffers of
the same lengths and unrelated flat fixture names. All request groups,
blocked counts and delivered bytes matched. These tests contain no
PDF.js source. Twelve earlier reports reproduced unchanged.

The next experiment should test whether a blocked group can be
reconsidered after serving just the triggering object individually.
Keep the same traces and compare extra calls, peak payload and pipe
bytes against the current per-visit decision. Keep this offline.

## Reproduction

From the repository root with Node 22.22.2 and the locked dependencies,
run the following in Bash. After installing Nexus dependencies, the
study needs neither a network connection nor external checkouts.

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/replay-import-order.mjs | \
  cmp - docs/development/import-order-traces.json
node scripts/benchmarks/check-import-order.mjs \
  docs/development/import-order-traces.json | \
  cmp - docs/development/import-order-results.json
node --test tests/contract-import-order.test.js tests/contract-natural-graphs.test.js
```

The inventory digest covers the stored bytes. The trace digest
covers the parsed structure serialized with `JSON.stringify`.
