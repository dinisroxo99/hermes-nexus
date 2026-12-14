import ts from "typescript";

const K = ts.SyntaxKind;
const assertions = new Set(["assert.strictEqual", "assert.deepStrictEqual", "assert.equal", "eq"]);
const wrappers = new Set(["describe", "it", "test"]);
const maxBytes = 64 * 1024;
const maxExamples = 64;

function scalar(node) {
  if (ts.isStringLiteral(node) && /^[a-zA-Z0-9]{0,12}$/.test(node.text)) {
    return { text: JSON.stringify(node.text), edge: node.text === "" };
  }
  if (ts.isNumericLiteral(node) && Number.isFinite(Number(node.text))) {
    return { text: String(Number(node.text)), edge: Number(node.text) === 0 };
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === K.MinusToken && ts.isNumericLiteral(node.operand)) {
    const operand = scalar(node.operand);
    if (operand) return { text: "-" + operand.text, edge: true };
  }
  if (ts.isIdentifier(node) && ["NaN", "undefined"].includes(node.text)) return { text: node.text, edge: true };
  if (node.kind === K.TrueKeyword) return { text: "true", edge: false };
  if (node.kind === K.FalseKeyword) return { text: "false", edge: true };
  if (node.kind === K.NullKeyword) return { text: "null", edge: true };
}

function literal(node) {
  if (!ts.isArrayLiteralExpression(node)) return scalar(node);
  if (node.elements.length > 16) return;
  const entries = node.elements.map(scalar);
  if (entries.some((entry) => !entry)) return;
  return {
    text: "[" + entries.map((entry) => entry.text).join(", ") + "]",
    edge: entries.length < 2 || entries.some((entry) => entry.edge)
  };
}

function callName(node, source) {
  if (!ts.isCallExpression(node) || node.questionDotToken || node.typeArguments) return;
  const callee = node.expression;
  if (ts.isIdentifier(callee)) return callee.getText(source);
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)) return callee.getText(source);
}

function exampleOf(call, source, symbol) {
  const [subject, expected] = call.arguments;
  const name = callName(subject, source);
  if (name !== symbol && name !== "R." + symbol) return;
  if (subject.arguments.length > 8) return;
  const inputs = subject.arguments.map(literal);
  const result = literal(expected);
  if (!result || inputs.some((item) => !item)) return;
  const example = symbol + "(" + inputs.map((item) => item.text).join(", ") + ") => " + result.text;
  if (example.length > 160) return;
  const kind = !inputs.length || inputs.some((item) => item.edge) ? "edge" : "example";
  const { line } = source.getLineAndCharacterOfPosition(call.getStart(source));
  return { line: line + 1, example, kind };
}

// Only descend into ordinary test callbacks. Ignore skipped suites, helper bodies and conditional branches.
function examplesIn(source, symbol) {
  const items = [];
  let remaining = 2048;
  function visit(statements, depth) {
    for (const statement of statements) {
      if (--remaining < 0 || items.length === maxExamples) break;
      if (!ts.isExpressionStatement(statement)) continue;
      const call = statement.expression;
      const name = callName(call, source);
      if (!name || call.arguments.length !== 2) continue;
      if (assertions.has(name)) {
        const item = exampleOf(call, source, symbol);
        if (item) items.push(item);
      } else if (wrappers.has(name) && depth < 6) {
        const callback = call.arguments[1];
        if (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) continue;
        if (ts.isBlock(callback.body)) visit(callback.body.statements, depth + 1);
      }
    }
  }
  visit(source.statements, 0);
  return items;
}

// These are heuristic observations of source assertions. No assertion, import or project code is executed.
export function extractBehaviorExamples(content, symbol) {
  if (typeof symbol !== "string" || !/^[a-zA-Z_$][a-zA-Z0-9_$]{0,63}$/.test(symbol)) return [];
  if (typeof content !== "string" || content.length > maxBytes || Buffer.byteLength(content) > maxBytes) return [];
  try {
    const source = ts.createSourceFile("test.js", content, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    return source.parseDiagnostics.length ? [] : examplesIn(source, symbol);
  } catch (error) {
    // Pathological nesting can exhaust the parser stack even in a small file.
    if (error instanceof RangeError) return [];
    throw error;
  }
}
