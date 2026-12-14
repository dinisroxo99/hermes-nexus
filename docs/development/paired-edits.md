# Paired code changes on independent projects

[Protocol](paired-edit-protocol.md) · [Results](paired-edit-results.md) · [Earlier retrieval study](paired-repository-results.md)

For four additional tasks and two model sizes see [Adaptive context from existing behavior](paired-behavior.md).

The runner collects proposals from real local Hermes sessions. A separate grader applies each eligible
change using Git and runs executable tests against the edited module. The unit of work is one expression
in an existing source file. Each prompt includes the complete original file and names the exact span.
This removes file discovery as a prerequisite and tests a narrow class of changes.

## Reproduce grading without a model

Use Linux with Node 22.22.2, Python 3.12 and Git. The project directories must be named
`d3-array` and `ramda`. The two Git pins, task instructions, allowed names and replacement anchors are
in [edit-cases.json](../../scripts/benchmarks/edit-cases.json). The grader does not install dependencies
in the projects or execute their package scripts.

```bash
npm ci
mkdir ../edit-projects
git clone --branch v3.2.4 --depth 1 https://github.com/d3/d3-array.git ../edit-projects/d3-array
git clone --branch v0.30.1 --depth 1 https://github.com/ramda/ramda.git ../edit-projects/ramda
python3 -B scripts/benchmarks/grade_edits.py --projects ../edit-projects \
  --proposals docs/development/paired-edit-proposals.json --output ../regraded-edits
```

Open `report.md` for the comparison, `edits.csv` for the individual attempts and `result.json`
for every assertion group, control and patch digest. The grader expects a new output directory.
Use `patches/<patchSha256>.patch` for model submissions and `references/<patchSha256>.patch`
for the four independent positive controls. Identical patches share one file per directory.
Review each outcome before considering a patch. Failing proposals remain available for diagnosis.
Reference patches never count towards model scores.

A public replay checks the supplied records against the frozen contract and recomputes the projected
inputs and test results. The native session databases are private. Their verification flags will be false
when those files are absent. Timings and checkout-bound identifiers can also differ on replay.
For the [constrained follow-up](paired-edit-grammar.md), substitute
`docs/development/paired-edit-constrained-proposals.json` and use a separate output directory.

## Check original project behavior separately

The optional comparison below uses the original, unmodified Mocha test file for each function.
It does not change the frozen acceptance score. Use an isolated directory for the two trusted
tools. The runner creates temporary clones under that directory so Node can resolve internmap.

```bash
npm install --ignore-scripts --prefix ../edit-tools mocha@10.8.2 internmap@2.0.3
python3 -B scripts/benchmarks/check_edit_upstream.py --tools ../edit-tools \
  --projects ../edit-projects --proposals docs/development/paired-edit-proposals.json \
  --output ../upstream-comparison
```

Inspect `upstream.json` for the base checks, reference changes and tested proposals. Match
`patchSha256` to the primary report. This runs the actual project entry points and tests under
Node 22 with Mocha configuration discovery disabled. Use only the trusted pinned repositories
and verified local tools. The three feature requests explicitly replace existing expectations.
The numerical fix must preserve the existing tests.

## Collect a new comparison

Use the [pinned Hermes checkout, Python environment, CPU server and model](paired-repository-benchmark.md#reproduce-the-comparison).
Keep the host idle when measuring elapsed time. All output directories must be new.

```bash
python3 -B scripts/benchmarks/edit_sessions.py --projects ../edit-projects \
  --hermes ../hermes-clean --python /path/to/venv/bin/python \
  --llama-server /path/to/llama-server --gguf /path/to/coder.gguf \
  --repeats 1 --retain-sessions --output ../new-proposals
python3 -B scripts/benchmarks/grade_edits.py --projects ../edit-projects \
  --proposals ../new-proposals/proposals.json --sessions ../new-proposals/sessions \
  --output ../new-edit-results
```

One repeat schedules 16 attempts, rotating the four arms over four tasks. The optional repeat count
ranges from one through eight. The collection process persists its plan before inference and replaces
`proposals.json` atomically after each row. An incomplete measurement exits with status 2. A closed
cohort with recorded timeouts or unavailable rows is still gradable. A pending or running row prevents
grading. Unsuccessful answers by themselves do not cause a nonzero process exit.

To collect the follow-up, add `--constrained` to the collection command. Use new paths for both
commands. The grader checks the grammar template, task-specific grammar and follow-up protocol
digests as well as an empty tool inventory and explicit zero reads on completed sessions.
Keep both sets of results. This mode changes two aspects of the model interaction.

With `--sessions`, the grader checks retained database digests, native usage and cost metadata.
For completed sessions it also matches the first user message and final assistant message against the
prompt digest and submitted answer. Missing snapshots remain unverified. These checks corroborate the
recorded files locally. They cannot establish an external chain of custody for a JSON file supplied by
a third party. Keep snapshots private and review any report before sharing.

## Scope of the experiment

- Each original commit must fail the requested behavior and pass every preservation check. Independent
  reference patches must then pass. A broken control stops grading.
- The grader rebuilds its grant from the trusted manifest. The model supplies only expression text.
  The expression parser checks syntax and a closed AST grammar. It rejects statements, comments,
  assignment, calls, property access, unknown names and invalid wrappers. Formatting-only changes do
  not count as edits.
- The grader constructs a diff, runs `git apply --check`, applies it to a new detached clone and compares
  HEAD, Git status, the index, changed paths and exact file bytes before and after the tests.
  A scope or infrastructure error cannot earn a pass. Invalid proposals have no regression observation.
- The [acceptance suite](../../scripts/benchmarks/edit-acceptance.mjs) loads the actual JavaScript entry
  module and the allowed Ramda helpers using Node VM modules, with restricted imports, a heap limit and
  timeouts. The checked corpus has trusted pinned source. A VM context alone provides no OS sandbox.
- The original [guarded worker](hermes-guarded-worker.md) reported `linux_bubblewrap_required` on this
  host. There is no automatic fallback in that worker. This benchmark uses a separate test-only grader.
  Hermes receives no write tool. The experiment gives no assurance about arbitrary runtime writes,
  free-form patches, full upstream test suites or deployment safety.

Run the local regression tests with `node --test tests/edit-*.test.js` and
`python3 -B -m unittest discover -s tests -p 'test_edit*.py'`.
