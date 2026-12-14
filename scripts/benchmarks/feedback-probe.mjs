// Only a failed public provider example may contribute a diagnostic to a correction prompt.
import fs from "node:fs";
import { withSubjects } from "./example-acceptance.mjs";
import { probes } from "./example-probes.mjs";

export function providerFailure(task, examples, provider) {
  const checks = probes(task, examples);
  const { call, after: expected } = examples.change;
  // The frozen parser supplies fresh copies of the same input for before and after.
  // Capture the arguments with inert callbacks so only the real provider runs, once.
  let input;
  checks.measure(xs => { input ??= xs; }, () => {});
  const value = provider(input);
  if (typeof value !== "boolean" && (!Number.isSafeInteger(value) || Object.is(value, -0))) {
    throw new Error("unsupported_feedback_value");
  }
  const actual = String(value);
  if (actual === expected) throw new Error("passing_example");
  return {call, expected, actual};
}

if (process.argv[1] === import.meta.filename) {
  try {
    const { task, examples, directory } = JSON.parse(fs.readFileSync(0, "utf8"));
    const result = await withSubjects(task, directory, f => providerFailure(task, examples, f));
    process.stdout.write(JSON.stringify(result) + "\n");
  } catch {
    // Exceptions can contain project or model text. Keep them out of the evidence.
    process.exitCode = 2;
  }
}
