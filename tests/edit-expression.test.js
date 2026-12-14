import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validateExpression } from "../scripts/benchmarks/edit-expression.mjs";

const manifest = new URL("../scripts/benchmarks/edit-cases.json", import.meta.url);
const tasks = JSON.parse(fs.readFileSync(manifest, "utf8")).projects.flatMap((p) => p.cases);
const [range, ascending, mathMod, fallback] = tasks;

test("unchanged expressions ignore token spacing and parentheses but respect precedence", () => {
  for (const task of tasks) {
    for (const answer of [task.anchor, "(" + task.anchor + ");", "(( " + task.anchor + " ))"]) {
      assert.deepEqual(validateExpression(task, answer), { status: "unchanged" });
    }
  }
  assert.equal(validateExpression(range, "n < 3 ?\n1 : +step").status, "unchanged");
  assert.equal(validateExpression(fallback, "v == null || (v !== v) ? d : v").status, "unchanged");
  assert.equal(validateExpression(mathMod, "(m % p) + (p % p)").status, "proposed");
});

test("proposals support bounded ternaries, comparisons, arithmetic, booleans and plain code fences", () => {
  const values = [
    [ascending, "a == null ? b == null ? 0 : 1 : b == null ? -1 : a < b ? -1 : a > b ? 1 : a >= b ? 0 : NaN"],
    [mathMod, "m % p < 0 ? m % p + p : m % p + 0"],
    [range, "n === 2 ? (start > stop ? -1 : 1) : +step"],
    [fallback, "v !== v || v === '' || v == null ? d : v"],
    [fallback, "v === undefined || v === false || v === true ? d : v"]
  ];
  for (const [task, expression] of values) {
    for (const lang of ["", "js", "javascript"]) {
      const answer = "\x60\x60\x60" + lang + "\n" + expression + ";\n\x60\x60\x60";
      assert.deepEqual(validateExpression(task, answer), { status: "proposed", expression });
    }
  }
});

test("non-expression answers and operations outside the local grammar are rejected", () => {
  const bad = [
    null, {}, [], "v".repeat(513), "", "I suggest d", "return v;", "v; d", "v); (d", "v, d", "v/**/+d",
    "v => d", "v = d", "d++", "v ||= d", "++d", "v & d", "v[d]", "v.d", "v?.d", "d()", "new d", "this",
    "String(v)", "process", "eval", "import('fs')", "await d", "v as never", "{}", "[]", "/x/", "1n",
    "Infinity", "1e9999", "'text'", "`d`", "a", "m", "{}", "null // hidden", "v\\u0000"
  ];
  for (const answer of bad) assert.deepEqual(validateExpression(fallback, answer), { status: "invalid_answer" });
});
