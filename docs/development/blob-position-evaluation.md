# When large Git objects occupy the middle of a group

**Changing the packing order saved 39.5–44.1% of elapsed time in the
two primary Ramda cases.** Ends and Demand each beat Sized in 32 of
32 paired rounds across those cases. Both prevented three blocked
groups per task. The result depends on the placement and size of the
files. Neither strategy produced a repeatable timing win against Sized
at 96 KiB or with the two large objects already at the ends.

**Keep this offline.** The large files were simulated with comments.
A separate count found no unmodified JavaScript source file at the
64 KiB cutoff among 419 files in the two pinned projects. The timing
results do not establish an improvement on either original library.
The installed Hermes plugin is unchanged.

[Protocol](blob-position-protocol.md) · [Results](blob-position-results.json) ·
[Forward](blob-position-forward.json) · [Reverse](blob-position-reverse.json) ·
[Interior traces](blob-position-reference.json) ·
[Runner](../../scripts/benchmarks/measure-blob-position.mjs) ·
[Replay](../../scripts/benchmarks/check-blob-position.mjs) ·
[Tests](../../tests/contract-blob-position.test.js)

## Primary comparisons

We reproduced the [earlier diagnostic](demand-blobs-gaps.json) before
timing. Both primary cases add 132 KiB to each of two internal modules
in Ramda. The mean edit drops the sum import or retains it under an
alias. The other branch introduces a deliberate median regression.
The table reports each process separately, forward / reverse, with
eight comparisons per process. Positive savings favor the named
reader against Sized.

| Imports | Reader | Wins | Median paired ms | Total ms saved | Time saved |
|---|---|---:|---:|---:|---:|
| Removed | Ends | 8 / 8 | 114.87 / 81.15 | 982.72 / 640.88 | 44.1% / 39.5% |
| Removed | Demand | 8 / 8 | 116.55 / 78.45 | 935.37 / 585.62 | 42.0% / 36.1% |
| Kept | Ends | 8 / 8 | 182.60 / 101.91 | 1456.82 / 880.18 | 40.5% / 44.0% |
| Kept | Demand | 8 / 8 | 161.08 / 108.71 | 1295.75 / 870.88 | 36.0% / 43.5% |

When the import was removed, Ends reduced calls from 43 to 17 and
Demand from 43 to 19. Ends sent and received 21,190 more bytes than
Sized. Demand saved 251,304 bytes. With the import kept, calls fell
from 54 to 18 and 21 respectively. Both transferred slightly more
bytes than Sized. Demand did not meet the timing threshold against
Ends in any case. We did not test equivalence.

## What changes and what stays fixed

The [cases](../../scripts/benchmarks/blob-position-cases.mjs) use a
pinned Ramda revision, 18 original paths and three placements in Git
order. Numbers start at one.

| Placement | Files under source | Positions | Still needed after dropping the import |
|---|---|---|---|
| Outer | `add.js`, `sum.js` | 1, 18 | Neither |
| Gaps | `internal/_createReduce.js`, `internal/_xwrap.js` | 4, 14 | Neither |
| Used | `internal/_curry1.js`, `internal/_isPlaceholder.js` | 5, 10 | Both |

Each placement changes which files carry the comments. Each case
preserves the unpadded edit's demand order, path names, unmodified
object IDs and contract results. The length of each padded object
increases by exactly the specified amount. The four readers run
against the same trees within a case. In particular, Ends changes
only the order in which the fresh objects are packed. The Git path
listing, underlying files and module evidence are identical to Sized.

- Sized groups fresh objects in listing order, accounting for the
  full framed response including decimal lengths.
- [Ends](../../scripts/benchmarks/contract-sized-blobs.mjs) moves the
  first and last fresh objects of at least 64 KiB to the two ends of
  the sequence. It preserves the relative order of the rest and leaves
  the sequence intact when fewer than two qualify. It uses no earlier
  execution trace to choose the order.
- Fence ends each group at a large object and reads it individually
  only when requested. Demand also reads large objects individually
  but groups small objects across the gaps.

All arms share the 24-object limit, 256 KiB framed reply limit,
independent 256 KiB pending payload limit, live size listings, full
reply validation and exact recovery. Git calls are synchronous. If
still unconsumed bytes from a previous reply plus the next group's
payload would exceed the pending cap, that group uses individual
reads for the rest of the visit. This can affect many calls even
though each individual reply fits. A blocked group sends no batch
request. There were no rejected replies or exact retries after error.

In the 132 KiB Gaps cases Sized's first requested group starts near
the end of the listing. It still holds a large object when the reader
needs a group containing another one. Ends places a large object last,
where it becomes a singleton. This avoids holding both in pending
groups at once. In the 132 KiB Used cases the larger modules remain
necessary, yet blocking still fell from three groups to zero. Ends
saved 24.6–35.8% there across the two import patterns and processes.

## Calls and bytes

The case number is KiB added to each file. **Kept** denotes the
retained import. Each cell gives Git calls / blocked groups / unused
payload bytes / pipe bytes for one task. Counts matched across rounds
and processes. Pipe bytes include batch stdin, framed batch stdout,
individual reads, five tree listings and five tree IDs with line feeds.
They exclude argv and stderr.

| Case | Sized | Ends | Fence | Demand |
|---|---:|---:|---:|---:|
| 96 outer | 15/0/417458/855918 | 15/0/417458/855918 | 19/0/22520/460228 | 19/0/22520/460228 |
| 96 outer kept | 15/0/0/645720 | 15/0/0/645720 | 21/0/0/645156 | 21/0/0/645156 |
| 96 gaps | 15/0/417458/855918 | 15/0/417458/855918 | 24/0/11122/447628 | 19/0/21734/459442 |
| 96 gaps kept | 15/0/0/645720 | 15/0/0/645720 | 27/0/0/645156 | 21/0/0/645156 |
| 96 used | 15/0/24242/659306 | 15/0/24242/659306 | 25/0/16547/650307 | 21/0/24242/658742 |
| 96 used kept | 15/0/0/645720 | 15/0/0/645720 | 27/0/0/645156 | 21/0/0/645156 |
| 132 outer | 17/0/293722/879266 | 17/0/293722/879266 | 19/0/22520/607684 | 19/0/22520/607684 |
| 132 outer kept | 18/0/0/866625 | 18/0/0/866625 | 21/0/0/866340 | 21/0/0/866340 |
| 132 gaps | 43/3/276906/858202 | 17/0/293848/879392 | 24/0/11122/595084 | 19/0/21734/606898 |
| 132 gaps kept | 54/3/0/863301 | 18/0/0/866625 | 27/0/0/866340 | 21/0/0/866340 |
| 132 used | 34/3/16547/870296 | 18/0/24242/880211 | 25/0/16547/871491 | 21/0/24242/879926 |
| 132 used kept | 42/3/0/864405 | 18/0/0/866625 | 27/0/0/866340 | 21/0/0/866340 |

## Time and paired comparisons

Two consecutive processes visited the cases in opposite orders. Each
case used one warm-up per arm and eight measured rounds per process in
balanced order. The clock includes listing, planning, validation, reads,
recovery, independent VM execution and all checks. It excludes setup,
path discovery, reference grading and reporting. Cells give median / p95
in milliseconds, forward then reverse. Nearest-rank p95 is the maximum
of eight observations.

| Case | Sized | Ends | Fence | Demand |
|---|---:|---:|---:|---:|
| 96 outer | 64.67/93.11 · 182.18/195.02 | 65.07/88.75 · 178.04/188.70 | 74.46/92.39 · 198.88/222.49 | 73.50/93.96 · 195.55/235.64 |
| 96 outer kept | 109.20/120.74 · 243.36/264.96 | 108.24/135.44 · 241.60/263.62 | 124.31/142.66 · 277.41/311.03 | 120.50/159.44 · 275.75/325.37 |
| 96 gaps | 80.92/89.89 · 159.68/169.05 | 79.46/88.65 · 160.82/220.73 | 102.36/144.63 · 197.10/214.37 | 91.91/125.98 · 176.56/219.58 |
| 96 gaps kept | 130.82/146.92 · 197.38/225.57 | 130.57/147.07 · 204.33/231.23 | 166.34/190.97 · 263.68/275.74 | 151.14/182.68 · 222.52/245.11 |
| 96 used | 102.97/157.97 · 156.91/176.00 | 107.53/138.23 · 156.38/207.53 | 136.00/161.98 · 198.05/242.74 | 116.33/148.33 · 176.30/210.47 |
| 96 used kept | 181.27/197.29 · 172.40/194.81 | 176.47/251.02 · 173.15/222.24 | 221.99/247.43 · 206.19/253.73 | 192.91/235.95 · 190.49/232.65 |
| 132 outer | 131.50/139.94 · 128.81/171.84 | 126.31/153.18 · 134.93/168.90 | 130.57/142.27 · 129.87/164.05 | 128.87/141.28 · 136.88/164.70 |
| 132 outer kept | 217.94/250.82 · 156.08/204.77 | 222.34/273.33 · 163.83/196.93 | 233.78/379.76 · 165.08/193.00 | 230.97/261.15 · 168.49/183.82 |
| 132 gaps | 273.93/318.04 · 204.02/234.23 | 155.94/170.80 · 117.87/163.97 | 190.34/238.36 · 135.81/140.77 | 158.65/182.35 · 125.32/164.80 |
| 132 gaps kept | 443.32/506.47 · 241.86/317.71 | 267.82/293.67 · 139.24/185.52 | 301.06/312.77 · 162.16/218.25 | 280.24/336.87 · 140.71/154.88 |
| 132 used | 259.37/287.00 · 195.48/221.93 | 185.22/281.10 · 144.79/172.09 | 215.74/229.18 · 161.03/202.39 | 187.62/214.61 · 148.47/182.26 |
| 132 used kept | 441.54/504.97 · 171.20/193.59 | 312.35/320.14 · 110.47/131.36 | 346.54/468.93 · 137.54/169.39 | 316.47/352.61 · 114.80/132.46 |

Cells below give strict wins / cumulative time saved for the first
reader relative to the second, forward then reverse. A negative saving
means the first reader took longer. A repeatable win needs at least
seven strict wins and positive total savings in each process. The
[report](blob-position-results.json) also lists median paired and total
savings in nanoseconds for every comparison.

| Case | Demand vs Sized | Ends vs Sized | Demand vs Fence | Demand vs Ends |
|---|---:|---:|---:|---:|
| 96 outer | 0/-9.4% · 0/-11.0% | 5/-0.1% · 8/3.5% | 6/1.3% · 4/-1.4% | 2/-9.2% · 0/-15.0% |
| 96 outer kept | 1/-18.8% · 0/-14.7% | 3/-1.5% · 5/2.5% | 4/-1.2% · 5/0.2% | 1/-17.1% · 1/-17.6% |
| 96 gaps | 0/-22.4% · 0/-13.7% | 3/0.2% · 3/-5.1% | 6/6.8% · 7/7.2% | 0/-22.7% · 1/-8.2% |
| 96 gaps kept | 0/-16.3% · 0/-12.0% | 5/-0.5% · 2/-1.9% | 7/9.1% · 8/12.5% | 0/-15.8% · 0/-10.0% |
| 96 used | 1/-11.1% · 0/-14.9% | 4/0.2% · 3/-3.7% | 7/11.6% · 8/10.5% | 1/-11.3% · 1/-10.8% |
| 96 used kept | 1/-11.9% · 1/-14.1% | 3/-4.4% · 4/-3.8% | 8/11.7% · 8/10.8% | 1/-7.2% · 1/-9.9% |
| 132 outer | 3/0.8% · 3/-3.8% | 5/0.3% · 3/-3.2% | 6/1.5% · 3/-1.9% | 4/0.5% · 5/-0.6% |
| 132 outer kept | 2/-5.9% · 3/-1.6% | 4/-3.0% · 4/1.6% | 5/8.1% · 3/0.7% | 3/-2.8% · 1/-3.3% |
| 132 gaps | 8/42.0% · 8/36.1% | 8/44.1% · 8/39.5% | 8/17.0% · 6/3.5% | 4/-3.8% · 1/-5.6% |
| 132 gaps kept | 8/36.0% · 8/43.5% | 8/40.5% · 8/44.0% | 6/4.4% · 7/14.4% | 2/-7.5% · 5/-0.8% |
| 132 used | 8/26.3% · 8/22.4% | 8/25.7% · 8/24.6% | 8/10.1% · 7/9.7% | 3/0.9% · 2/-2.9% |
| 132 used kept | 8/26.9% · 8/32.6% | 8/31.8% · 8/35.8% | 7/9.4% · 8/15.6% | 2/-7.3% · 1/-5.0% |

## Verification and limitations

All 34,560 timed results matched the exact reader, including 2,304
expected negatives. Each of 768 measured tasks executed nine checks
on five visits covering the base, both edits and both real merge
directions. Every visit started with a fresh VM. Only verified demanded
bytes could persist within the same clone and task. Each edit pair
merged cleanly to the same tree in both directions. No model generated
or graded the edits.

Replay independently reconstructed the physical request digests,
blocked groups and traffic from exact traces. The three prior readers
also matched the original untimed Gaps observations. A separate Python
calculation reproduced both sessions, request order, costs and paired
timing statistics. Ten earlier reports reproduced unchanged.

The first new boundary test measured 261,988 bytes for an expected
262,144. Its four mock IDs were one character each. Replacing them
with full 40-character IDs restored the missing 156 header bytes.
The exact-limit and one-byte-over cases then passed. This affected
only the synthetic test. Both raw timing sessions used full Git IDs
and are preserved as captured.

These measurements cover one edit pair, a single host and two large
objects per tree. A source inventory counted regular mode 100644
JavaScript files in each original pinned source directory.

| Project | Source directory | Files | Files at least 64 KiB | Largest file | Bytes |
|---|---|---:|---:|---|---:|
| d3-array | src | 61 | 0 | blur.js | 4082 |
| Ramda | source | 358 | 0 | index.js | 13630 |

Next, check additional public revisions for naturally large modules
that occur together on reachable import paths. Record exclusions and
the number of eligible graphs before running any timed contracts.
Avoid a rollout decision based on padded files.

## Reproduction

Use Bash, Node 22.22.2 and Git 2.43.0 on Linux x64. From the repository
root, replay the saved sessions without timing Git.

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-blob-position.mjs \
  docs/development/blob-position-{forward,reverse}.json | \
  cmp - docs/development/blob-position-results.json
node --test tests/contract-{shrinking-graphs,sized-blobs,demand-blobs,blob-position}.test.js
```

For new measurements prepare the [pinned public clones](paired-edits.md#reproduce-grading-without-a-model).
Run only trusted fixtures. A fresh VM separates module state between
visits and does not sandbox arbitrary code.

```bash
set -euo pipefail
projects=$(realpath ../edit-projects)
out=$(mktemp -d)
node --experimental-vm-modules scripts/benchmarks/probe-demand-blobs.mjs \
  "$projects" | cmp - docs/development/demand-blobs-gaps.json
node --experimental-vm-modules scripts/benchmarks/blob-position-cases.mjs \
  "$projects" | cmp - docs/development/blob-position-reference.json
for order in forward reverse
do
  node --experimental-vm-modules scripts/benchmarks/measure-blob-position.mjs \
    "$projects" "$order" > "$out/$order.json"
done
node scripts/benchmarks/check-blob-position.mjs \
  "$out/forward.json" "$out/reverse.json" > "$out/report.json"
```

The corpus digest hashes the previous [on-demand corpus](demand-blobs-evaluation.md)
digest followed by the interior reference file digest, both lowercase
SHA-256 hex strings. Session digests cover parsed structures serialized
with `JSON.stringify`. Timing values and session digests will vary.

To reproduce the separate source inventory with the same clones, run

```bash
node --input-type=module - "$projects" <<'JS'
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { frozenCases } from "./scripts/benchmarks/measure-shrinking-graphs.mjs";
for (const { item } of frozenCases()) {
  if (item.kib) continue;
  const root = item.project === "ramda" ? "source/" : "src/";
  const listing = execFileSync("git", [
    "-C", join(process.argv[2], item.project), "ls-tree", "-rlz", item.revision, "--", root
  ], { encoding: "utf8" });
  const files = listing.split("\0")
    .map((s) => /^100644 blob [0-9a-f]{40} +(\d+)\t(.+\.js)$/.exec(s))
    .filter(Boolean).map((m) => ({ bytes: Number(m[1]), path: m[2] }))
    .sort((a, b) => b.bytes - a.bytes);
  console.log(item.project, item.revision, files.length,
    files.filter((f) => f.bytes >= 65536).length, files[0]);
}
JS
```
