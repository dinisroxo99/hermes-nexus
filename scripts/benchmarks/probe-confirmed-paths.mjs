// Exercise rejection after an entire real batch has collected its paths.
// This negative control runs separately from the timed processes.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { confirmationCases } from "./bounded-confirmation-cases.mjs";
import { inRepository } from "./conflict-git.mjs";
import { createSwitch } from "./contract-overflow-switch.mjs";
import { collectPolicy } from "./measure-tree-policy.mjs";
import { schedule } from "./tree-policy-cases.mjs";

async function rejectedBatch(f, item) {
  let tested = false;
  function instrument() {
    const policy = createSwitch({ arm: "seed", recordTransport: true });
    if (tested) return policy;
    return { async run(repo, binding, suite, trial, progress) {
      if (tested) return policy.run(repo, binding, suite, trial, progress);
      const expected = structuredClone(trial.expected);
      const verdicts = expected[0].reverse.results;
      const name = Object.keys(verdicts)[0];
      assert.equal(typeof verdicts[name], "boolean");
      verdicts[name] = !verdicts[name];
      const attempt = {};
      await assert.rejects(policy.run(repo, binding, suite, { ...trial, expected }, attempt),
        /Changed checks or tree/);
      assert.equal(attempt.decision.mode, "seed");
      assert.equal(attempt.decision.reason, "bytes");
      const { results, sample, seedTiming } = attempt.rejected;
      assert.deepEqual(results, trial.expected);
      assert.equal(sample.evidence, item.reference.evidence[0]);
      assert.deepEqual(sample.collection.names, item.reference.graphs[0].paths);
      assert.equal(seedTiming.admission, 0);
      const retry = await policy.run(repo, binding, suite, trial, progress);
      assert.equal(retry.decision.probe, null);
      assert.equal(retry.hit, false);
      assert.equal(retry.storage.admitted, true);
      assert.equal(retry.evidence, sample.evidence);
      const repeat = await policy.run(repo, binding, suite, trial, progress);
      assert.equal(repeat.hit, true);
      assert.equal(repeat.evidence, retry.evidence);
      tested = true;
      return retry;
    } };
  }
  // Instrument only the first task of the warm-up. Leave the normal
  // sequence and all fixture construction and validation intact.
  const plan = { ...schedule, orders: [["seed"]], createSwitch: instrument };
  const observed = await collectPolicy(f, item, {}, plan);
  assert.ok(tested);
  assert.deepEqual(observed.references, item.reference.references);
  assert.deepEqual(observed.rounds[0][0].map((s) => s.hit), [false, false, true, true, true]);
  return item.id;
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  const items = confirmationCases().filter((item) => item.expectedShape.bytes === 73728);
  assert.equal(items.length, 2);
  for (const item of items) {
    const id = await inRepository(resolve(process.argv[2]), item.spec, (f) => rejectedBatch(f, item));
    console.log(id, "rejected, retried cold and reused after successful checks");
  }
}
