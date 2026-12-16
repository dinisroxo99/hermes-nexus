# Static import order and bounded Git requests

Freeze the comparison before calculating outcomes. Use the exact
[public inventory](natural-graphs-inventory.json) and select the seven
PDF.js roots with two distinct large objects, no unresolved static
imports and no volume exclusions. They share one large pair. The
existing literal path exclusion remains active. Model a single cold
visit per root and policy using metadata only. No upstream source,
linking, execution, contract grading, timing or path permission changes.

Use four primary orders. Start at the root and record each path on
first visit. Traverse depth first and breadth first. For each, consider
children in saved request order and in its reverse. Preserve ties and
repeated sequences. Require each path after the root to have already
been discovered through a visited parent. Finish the entire closure.

Separately, test 64 deterministic order variations per root. For seeds
0 through 63 rank each path by the lowercase SHA-256 hex of the UTF-8
JSON serialization of [seed, root, path], breaking ties by path. At
each step visit the lowest-ranked discovered but unvisited path. These
are sensitivity probes. They do not sample a measured runtime distribution.

Compare Sized, Ends, Fence and Demand on the same sequences. Pack in
the saved Git listing order using the existing planner. Charge the
full framed reply against 262,144 bytes, up to 24 objects per group.
Independently cap pending payload at 262,144 bytes, checking before
the triggering object is delivered. A group that cannot fit on first
demand stays individual for the rest of the visit. Require each
unique object once, no pending contents at the end and identical
delivered bytes for all policies.

Report object read calls, blocked groups, extra calls from blocking,
peak pending payload and modeled pipe bytes. Include batch stdin,
all object stdout and one long tree listing in traffic. Exclude tree
identity calls and listings from the object call count. Compare the
range of object calls within each root, including every tied minimum.
Report the four primary orders separately from variation counts and
median and nearest-rank p95 calls. Preserve the traces and verify them
with an independent reconstruction. Do not infer elapsed time, runtime
order or a production recommendation from the predictions.
