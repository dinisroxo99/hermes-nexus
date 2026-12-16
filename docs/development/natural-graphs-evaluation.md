# Naturally large objects on public import paths

**No root in the five pinned revisions meets the current contract
reader's requirements for a graph with two large objects.** Seven
PDF.js roots have fully resolved static graphs within the volume
limits. All seven depend on the same pair of large modules and use
nested paths outside the reader's grammar. Keep the existing path
rules. We ran no third-party code and measured no contract times.

The [previous timing study](blob-position-evaluation.md) added comments
to two modules. In this study all sizes come from the original Git
objects. We chose five JavaScript libraries before inspecting the
snapshots. This is a feasibility check on those revisions.

[Protocol](natural-graphs-protocol.md) · [Manifest](natural-graphs-projects.json) ·
[Inventory](natural-graphs-inventory.json) · [Results](natural-graphs-results.json) ·
[Scanner](../../scripts/benchmarks/scan-natural-graphs.mjs) ·
[Replay](../../scripts/benchmarks/check-natural-graphs.mjs) ·
[Tests](../../tests/contract-natural-graphs.test.js)

## What qualified

Each regular mode 100644 file ending in `.js` under `src/` can be a
root. All 1,402 such paths parsed. Three mode 100755 paths are recorded
separately. There are 1,401 distinct objects within the five inventories.
Two Three.js shader modules share an ID. Traversal resolves imports by
path and counts large objects and payload by distinct ID within a root.

- **Large** counts files of at least 65,536 bytes.
- **Closed** counts roots whose entire static import graph resolved.
- **Together** counts roots reaching at least two distinct large objects,
  including the root itself, even if other imports were unresolved.
- **Resolved** counts roots satisfying both Closed and Together.
- **Bounded** applies the reader's volume limits to Resolved.
- **Eligible** also requires every reachable path to match the
  [current literal path grammar](../../scripts/benchmarks/merge-contract-runner.mjs).

| Pinned project | Files | Large | Closed | Together | Resolved | Bounded | Eligible |
|---|---:|---:|---:|---:|---:|---:|---:|
| [openlayers/openlayers v10.6.1](https://github.com/openlayers/openlayers/tree/072200668c0d58e598df6c28f5798b9b468713f0/src) | 361 | 2 | 324 | 0 | 0 | 0 | 0 |
| [mrdoob/three.js r180](https://github.com/mrdoob/three.js/tree/0af9729d0c143a86a1d725d6e2c3ad83301f3f34/src) | 709 | 5 | 660 | 8 | 0 | 0 | 0 |
| [mozilla/pdf.js v5.4.296](https://github.com/mozilla/pdf.js/tree/f56dc86014bb00c5a239680df53d2010e9aad0f8/src) | 193 | 10 | 168 | 17 | 7 | 7 | 0 |
| [Leaflet/Leaflet v1.9.4](https://github.com/Leaflet/Leaflet/tree/d15112c9e8ac339f0f74f563959d0423d291308d/src) | 81 | 0 | 1 | 0 | 0 | 0 | 0 |
| [d3/d3-geo v3.1.1](https://github.com/d3/d3-geo/tree/8c53a90ae70c94bace73ecb02f2c792c649c86ba/src) | 58 | 0 | 23 | 0 | 0 | 0 | 0 |
| Total | 1402 | 17 | 1176 | 25 | 7 | 7 | 0 |

The 25 roots with a pair have three distinct outcomes.

- All eight Three.js roots reach a dependency on the excluded mode
  100755 file `src/cameras/OrthographicCamera.js`. They already exceed
  96 paths before following that edge. Two also exceed 16 KiB of names.
- Ten PDF.js roots have incomplete graphs. Eight import outside the
  selected directory and two depend on external names. Five also
  exceed 96 paths. Seven include a pair whose combined framed replies
  alone exceed 256 KiB. All seven have an unresolved edge.
- The other seven PDF.js roots meet all measured volume limits.
  The current reader accepts JavaScript files directly under `src/`
  or `src/internal/` in these projects. Every path in each of these
  seven graphs falls outside that grammar.

OpenLayers contains two large files but no single root reaches both
through the edges we could resolve. Leaflet and d3-geo have no large
files. Leaflet's 356 static requests omit the JavaScript extension.
The scanner follows exact names and makes no bundler assumptions.

## Seven bounded graphs

All seven reach [annotation_layer.js](https://github.com/mozilla/pdf.js/blob/f56dc86014bb00c5a239680df53d2010e9aad0f8/src/display/annotation_layer.js)
at 117,680 bytes and [editor/tools.js](https://github.com/mozilla/pdf.js/blob/f56dc86014bb00c5a239680df53d2010e9aad0f8/src/display/editor/tools.js)
at 72,106 bytes. With Git framing the two replies occupy 189,893 bytes.
That pair fits the 262,144-byte limit. The complete payload in every
row exceeds it. Counting large files alone cannot predict a blocked
group. These roots overlap and provide only one distinct pair.

| Root under src/display | Paths | Distinct objects | Payload bytes | Listing bytes |
|---|---:|---:|---:|---:|
| annotation_layer.js | 15 | 15 | 378021 | 1338 |
| editor/annotation_editor_layer.js | 29 | 29 | 622860 | 2686 |
| editor/freetext.js | 17 | 17 | 413711 | 1526 |
| editor/highlight.js | 20 | 20 | 449336 | 1827 |
| editor/ink.js | 20 | 20 | 447459 | 1807 |
| editor/signature.js | 23 | 23 | 483546 | 2104 |
| editor/stamp.js | 16 | 16 | 403726 | 1427 |

A root describes a single source tree. We checked 96 paths, 256 bytes
per name, 16 KiB of names including terminators, 64 KiB of long listings,
256 KiB per object and 4 MiB of unique payload. The listing count
includes SHA-1 IDs, padded sizes, separators and NUL terminators. This
does not measure cache occupancy across successive edits or clones.

## Verification and limits

The [preparation script](../../scripts/benchmarks/prepare-natural-graphs.sh)
fetches commit and tree metadata, then selected source objects into
fresh bare repositories. The first OpenLayers preparation failed when
Git kept the initial blob filter for the explicit object fetch.
The second fetch now requests those objects with `--no-filter --refetch`.
The script disconnects the temporary stores. Two complete preparations
then produced byte-identical offline inventories and reports.

The offline scanner disables Git transport, rejects missing objects,
checks sizes and recomputes the Git blob ID of every inspected file.
It records oversize, invalid text and syntax exclusions without trying
to execute the source. It reads only the pinned tree, never a working
copy. Node parses static imports and re-exports without linking or
evaluating the modules. A [second parser](../../scripts/benchmarks/verify-natural-imports.mjs)
using TypeScript 6.0.3 independently confirmed all 5,627 distinct
requests counted per object. A separate Git and Python traversal
reproduced the reachability counts, budgets and exclusions.

Static imports exclude dynamic loading and CommonJS calls. Unsupported
imports, paths outside the source root, missing paths, mode mismatches
and unparseable objects keep a graph open. We do not infer package
aliases, runtime demand, default exports, suitable acceptance checks
or safe execution from a closed graph. No language model was needed
for deterministic source inspection. The contract runner, installed
Hermes plugin, conflict scoring and production settings are unchanged.

Next, replay the four grouping policies on the seven bounded PDF.js
graphs using only recorded IDs, lengths and static edges. Compare
explicitly defined visit orders and measure sensitivity to that choice.
Keep simulated demand separate from observed executions. Require
independent evidence of real blocking before extending the reader.

## Reproduction

Use Bash, Node 22.22.2, Git 2.43.0 and the locked dependencies on
Linux x64. From the Nexus root, replay saved evidence without the
five repositories. The checker verifies the exact inventory digest
including the recorded Node version and trailing newline.

```bash
set -euo pipefail
npm ci
node scripts/benchmarks/check-natural-graphs.mjs \
  docs/development/natural-graphs-inventory.json | \
  cmp - docs/development/natural-graphs-results.json
node --test tests/contract-natural-graphs.test.js
```

To reconstruct the evidence, use a fresh directory. Only the preparation
step needs GitHub access. It does not check out any project or install
its dependencies.

```bash
set -euo pipefail
out=$(mktemp -d)
bash scripts/benchmarks/prepare-natural-graphs.sh "$out/public"
node --experimental-vm-modules scripts/benchmarks/scan-natural-graphs.mjs \
  "$out/public" > "$out/inventory.json"
cmp "$out/inventory.json" docs/development/natural-graphs-inventory.json
node scripts/benchmarks/verify-natural-imports.mjs "$out/public"
node scripts/benchmarks/check-natural-graphs.mjs "$out/inventory.json" | \
  cmp - docs/development/natural-graphs-results.json
```
