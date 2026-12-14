// Only the operator's aliases may restore an existing call or property access after AST validation.
import fs from "node:fs";
import ts from "typescript";
import { validateExpression } from "./edit-expression.mjs";

const K = ts.SyntaxKind;
const shortCircuit = new Set([K.AmpersandAmpersandToken, K.BarBarToken, K.QuestionQuestionToken]);
const invalid = { status: "invalid_answer" };

function unconditional(identifier) {
  for (let child = identifier; child.parent; child = child.parent) {
    const parent = child.parent;
    if (ts.isConditionalExpression(parent) && parent.condition !== child) return false;
    if (ts.isBinaryExpression(parent) && parent.right === child && shortCircuit.has(parent.operatorToken.kind)) {
      return false;
    }
  }
  return true;
}

function expand(expression, aliases) {
  const source = ts.createSourceFile("pair.js", "(" + expression + ");", ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const uses = [];
  function visit(node) {
    if (ts.isIdentifier(node) && Object.hasOwn(aliases, node.text)) uses.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (Object.hasOwn(aliases, "result")) {
    const calls = uses.filter((node) => node.text === "result");
    if (calls.length !== 1 || !unconditional(calls[0])) return invalid;
  }
  // The parsed source has a leading "(". Substitute backwards so offsets stay in the original coordinates.
  let expanded = expression;
  for (const node of uses.reverse()) {
    expanded = expanded.slice(0, node.getStart() - 1) + "(" + aliases[node.text] + ")" + expanded.slice(node.end - 1);
  }
  return { status: "proposed", expression: expanded };
}

function validateEdit(edit, line) {
  if (line.includes(";")) return invalid;
  if (line.trim() === edit.anchor) return { status: "unchanged" };
  let anchor = edit.anchor;
  for (const [name, fragment] of Object.entries(edit.aliases)) {
    anchor = anchor.replaceAll(fragment, name);
  }
  const parsed = validateExpression({ anchor, names: edit.names }, line);
  if (parsed.status !== "proposed") return parsed;
  return expand(parsed.expression, edit.aliases);
}

export function validatePair(edits, answer) {
  if (typeof answer !== "string" || Buffer.byteLength(answer) > 1028) return invalid;
  const lines = answer.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  if (lines.length !== 2 || lines.some((line) => /[^\t -~]/.test(line) || line.length > 512)) return invalid;
  const proposals = edits.map((edit, index) => validateEdit(edit, lines[index]));
  if (proposals.some((entry) => entry.status === "invalid_answer")) return invalid;
  if (proposals.some((entry) => entry.status === "unchanged")) return { status: "unchanged" };
  return { status: "proposed", expressions: proposals.map((entry) => entry.expression) };
}

if (process.argv[1] === import.meta.filename) {
  const { edits, answer } = JSON.parse(fs.readFileSync(0, "utf8"));
  process.stdout.write(JSON.stringify(validatePair(edits, answer)) + "\n");
}
