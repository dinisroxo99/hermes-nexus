// Distinguish a malformed answer from a valid expression that lost the required invocation.
import fs from "node:fs";
import { validateExpression } from "./edit-expression.mjs";
import { validatePair } from "./cross-expression.mjs";

function extract(format, answer) {
  if (typeof answer !== "string" || Buffer.byteLength(answer) > 1050) return null;
  const lines = answer.replaceAll("\r\n", "\n").replace(/\n$/, "").split("\n");
  if (lines.length !== 2) return null;
  const labels = ["provider:", "caller:"];
  if (format === "named" || format === "once") {
    if (!lines.every((line, i) => line.startsWith(labels[i]))) return null;
    return lines.map((line, i) => line.slice(labels[i].length));
  }
  if (format !== "lines" || lines.some(line => /^\s*(?:provider|caller):/.test(line))) return null;
  return lines;
}

function allowed(edit, line) {
  if (!line.trim() || line.length > 512 || /[^\t -~]|;/.test(line)) return false;
  return validateExpression(edit, line).status !== "invalid_answer";
}

export function parseCalibration(edits, format, answer) {
  const lines = extract(format, answer);
  const formatValid = Boolean(lines?.every(line => line.trim().length));
  const syntaxValid = formatValid && lines.every((line, i) => allowed(edits[i], line));
  const metrics = { formatValid, syntaxValid, requiredCall: null };
  if (!syntaxValid) return { ...metrics, status: "invalid_answer" };
  if (format === "once" && (!Object.hasOwn(edits[1].aliases, "result") || !/^[ \t]?[!+-]?result\b/.test(lines[1]))) {
    return { ...metrics, requiredCall: false, status: "invalid_answer" };
  }
  // The result alias is checked by validatePair. With an argument-only edit the
  // original call is outside the editable span and has no alias to measure.
  const proposal = validatePair(edits, lines.join("\n"));
  const requiredCall = Object.hasOwn(edits[1].aliases, "result") ? proposal.status !== "invalid_answer" : null;
  return { ...proposal, ...metrics, pair: lines.join("\n"), requiredCall };
}

if (process.argv[1] === import.meta.filename) {
  const { edits, format, answer } = JSON.parse(fs.readFileSync(0, "utf8"));
  process.stdout.write(JSON.stringify(parseCalibration(edits, format, answer)) + "\n");
}
