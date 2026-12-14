import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parseCalibration } from "../scripts/benchmarks/calibration-parse.mjs";

const manifest = new URL("../scripts/benchmarks/once-cases.json", import.meta.url);
const [d3, ramda] = JSON.parse(fs.readFileSync(manifest, "utf8")).tasks;
const parse = (caller, arm = "once") =>
  parseCalibration(ramda.edits, arm, "provider: array && size === 0 ? null : filtered\ncaller: " + caller);

test("the call must occur exactly once before any other operand in Once", () => {
  for (const expression of [
    "empty", "false", "result || result", "result ? result : empty", "result + (1 * result)",
    "empty || result", "true && result", "false ? result : empty", "empty ?? result", "1 + result"
  ]) {
    const verdict = parse(expression);
    assert.equal(verdict.formatValid, true, expression);
    assert.equal(verdict.syntaxValid, true, expression);
    assert.equal(verdict.requiredCall, false, expression);
    assert.equal(verdict.status, "invalid_answer");
  }
  assert.equal(parse("1 + result", "named").status, "proposed");
});

test("one invocation as the first operand survives nested suffixes, unaries and whitespace", () => {
  for (const expression of ["result ?? empty", "result && (1 + 2)", "result ? empty : (1 ? false : null)",
    "!result", "-result / 2", "+result * 2", "result === 0 ? empty : undefined"]) {
    const once = parse(expression);
    assert.equal(once.status, "proposed");
    assert.equal(once.requiredCall, true);
    assert.deepEqual(once, parse(expression, "named"));
    assert.equal(once.expressions[1].split(ramda.edits[1].anchor).length, 2);
  }
  const crlf = "provider:\t2*sigma\r\ncaller:\tresult/2\r\n";
  assert.equal(parseCalibration(d3.edits, "once", crlf).status, "proposed");
});

test("Named labels, alias identity and the closed AST grant still apply", () => {
  for (const text of ["result();", "result.foo", "result2", "result / unknown", "result + f()",
    "result /* hidden */", "result, result", "result = 1", "result + 'result'", "result // ignored"]) {
    assert.equal(parse(text).status, "invalid_answer", text);
  }
  for (const answer of ["2 * sigma\nresult / 2", "caller: result\nprovider: sigma", "provider: result\ncaller: result",
    "provider: 2 * sigma\ncaller: result\nmore", "provider: 2 * sigma\ncaller: "]) {
    assert.equal(parseCalibration(d3.edits, "once", answer).status, "invalid_answer");
  }
});
