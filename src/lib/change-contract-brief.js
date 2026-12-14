import { buildStaticImportBrief } from "./static-import-brief.js";
import { contextDigest, isContextPathAllowed } from "./project-context-files.js";

const CALL = /^[A-Za-z_$][A-Za-z0-9_$]{0,48}\([A-Za-z0-9_$.,\[\]-]*\)$/;
const OUTPUT = /^(?:same input object|true|false|undefined|null|NaN|-?\d+(?:\.\d+)?|\[(?:-?\d+(?:,-?\d+)*)?\])$/;

function validPath(value) {
  return isContextPathAllowed(value) && /^[a-zA-Z0-9_./-]{1,160}\.[jt]sx?$/.test(value);
}

function checkExample(row, length) {
  if (!Array.isArray(row) || row.length !== length
      || !Array.from(row).every((value) => typeof value === "string" && value.length <= 96)
      || !CALL.test(row[0]) || !row.slice(1).every((value) => OUTPUT.test(value))) {
    throw new TypeError("invalid_change_example");
  }
}

function normalize(request) {
  const { target, caller, examples, maxBytes = 768 } = request ?? {};
  if (!request || typeof request !== "object" || Array.isArray(request)
      || !validPath(target) || !validPath(caller) || caller === target
      || Object.keys(request).some((key) => !["target", "caller", "examples", "maxBytes"].includes(key))
      || !Number.isInteger(maxBytes) || maxBytes < 128 || maxBytes > 2048
      || !examples || typeof examples !== "object" || Array.isArray(examples)
      || Object.keys(examples).some((k) => !["change", "preserve"].includes(k))
      || !Array.isArray(examples.preserve) || !examples.preserve.length || examples.preserve.length > 6) {
    throw new TypeError("invalid_change_contract");
  }
  checkExample(examples.change, 3);
  const [call, before, after] = examples.change;
  if (before === after) throw new TypeError("unchanged_contract");
  const calls = new Set([call]);
  const preserve = Array.from(examples.preserve, (row) => {
    checkExample(row, 2);
    if (calls.has(row[0])) throw new TypeError("conflicting_change_examples");
    calls.add(row[0]);
    return { call: row[0], expected: row[1] };
  });
  return { target, caller, maxBytes, change: { call, before, after }, preserve };
}

function structuralEvidence(brief, caller) {
  const edge = brief.items.find((item) => item.path === caller && item.origin.minimumDistance === 1);
  const witness = edge?.origin.witness;
  if (!witness || witness.relationshipKind !== "imports" || witness.source.path !== caller
      || edge.origin.originPath !== brief.target.path || brief.revision.status !== "available") {
    throw new Error("direct_import_unavailable");
  }
  return {
    projectId: brief.projectId, revision: brief.revision, snapshotToken: brief.snapshotToken,
    target: brief.target, caller: witness.source, edge: edge.origin, coverage: brief.coverage
  };
}

// A verified import and an operator's desired outputs are different evidence. Neither grants a write.
export function buildChangeContractBrief(projectId, request, options = {}) {
  const { target, caller, maxBytes, change, preserve } = normalize(request);
  const imports = buildStaticImportBrief(projectId, { target, kind: "production" }, options);
  const evidence = structuralEvidence(imports, caller);
  const contract = { change, preserve };
  const compact = "Direct import (partial): " + caller + " imports " + target + ".";
  const text = [
    compact, "Operator examples for this change:",
    "Change " + change.call + " from " + change.before + " to " + change.after + ".",
    ...preserve.map(({ call, expected }) => "Preserve " + call + " => " + expected + ".")
  ].join("\n");
  // Dropping a preservation example would misrepresent the requested migration.
  if (Buffer.byteLength(text) > maxBytes) throw new Error("change_contract_over_budget");
  return {
    ...evidence, kind: "change_contract", compact, text,
    examples: { ...contract, basis: "operator_declared", sha256: contextDigest(JSON.stringify(contract)) },
    limits: { maxBytes, bytes: Buffer.byteLength(text), examplesOmitted: 0 }
  };
}
