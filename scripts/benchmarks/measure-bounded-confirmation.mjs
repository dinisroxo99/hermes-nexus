import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { confirmationCases } from "./bounded-confirmation-cases.mjs";
import { inRepository } from "./conflict-git.mjs";
import { createSwitch } from "./contract-overflow-switch.mjs";
import { captureProject } from "./measure-contract-blobs.mjs";
import { collectPolicy } from "./measure-tree-policy.mjs";
import { balancedOrders } from "./timing-statistics.mjs";
import { schedule } from "./tree-policy-cases.mjs";

export const orders = balancedOrders(["individual", "two", "switch", "wide"]);

export async function measureConfirmation([directory, order], rounds) {
  const plan = { ...schedule, orders: rounds, createSwitch: ({ arm }) => createSwitch({ arm, recordTransport: true }) };
  assert.ok(directory && ["forward", "reverse"].includes(order));
  const environment = { git: execFileSync("git", ["--version"], { encoding: "utf8" }).trim(),
    node: process.version, v8: process.versions.v8, platform: process.platform, arch: process.arch };
  const session = { environment, order, results: [] };
  const cases = confirmationCases();
  for (const item of order === "forward" ? cases : cases.reverse()) {
    const ok = await captureProject(session, item.id, (progress) =>
      inRepository(resolve(directory), item.spec, (f) => collectPolicy(f, item, progress, plan)));
    if (!ok) break;
  }
  console.log(JSON.stringify(session));
  if (session.failure) process.exitCode = 1;
}

if (process.argv[1] === import.meta.filename) await measureConfirmation(process.argv.slice(2), orders);
