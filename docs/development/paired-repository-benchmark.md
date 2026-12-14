# Paired repository benchmark

[Results and limitations](paired-repository-results.md) · [Earlier fixture](paired-hermes-benchmark.md)

This benchmark asks which production modules or tests depend on a file through static local imports.
It scores the paths Nexus supplies separately from the answer a Hermes agent returns. A correct path set
in the evidence earns no task credit on its own.

## Reproduce the comparison

Use Linux with Node 22, Git, Python 3.12 and a checkout containing the pinned Nexus commit.
Use LF checkouts for byte-identical inputs. Run from the repository root. Supply a separate writable
directory outside both projects for each output. The runner creates the last directory itself.

```bash
npm ci
git clone --branch v6.2.0 https://github.com/sindresorhus/p-limit.git ../p-limit
node --experimental-vm-modules scripts/benchmarks/verify-repository-cases.mjs ../p-limit
python3 -B scripts/benchmarks/paired_repositories.py --p-limit ../p-limit \
  --adaptive --output ../discovery-five
python3 -B scripts/benchmarks/paired_repositories.py --p-limit ../p-limit \
  --adaptive --extended --output ../discovery-thirty
```

These commands run the actual Nexus producers without inference. A shallow checkout can use
`--hermes-nexus /path/to/full/clone` as the **source project**. Producer code always comes from
the checkout containing the script. Supply the actual pinned commits in both local repositories.

| Project | Source revision | Core | Additional |
|---|---|---:|---:|
| [Hermes Nexus](https://github.com/dinisroxo99/hermes-nexus/tree/e6e65acbf14324a2f62e0999983fb49a379ddfdc) | `e6e65acbf14324a2f62e0999983fb49a379ddfdc` | 3 | 25 |
| [p-limit](https://github.com/sindresorhus/p-limit/tree/7d14b3f04aa990f621a853e24e2a4b796baf1ec9) | `7d14b3f04aa990f621a853e24e2a4b796baf1ec9` | 2 | 0 |

For inference use a separate clean [Hermes source checkout](https://github.com/NousResearch/hermes-agent/tree/903a57c540917cedd30c7d971938f1af7bdf60e2)
with no ignored or untracked files. Keep its Python environment and model assets outside that checkout.
The interpreter must provide Hermes runtime dependencies, the OpenAI Chat Completions client and SQLite
deserialization. The runner checks the actual model and server bytes against the
[Coder protocol](paired-hermes-coder-protocol.md). The measured CPU build was llama.cpp b12230.
Supply your own local assets. No provider account is required.

```bash
python3 -B scripts/benchmarks/paired_repositories.py --p-limit ../p-limit \
  --adaptive --with-hermes --repeats 1 --retain-sessions \
  --hermes ../hermes-clean --python /path/to/venv/bin/python \
  --llama-server /path/to/llama-server --gguf /path/to/coder.gguf \
  --output ../hermes-five
```

Add `--extended` for all 30 cases, with 120 sessions per repeat across four arms.
Omit `--adaptive` for the first three arms only. Repeats range from one to eight.
The runner rotates arm order and includes reversed orders. A five-case single repeat is unbalanced.
Keep the machine idle for timing studies. Use a new directory and retain failed runs separately.

For the earlier eight-file Coder experiment use the same local assets and the separate fixed protocol.
Use a fresh JSON destination and a new private session directory.

```bash
python3 -B scripts/benchmarks/paired_hermes.py --compact-cohort --model qwen2.5-coder-1.5b \
  --threads 3 --repeats 2 --hermes ../hermes-clean --python /path/to/venv/bin/python \
  --llama-server /path/to/llama-server --gguf /path/to/coder.gguf \
  --output ../coder-replay.json --session-dir ../coder-private
python3 -B -m unittest discover -s tests -p 'test_paired*.py'
```

The last command checks the harness and rescores the committed observations. It runs without a model.

## Frozen questions and acceptance

The [five core cases](../../scripts/benchmarks/repository-cases.json) and
[25 additional cases](../../scripts/benchmarks/repository-extension.json) record the question, target,
expected set and an independently reviewable explanation. The producer receives the target, task title
and requested role. The model receives the question and sorted tracked file inventory. Neither receives
the expected list or oracle explanation as input.

For Nexus, trace reverse top-level relative import declarations from the named file until no new files
appear. Exclude the target and keep the requested directory and role. The expected sets were cross-checked
independently using Acorn on Git blobs. Dynamic loading, re-exports, subprocess use and textual mentions
are outside this question. For p-limit, the JavaScript runner imports the implementation. The TypeScript
declaration check imports the same specifier with extension substitution to the declaration file.

The optional verifier above checks all 30 sets directly from Git blobs using V8's module parser.
It never links or evaluates the modules. It accepts a second positional path to a full Nexus clone.
This second check targets these frozen revisions only. V8 also reports re-export requests, and
stripping TypeScript can remove type-only edges. Agreement here cannot validate those constructs
in a different project. Use Node 22.22.2 for the experimental VM and type-stripping APIs.

A completed response must contain only `{"paths":["..."]}`, optionally fenced as JSON. Order is irrelevant.
Duplicate keys, malformed structures and prose are invalid. Extra, missing or repeated paths fail exact
matching. An interrupted or failed session remains unscored. No model-authored code is executed.

## Evidence delivered to each arm

| Arm | Additional system context |
|---|---|
| A · baseline | None |
| B · nexus | The original JSON projection of Context Pack and Impact, including provider, symbols, affected files, candidate tests and coverage |
| C · compact | The original shorter rendering of the same selected symbols, paths and coverage |
| D · adaptive | An experimental role-specific static import brief with a partial coverage notice |

The B projection is narrower than a complete Context Pack. For B and C the retrieval diagnostic measures
the affected list for production questions and the test candidate list for test questions. A test path in
the production list counts as unexpected. D measures the selected paths in the brief. This comparison
changes graph construction, depth, filtering and rendering together.

D opts into `native.typescript.static-imports@1` through the trusted analyzer options
`{ staticImports: true, requiredCapabilities: ["dependencies"] }`. The default analyzer is unchanged.
The provider parses JS, JSX, TS and TSX files from the bounded snapshot, deduplicates file edges and
uses TypeScript resolution over that snapshot for TS imports. JS imports require literal local JS/JSX files.
Malformed files, unsupported languages, imports outside the snapshot, aliases, dynamic loads and re-exports
can leave gaps. All results remain structural and partial. Empty results cannot establish safety.

The internal `buildStaticImportBrief` accepts a registered project ID and `{ target, kind, maxBytes }`.
It rejects worktree selectors and unknown fields. `kind` is `production` or `tests`. Impact follows at most
five hops with up to 32 affected files and 32 test candidates. Role classification uses file conventions,
including root runners and tsd files, independently of any trimming of the candidate list. Each selected
path carries its reason, heuristic role and structural witness in the result. The text defaults to 2,048
UTF-8 bytes and supports 256 through 8,192. The coverage object distinguishes role exclusions, rendering
truncation and upstream limits. This experiment adds no HTTP parameter or runtime privilege.

## Controls and interpretation

- Each trial starts a fresh local server, detached Git clone, Hermes home and SQLite session. Evidence is
  reused only within a run at the verified project revision and source snapshot. Git status, including
  ignored paths, and HEAD are checked before and after. This is a read-only experiment on trusted public
  projects. The Python socket restrictions and tool allowlist do not establish OS confinement.
- All arms use Qwen2.5-Coder-1.5B Q4_K_M, three CPU threads, temperature zero, seed 42, one 65,536-token
  slot, four iterations, 160 output tokens per completion, a 110-second agent budget and 135-second worker
  timeout. Hermes owns conversation execution. The only tool reads a listed regular UTF-8 Git blob,
  checks its object ID and rejects content over 64 KiB. See `overReadLimit` for excluded files.
- `result.json` retains planned rows, execution outcomes, per-case provenance, fingerprints and matched
  distributions. `report.md` presents the comparison. `sessions.csv` accompanies requested inference.
  Updates replace each file atomically. Treat JSON as the primary record after interruption.
  Exit 2 signals missing evidence or an incomplete requested measurement. Incorrect answers can still
  constitute a complete measurement. A shared revision failure invalidates all arms. A missing optional
  projection can leave the other arms measurable. An unevaluated impact has no retrieval score.
- Native prompt tokens equal input plus cache reads and writes. Total adds output once. Hermes turn calls
  and persisted API counts are distinct observations. Missing counters or prices stay unknown. The reader
  uses the selected session once. No delegation tool is exposed. `seconds` measures agent execution.
  `generationMs` measures producer work separately from project preparation and process startup.
- Precision and recall pool path counts over observed cases. Exactness requires set equality.
  First-attempt success uses completed responses, including invalid answers, with planned and unscored counts
  shown separately. Pairwise contrasts use two completed arms with both observations present for that metric.
  Complete groups require positive native API evidence in every arm.
- Private snapshots may contain conversations and machine context. Keep `sessions/` out of Git and review
  any answers and errors before sharing a report. Retained hashes support local checks with the
  [session reader](../../scripts/nexus_session_usage/). Retries, human interventions, regressions,
  conflict accuracy and writes beyond the checkout remain unmeasured.
