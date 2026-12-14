// Compile for syntax and accept a closed expression grammar. Never evaluate a model response here.
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const K = ts.SyntaxKind;
const binary = new Set([
  K.PlusToken, K.MinusToken, K.AsteriskToken, K.AsteriskAsteriskToken, K.SlashToken, K.PercentToken,
  K.LessThanToken, K.GreaterThanToken, K.LessThanEqualsToken, K.GreaterThanEqualsToken,
  K.EqualsEqualsToken, K.EqualsEqualsEqualsToken, K.ExclamationEqualsToken, K.ExclamationEqualsEqualsToken,
  K.AmpersandAmpersandToken, K.BarBarToken, K.QuestionQuestionToken
]);
const unary = new Set([K.PlusToken, K.MinusToken, K.ExclamationToken]);

function valid(node, identifiers) {
  const check = (child) => valid(child, identifiers);
  if (ts.isIdentifier(node)) return identifiers.has(node.getText());
  if (ts.isNumericLiteral(node)) return Number.isFinite(Number(node.text));
  if (ts.isStringLiteral(node)) return node.text === "";
  if ([K.NullKeyword, K.TrueKeyword, K.FalseKeyword].includes(node.kind)) return true;
  if (ts.isParenthesizedExpression(node)) return check(node.expression);
  if (ts.isPrefixUnaryExpression(node)) return unary.has(node.operator) && check(node.operand);
  if (ts.isConditionalExpression(node)) return check(node.condition) && check(node.whenTrue) && check(node.whenFalse);
  if (ts.isBinaryExpression(node)) return binary.has(node.operatorToken.kind) && check(node.left) && check(node.right);
  return false;
}

function parse(text) {
  new vm.Script('"use strict";(' + text + ');');
  const source = ts.createSourceFile("proposal.js", "(" + text + ");", ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const statement = source.statements[0];
  if (source.parseDiagnostics.length || source.statements.length !== 1 || !ts.isExpressionStatement(statement)
      || !ts.isParenthesizedExpression(statement.expression)) throw new Error("invalid_expression");
  return statement.expression.expression;
}

function signature(node) {
  if (ts.isParenthesizedExpression(node)) return signature(node.expression);
  if (ts.isBinaryExpression(node)) {
    return [node.operatorToken.kind, signature(node.left), signature(node.right)];
  }
  if (ts.isConditionalExpression(node)) {
    return [node.kind, signature(node.condition), signature(node.whenTrue), signature(node.whenFalse)];
  }
  if (ts.isPrefixUnaryExpression(node)) return [node.operator, signature(node.operand)];
  return [node.kind, node.text];
}

export function validateExpression(task, answer) {
  if (typeof answer !== "string" || Buffer.byteLength(answer) > 512) return { status: "invalid_answer" };
  const raw = answer.trim();
  const fenced = /^```(?:javascript|js)?\s*\n([\s\S]*?)\n```$/i.exec(raw);
  const text = (fenced?.[1] ?? raw).trim().replace(/;$/, "").trim();
  if (!text || /[^\t\r\n -~]|\/\/|\/\*|\\/.test(text)) return { status: "invalid_answer" };
  try {
    const node = parse(text);
    if (!valid(node, new Set([...task.names, "undefined"]))) return { status: "invalid_answer" };
    if (JSON.stringify(signature(node)) === JSON.stringify(signature(parse(task.anchor)))) return { status: "unchanged" };
    return { status: "proposed", expression: text };
  } catch {
    return { status: "invalid_answer" };
  }
}

if (process.argv[1] === import.meta.filename) {
  const { task, answer } = JSON.parse(fs.readFileSync(0, "utf8"));
  const projects = ["edit-cases.json", "behavior-cases.json"].flatMap((file) =>
    JSON.parse(fs.readFileSync(new URL(file, import.meta.url))).projects);
  const entry = projects.flatMap((p) => p.cases).find((c) => c.id === task);
  if (!entry) throw new Error("unknown_edit_task");
  process.stdout.write(JSON.stringify(validateExpression(entry, answer)) + "\n");
}
