# Finding naturally large objects on static import paths

Freeze before inspecting the five [public revisions](natural-graphs-projects.json).
The [position experiment](blob-position-evaluation.md) used two padded
modules. None of the 419 original JavaScript files in that study
reached the 64 KiB threshold. Check five additional libraries with
JavaScript source trees. These are purposive release snapshots, not
a random sample or an estimate of prevalence.

Fetch exact public commits into new bare repositories in a separate
preparation step. Read Git trees and objects offline. No checkouts,
package installation from those projects, module linking, evaluation,
contract timing or model grading. Keep object identities, sizes and
static edges as evidence. Do not copy upstream source into the report.

Inventory regular mode 100644 JavaScript files under src/ at each
revision. Count nonregular candidates separately. A large object has
at least 65,536 payload bytes. Limit each source read to 262,144 bytes.
Verify object identity and valid UTF-8 without NUL. Record unavailable
or unparseable modules and unsupported imports. A missing Git object
invalidates the scan. Use the JavaScript module parser to collect
static imports and re-exports only. Follow exact relative paths under
src/ without aliases, extension inference or external dependencies.
Ignore dynamic and CommonJS dependencies. Treat cycles as a single
visit to each reachable path.

Start separately at every readable module. Count roots reaching two
distinct large object IDs, including the entry itself. Separate known
co-occurrence from a fully resolved static closure. Record all applicable
exclusions. For each closed graph check the reader's 96-path limit,
per-path and total name budgets, long listing and payload budgets, and
existing literal path grammar. Report candidates before and after the
grammar check. Identify whether the two large blobs can force separate
replies by their framed lengths alone. Eligibility here is structural.
It cannot establish trusted execution, default exports, independent
acceptance checks, real demand order or speed.

Preserve both positive and negative results. Verify every summary by
replay from saved metadata, repeat the offline scan, and exercise the
boundaries with isolated fixtures. Do not relax the contract runner,
change the installed plugin or time third-party code in this phase.
