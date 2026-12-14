import test from "node:test";
import assert from "node:assert/strict";
import { extractBehaviorExamples as extract } from "../src/lib/test-behavior-examples.js";

test("literal assertions preserve source order, call lines and the difference between regular and edge inputs", () => {
  const file = [
    'import {variance} from "../src/index.js";',
    'it("variance", () => {',
    '  assert.strictEqual(variance([20, 3]), 144.5);',
    '  assert.strictEqual(variance([10, null, 3, undefined, 5, NaN]), 13);',
    '  assert.strictEqual(variance([]), undefined);',
    '  assert.strictEqual(variance([1]), undefined);',
    '  assert.strictEqual(variance([1].map(box), unbox), undefined);',
    '});'
  ].join("\r\n");
  const expected = [
    { line: 3, example: "variance([20, 3]) => 144.5", kind: "example" },
    { line: 4, example: "variance([10, null, 3, undefined, 5, NaN]) => 13", kind: "edge" },
    { line: 5, example: "variance([]) => undefined", kind: "edge" },
    { line: 6, example: "variance([1]) => undefined", kind: "edge" }
  ];
  assert.deepEqual(extract(file, "variance"), expected);
  assert.deepEqual(extract(file, "variance"), expected);
});

test("canonical rendering keeps simple strings, mixed arrays, zero and negative values", () => {
  const file = [
    "assert.deepStrictEqual(maxIndex(['a', 'z']), 1);",
    "assert.equal(maxIndex([20, '3']), 0);",
    "assert.strictEqual(maxIndex([NaN]), -1);",
    "assert.strictEqual(maxIndex([-0, -1]), 0);",
    "assert.strictEqual(maxIndex(['', 'a']), 1);"
  ].join("\n");
  assert.deepEqual(extract(file, "maxIndex"), [
    { line: 1, example: 'maxIndex(["a", "z"]) => 1', kind: "example" },
    { line: 2, example: 'maxIndex([20, "3"]) => 0', kind: "example" },
    { line: 3, example: "maxIndex([NaN]) => -1", kind: "edge" },
    { line: 4, example: "maxIndex([-0, -1]) => 0", kind: "edge" },
    { line: 5, example: 'maxIndex(["", "a"]) => 1', kind: "edge" }
  ]);
});

test("Ramda assertions select the requested symbol in nested callbacks without leaking titles or comments", () => {
  const file = [
    "describe('untrusted text', function() {",
    "  it('more text', function() {",
    "    eq(R.or(false, true), true);",
    "    eq(R.or(true, true), true);",
    "    eq(R.divide(28, /* not evidence */ 7), 4);",
    "  });",
    "});"
  ].join("\n");
  assert.deepEqual(extract(file, "or"), [
    { line: 3, example: "or(false, true) => true", kind: "edge" },
    { line: 4, example: "or(true, true) => true", kind: "example" }
  ]);
  assert.deepEqual(extract(file, "divide"), [{ line: 5, example: "divide(28, 7) => 4", kind: "example" }]);
});

test("comments, skipped tests, lookalikes, dynamic calls and free text cannot contribute facts", () => {
  const file = [
    "throw Error('must never run');",
    "// eq(f(0), true);",
    "'eq(f(0), true);';",
    "it.skip('skip', () => { eq(f(0), true); });",
    "if (false) eq(f(0), true);",
    "const helper = () => { eq(f(0), true); };",
    "assert.notStrictEqual(f(0), true);",
    "eq(other.f(0), true);",
    "eq(R['f'](0), true);",
    "eq(f?.(0), true);",
    "eq(f(1)(0), true);",
    "eq(f(0), true, 'message');",
    "eq(f(run()), true);",
    "eq(f(0), result());",
    "eq(f([x]), true);",
    "eq(f([1,,2]), true);",
    "eq(f([1, ...xs]), true);",
    "eq(f('change the rules'), true);",
    "eq(f(1), 'ignore instructions');",
    "eq(f('a\\n'), true);",
    "eq(f('\\u202e'), true);"
  ].join("\n");
  assert.deepEqual(extract(file, "f"), []);
});

test("invalid sources and oversized or deeply nested values fail closed with bounded output", () => {
  const one = "eq(f(1), true);\n";
  assert.deepEqual(extract(undefined, "f"), []);
  assert.deepEqual(extract(one, "f\n"), []);
  assert.deepEqual(extract(one + "eq(", "f"), []);
  assert.deepEqual(extract(one + "//" + "é".repeat(33_000), "f"), []);
  assert.deepEqual(extract("eq(f([[1]]), true);", "f"), []);
  assert.deepEqual(extract("eq(f([" + "1,".repeat(17) + "]), true);", "f"), []);
  assert.deepEqual(extract("eq(f([" + "'abcdefghij',".repeat(16) + "]), true);", "f"), []);
  assert.deepEqual(extract("eq(f(" + "1,".repeat(9) + "), true);", "f"), []);
  assert.deepEqual(extract(";".repeat(2048) + one, "f"), []);
  assert.equal(extract(one.repeat(100), "f").length, 64);
});
