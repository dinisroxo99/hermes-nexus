// Only the two pinned contract shapes are supported. Never evaluate text supplied by an operator.
import fs from "node:fs";

const names = new Map([
  ["d3-leastindex", ["leastIndex", "scan"]],
  ["ramda-mean", ["mean", "median"]]
]);

function literal(token) {
  if (token === "null") return null;
  if (token === "undefined") return undefined;
  if (token === "NaN") return NaN;
  const n = Number(token);
  if (!Number.isSafeInteger(n) || String(n) !== token) throw new Error("invalid_example_literal");
  return n;
}

function probe(name, call, expected) {
  const match = /^([a-zA-Z]+)\(\[([a-zA-Z0-9,-]*)\]\)$/.exec(call);
  if (!match || match[0] !== call || match[1] !== name || call.length > 96) throw new Error("invalid_example_call");
  const input = match[2] ? match[2].split(",").map(literal) : [];
  const value = literal(expected);
  if (Number.isNaN(value)) throw new Error("unsupported_example_equality");
  return {
    text: call + " === " + expected,
    check(fn) {
      try { return fn([...input]) === value; } catch { return false; }
    }
  };
}

export function probes(task, examples) {
  const [provider, caller] = names.get(task);
  const { change, preserve } = examples;
  const before = probe(provider, change.call, change.before);
  const after = probe(provider, change.call, change.after);
  const keep = preserve.map(({ call, expected }) => probe(caller, call, expected));
  if (change.before === change.after || !keep.length) throw new Error("invalid_examples");
  return {
    text: ["After the edit each JavaScript check must be true.", after.text, ...keep.map(p => p.text)].join("\n"),
    measure(f, g) {
      return { before: before.check(f), after: after.check(f), preserved: keep.map(p => p.check(g)) };
    }
  };
}

if (process.argv[1] === import.meta.filename) {
  const { task, examples, directory } = JSON.parse(fs.readFileSync(0, "utf8"));
  const checks = probes(task, examples);
  const result = { text: checks.text };
  if (directory) {
    const { withSubjects } = await import("./example-acceptance.mjs");
    result.observed = await withSubjects(task, directory, checks.measure);
  }
  process.stdout.write(JSON.stringify(result) + "\n");
}
