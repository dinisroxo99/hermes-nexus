import assert from "node:assert/strict";
import { isAbsolute } from "node:path";
import { pathReader } from "./contract-path-reader.mjs";
import { seededBatch } from "./contract-confirmed-paths.mjs";
import { pathSlot } from "./contract-path-slot.mjs";
import { treeReader } from "./contract-tree-reader.mjs";
import { byteLimit } from "./measure-alternating-paths.mjs";
import { runLimitArm } from "./measure-contract-limits.mjs";
import { explicitBatch } from "./measure-contract-paths.mjs";

const now = process.hrtime.bigint;

// One serial sequence. Only an overflow on the original tree can
// change the policy. Edited trees cannot teach the next task anything.
export function createSwitch({ arm = "switch", recordTransport = false } = {}) {
  assert.ok(["switch", "wide", "task", "collect", "seed"].includes(arm));
  const skipAfterBuffer = arm === "task";
  const collectAfterBuffer = arm === "collect" || arm === "seed";
  const confirmedMode = arm === "seed" ? "seed" : "two";
  let key, slot;
  function select(f, binding, suite) {
    const { project, revision, tree } = binding;
    assert.ok(isAbsolute(f.repo));
    assert.ok(typeof project === "string" && project.length > 0 && project.length <= 128);
    for (const oid of [revision, tree]) assert.match(oid, /^[0-9a-f]{40}$/);
    const prefix = suite.entries[0].split("/")[0];
    assert.ok(suite.entries.every((name) => name.startsWith(prefix + "/")));
    const identity = JSON.stringify([f.repo, project, revision, tree, prefix]);
    if (identity !== key) {
      key = identity;
      slot = undefined;
    }
    if (slot) return { mode: confirmedMode, reason: null, probeNs: 0, probe: null, slot };
    const recursive = treeReader(f, { reuse: true, indexed: true, skipAfterBuffer, collectAfterBuffer });
    const transport = recordTransport || skipAfterBuffer || collectAfterBuffer ? { received: null, failure: null } : undefined;
    const reason = recursive.prime(tree, prefix, { wide: arm !== "switch", transport });
    // Snapshot before either reusing the reader or dropping it on overflow.
    const probe = { listings: { ...recursive.stats.listings }, overflow: { ...recursive.overflow } };
    if (transport) probe.transport = transport;
    const probeNs = probe.listings.ns;
    if (!reason) {
      const mode = recursive.stats.collection ? "collect" :
        skipAfterBuffer && transport.failure === "buffer" ? "exact" : "recursive";
      return { mode, reason, probeNs, probe, recursive };
    }
    slot = pathSlot({ capacity: 2, byteLimit });
    return { mode: confirmedMode, reason, probeNs, probe, slot };
  }

  async function run(f, binding, suite, trial, progress, original, start = now()) {
    progress.arm = arm;
    const { mode, reason, probeNs, probe, recursive, slot: paths } = select(f, binding, suite);
    const decision = { mode, reason, probeNs, probe, ns: Number(now() - start) };
    progress.decision = decision;
    let sample;
    if (mode === "seed") {
      sample = await seededBatch(f, binding, suite, trial, progress, original, paths);
    } else if (mode !== "two") {
      // The primed reader serves the original visit, including exact fallback
      // if the response was unusable. Its first listing is already counted.
      sample = await runLimitArm(f, trial, arm, progress, () => recursive);
    } else {
      let metadata;
      const result = await explicitBatch(progress, original, async (calls) => {
        const lookup = await paths(f, binding, suite, calls);
        const { hit, size, storage } = lookup;
        metadata = { hit, size, storage };
        return lookup;
      }, (candidates) => runLimitArm(f, trial, arm, progress, () => pathReader(f, binding, candidates)));
      sample = Object.assign(result.sample, metadata);
    }
    sample.total += decision.ns;
    sample.decision = decision;
    delete progress.decision;
    return sample;
  }
  return { select, run };
}
