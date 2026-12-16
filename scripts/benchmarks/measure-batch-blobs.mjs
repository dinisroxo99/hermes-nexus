import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { confirmationCases } from "./bounded-confirmation-cases.mjs";
import { inRepository } from "./conflict-git.mjs";
import { blobTransport } from "./contract-batch-blobs.mjs";
import { createSwitch } from "./contract-overflow-switch.mjs";
import { captureProject } from "./measure-contract-blobs.mjs";
import { collectPolicy } from "./measure-tree-policy.mjs";
import { balancedOrders } from "./timing-statistics.mjs";
import { schedule } from "./tree-policy-cases.mjs";

const now = process.hrtime.bigint;
export const orders = balancedOrders(["single", "four", "batch", "cut"]);
export const cases = () => confirmationCases().filter((item) => item.expectedShape.bytes === 73728);

function createReader({ arm }) {
  const policy = createSwitch({ arm: "seed", recordTransport: true });
  return { async run(f, binding, suite, trial, progress, original, start) {
    const { fixture, stats, close } = blobTransport(f, arm);
    try {
      const sample = await policy.run(fixture, binding, suite, trial, progress, original, start);
      const finish = now();
      close();
      sample.total += Number(now() - finish);
      return { ...sample, arm, transport: stats };
    } catch (error) {
      close();
      progress.arm = arm;
      progress.transport = stats;
      throw error;
    }
  } };
}

export const plan = { ...schedule, orders, switchArms: orders[0],
  warmup: ["two", ...orders[0]], createSwitch: createReader };

if (process.argv[1] === import.meta.filename) {
  const [directory, order] = process.argv.slice(2);
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  const items = cases();
  for (const item of order === "forward" ? items : items.reverse()) {
    const ok = await captureProject(session, item.id, (progress) =>
      inRepository(resolve(directory), item.spec, (f) => collectPolicy(f, item, progress, plan)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}
