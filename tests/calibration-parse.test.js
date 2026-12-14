import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parseCalibration } from "../scripts/benchmarks/calibration-parse.mjs";

const manifest = new URL("../scripts/benchmarks/calibration-cases.json", import.meta.url);
const [transpose, nil] = JSON.parse(fs.readFileSync(manifest, "utf8")).tasks;
const parse = (answer, format = "named") => parseCalibration(transpose.edits, format, answer);

test("format changes transport only, preserving the same sealed expressions", () => {
  const lines = "null\nresult ?? empty";
  const expected = parse(lines, "lines");
  assert.deepEqual(expected.expressions, ["null", "(transpose(arguments)) ?? ([])"]);
  assert.ok(expected.formatValid && expected.syntaxValid && expected.requiredCall);
  const named = parse("provider:null\r\ncaller:result ?? empty\r\n");
  assert.deepEqual(named, expected);
  const other = parseCalibration(nil.edits, "named", "provider: x == null || x === ''\ncaller: !result || x === ''");
  assert.equal(other.status, "proposed");
  assert.equal(other.expressions[1], "!(isNil(x)) || x === ''");
});

test("reject missing, misplaced, duplicated and unexpected fields", () => {
  for (const answer of [null, 3, "null\nresult", "caller:null\nprovider:result", "provider:null\ncaller:",
    "provider:null\ncaller:result\nextra: 1", "provider:null\nprovider:null", "provider:null\ncaller:result\n\n"]) {
    assert.equal(parse(answer).formatValid, false);
  }
  assert.equal(parse("provider:null\ncaller:result", "lines").formatValid, false);
  assert.equal(parse("provider:null\ncaller:caller:result").syntaxValid, false);
  assert.equal(parse("provider:null\ncaller:result", "unregistered").status, "invalid_answer");
});

test("measure valid syntax independently of a missing or conditional call", () => {
  for (const answer of ["1.1", "result || result", "true && result", "false ? result : empty"]) {
    const row = parse("provider:null\ncaller:" + answer);
    assert.ok(row.formatValid && row.syntaxValid);
    assert.equal(row.requiredCall, false);
    assert.equal(row.status, "invalid_answer");
  }
  for (const answer of ["result()", "x", "result;", "result.foo", "result /* x */", "result = empty", "1 +"]) {
    const row = parse("provider:null\ncaller:" + answer);
    assert.equal(row.syntaxValid, false);
    assert.equal(row.requiredCall, null);
    assert.equal(row.status, "invalid_answer");
  }
  const unchanged = parse("provider:null\ncaller:(result)");
  assert.equal(unchanged.status, "unchanged");
  assert.equal(unchanged.requiredCall, true);
});
