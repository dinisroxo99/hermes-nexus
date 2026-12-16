import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { readStageDeclaration } from "../src/lib/workflow-stage-inputs.js";

const header = (body, eol = "\n") => `---\n${body}\n---\n`.replaceAll("\n", eol);
const stage = { id: "review", dependencyStages: [], proposedTransition: { id: "done" } };
const valid = 'stage: "revi\\u0065w"\nrequiredInputs:\n  - tests\n  - design # source\ndependsOn: [plan]';
const accepted = { required: ["design", "tests"], dependsOn: ["plan"] };
const fixedSize = (padding) => header(`${valid}\n#${padding}`);
const atLimit = "x".repeat(2048 - Buffer.byteLength(fixedSize("").slice(0, -1)));

test("ordered bindings, flow and block lists, quoted escapes and CRLF retain their projections", () => {
  const withTransitions = `${valid}\npreviousStages: [plan]\nnextStages:\n  - verify\n  - done`;
  assert.deepEqual(readStageDeclaration(header(withTransitions, "\r\n"), "review", stage), {
    ...accepted, nextStages: ["done", "verify"], previousStages: ["plan"]
  });
  assert.deepEqual(readStageDeclaration(header(valid), "review", stage), accepted);
  assert.deepEqual(readStageDeclaration(header(valid), "review"), {
    status: "unknown", reason: "invalid_declaration"
  });
});

test("refusal shape, priority and the inclusive UTF-8 header limit are unchanged", () => {
  assert.deepEqual(readStageDeclaration(fixedSize(atLimit), "review", stage), accepted);
  assert.deepEqual(readStageDeclaration(header(valid), "other", stage), { status: "unknown", reason: "stage_mismatch" });
  const cases = [
    ["# Review", "no_declaration"],
    ["---\n" + valid, "incomplete_header"],
    [fixedSize(atLimit.slice(1) + "é"), "incomplete_header"],
    [header(valid + "\nstage: review"), "invalid_declaration"],
    [header(valid + "\n--- # second document\nstage: other\nrequiredInputs: []"), "invalid_declaration"],
    [header(valid.replace("[plan]", "&steps [plan]")), "invalid_declaration"],
    [header(valid.replace("- tests", "- !!str tests")), "invalid_declaration"],
    [header(valid.replace("[plan]", "[plan, a, b, c, d, e, f, g, h]")), "invalid_declaration"]
  ];
  for (const [source, reason] of cases) {
    assert.deepEqual(readStageDeclaration(source, "review", stage), { status: "unknown", reason });
  }
});

const childProgram = `
  import { readStageDeclaration } from './src/lib/workflow-stage-inputs.js';
  if (!process.env.LOG_TOKENS || !process.env.LOG_STREAM) throw new Error('test flags missing');
  const safe = '---\\nstage: review\\nrequiredInputs: [design]\\n# synthetic-document-marker\\n---\\n';
  const invalid = safe.replace('[design]', '[!unknown synthetic-invalid-marker]');
  const results = [safe, invalid].map((source) => readStageDeclaration(source, 'review'));
  process.stdout.write(JSON.stringify(results));
`;

test("YAML diagnostic flags in an isolated child cannot emit stage document content", () => {
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", childProgram], {
    cwd: new URL("../", import.meta.url),
    env: { ...process.env, LOG_TOKENS: "1", LOG_STREAM: "1" },
    encoding: "utf8", timeout: 10000
  });
  assert.ifError(run.error);
  assert.equal(run.status, 0, run.stderr);
  assert.equal(run.stderr, "");
  assert.equal(run.stdout, JSON.stringify([
    { required: ["design"] }, { status: "unknown", reason: "invalid_declaration" }
  ]));
});
