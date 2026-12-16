# Git blob reads after an import disappears

Freeze before timing. The [bounded batch study](batch-blobs-evaluation.md)
used all prefetched objects. Measure the cost when a module remains in
Git but drops out of the import graph. Keep this experiment offline.

Use the pinned d3-array and Ramda revisions. Inline the ascending
comparison in leastIndex and replace the sum import in mean with a
local implementation for the numeric array checks. On the other side
introduce a deliberate contract regression in minIndex or median.
Keep the removed dependencies on disk. Check nine contracts on the
base, each edit and both actual Git merges, using a fresh VM per visit.

Test each pair without padding and with 96 KiB or 132 KiB of inert
comment data added to each of two original modules. Each blob must
fit a 256 KiB read. The largest combined reply must trigger real Git
subprocess buffer exhaustion. Reject the entire reply, including
any valid prefix. Count every exact retry. Separate captured stdout
from the size of a complete reply.

Use the same original module list for all five visits. Compare
Single (individual reads), Four (up to 4 objects), Batch (up to 24)
and Trim (up to 24 until a visit in this clone discards prefetched
objects or rejects a group, then individual reads in that clone).
Reset all state per task. Never carry object bytes between clones.
Run exact independent discovery and record an untimed reference with
ordered demand, object IDs, lengths, tree IDs and outcomes before
timing. Verify observed replies, unused bytes, calls, rejected groups,
retry counts, evidence and all verdicts against that reference.

Run consecutive forward and reverse case orders. Warm each strategy
once per case, then use eight paired rounds in balanced order and its
reverse. Include all Git reads in execution, selection, verification,
recovery, contract evaluation and final disposal. Exclude fixture
construction, path discovery, reference grading and report generation.
Keep both raw sessions including any failures.

Report median and nearest-rank p95, strict wins, median paired and
cumulative savings. Compare all grouped arms against Single. The
primary comparison is Trim against Batch for each project and size.
Require all controls, at least seven strict wins out of eight and
positive cumulative savings in each process. Report reductions in
discarded data separately from elapsed time.
