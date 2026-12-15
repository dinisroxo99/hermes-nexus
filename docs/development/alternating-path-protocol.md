# Alternating entry sets under one shared byte limit

Freeze before timing. Use the same unpadded public commits, distinct
edits, changed identity import and full nine-check suites as in the
[five-task study](path-reuse-evaluation.md). Change only the execution
order to A1, B1, A2, B2, A2 with the new import. A is sets or center
and B is grid or keys. Check references, graph names, commits, both
real merge directions and ordered module evidence against the previous
[observations](path-reuse-results.json).

Measure three strategies on every sequence from an empty state.

- Individual reads each requested path directly.
- One retains one graph with at most 2,048 serialized bytes.
- Two retains up to two graphs under the **same total** 2,048-byte
  budget. Evict least recently used entries until both bounds hold.

Count UTF-8 bytes of all serialized keys and path lists. Each key binds
source clone, project, commit, tree and ordered entry paths. Verify
HEAD and tree on each hit. Never share bytes, indexes, VMs or verdicts
across tasks. Charge lookup, discovery, validation and storage. Measure
calls, hits, evictions, retained bytes, and exact reads for new imports.
An oversized graph must fall back to individual queries. Outside the
timer, test exact fit, a one-byte shortage, an oversized single graph,
recency, changed bindings and base movement with or without tree changes.

Run two consecutive processes in opposite project order. Warm each
strategy once per project, then use all six strategy permutations as
paired rounds. Run the full suite on the base, each edit and both
merge results. Exclude fixture setup, merging, reference comparisons
and report formatting. Retain rejected observations. Report median
cumulative time, nearest-rank p95, strict wins, median paired and total
savings. Two must pass every control, win at least five of six rounds
and save time overall in each process for a repeatable advantage per
project and comparator. Keep the experiment offline.
