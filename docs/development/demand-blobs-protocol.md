# Reading large objects only when requested

Freeze before timing. The [byte sizing study](sized-blobs-evaluation.md)
avoided output overflow but still discarded 293,722 bytes per task on
the largest Ramda edit. Test whether separating large objects saves
traffic and what it costs when all imports remain necessary.

Use the six [shrinking cases](shrinking-graphs-reference.json) unchanged.
For each one, add a matched case where the import is retained under a
local alias. Keep both pinned projects, the other edit and its deliberate
regression, both Git merge directions, original path discovery, five
visits with independent VMs and nine checks per visit. Require the same
positive and negative results across each pair. Freeze an independent
trace of exact reads before timing. Run offline in disposable clones.

- Single reads each missing object individually.
- Sized groups up to 24 objects within a 256 KiB framed reply.
- Fence treats every payload of at least 64 KiB as a singleton and
  ends the current group at that boundary.
- Demand uses the same cutoff, packing the remaining small objects
  in their original order across gaps. Both variants read large
  objects individually only if demanded.

The cutoff is one quarter of the reply budget. Sized, Fence and Demand
charge the long tree listings and apply the same group limits. Preserve
the pending payload cap, whole-reply validation, exact recovery and
clone-local, task-local caching. Check physical request order, unused
payload, listing and object bytes, Git calls, retries, evidence and
time. Count pipe traffic as batch stdin plus all successful stdout,
including the five tree identities with line feeds. Exclude command
arguments, stderr, fixture construction, original path discovery,
reference grading and reporting. Require zero rejected replies with
correct metadata and no large payload in a Fence or Demand batch.
Test cutoff and recovery separately.

Run consecutive forward and reverse case orders. Warm up each arm
once per case per process, then run eight paired rounds in the
balanced order and its reverse. Preserve raw runs and failures.
Report medians, nearest-rank p95, strict wins, median paired and
cumulative savings. Compare Demand with each other arm. Primary
comparison is Demand against Sized on each 132 KiB shrinking case.
Require less unused payload and lower pipe traffic separately per
case. For a repeatable timing win require at least seven strict
wins in eight and positive cumulative savings in each process.
Report unchanged-graph costs and smaller cases separately. Keep
the study offline regardless of the result.
