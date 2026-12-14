import { buildProjectImpact } from "./project-impact-service.js";
import { isTestPath } from "./test-path.js";
import { STATIC_IMPORT_PROVIDER } from "../analyzers/typescript/static-import-provider.js";

// Impact may trim the candidate list independently of the affected files.
function roleOf(file) {
  if (isTestPath(file) || /(?:^|\/)(?:test|spec)\.[jt]sx?$|\.test-d\.ts$/i.test(file)) return "tests";
  return "production";
}

function quotePath(file) {
  return JSON.stringify(file).replace(/[\p{Cf}\p{Zl}\p{Zp}\p{Cc}]/gu, (char) =>
    char.split("").map((unit) => "\\u" + unit.charCodeAt(0).toString(16).padStart(4, "0")).join(""));
}

function normalizeRequest(request) {
  if (!request || typeof request !== "object" || Array.isArray(request)
      || Object.keys(request).some((key) => !["target", "kind", "maxBytes"].includes(key))) {
    throw new TypeError("invalid_static_import_brief");
  }
  const { target, kind, maxBytes = 2048 } = request;
  if (!["production", "tests"].includes(kind) || !Number.isInteger(maxBytes) || maxBytes < 256 || maxBytes > 8192) {
    throw new TypeError("invalid_static_import_brief");
  }
  return { target, kind, maxBytes };
}

export function buildStaticImportBrief(projectId, request, options = {}) {
  const { target, kind, maxBytes } = normalizeRequest(request);
  const impact = buildProjectImpact(projectId, { paths: [target], includeTests: true,
    limits: { depth: 5, affectedTests: 32, affectedFiles: 32 } }, {
    ...options, analyzer: { staticImports: true, requiredCapabilities: ["dependencies"] }
  });
  if (impact.provider?.id !== STATIC_IMPORT_PROVIDER.id || !impact.observation.targetSource
      || impact.findingState === "not_evaluated"
      || !["available", "partial"].includes(impact.status)) {
    throw new Error("static_import_evidence_unavailable");
  }
  const matches = impact.affectedFiles.filter((item) => roleOf(item.path) === kind);
  const items = matches.map(({ path, origins }) => ({
    path, reason: "reverse_static_import", roleBasis: "heuristic", origin: origins[0]
  }));
  const header = "Static relative imports (partial, at most 5 hops). "
    + (kind === "tests" ? "Likely test consumers" : "Likely production consumers")
    + ". Other roles, dynamic imports and re-exports omitted.";
  const render = () => [header, ...items.map(({ path }) => quotePath(path)),
    ...(items.length < matches.length ? ["Truncated."] : [])].join("\n");
  while (items.length && Buffer.byteLength(render()) > maxBytes) items.pop();
  return {
    projectId: impact.projectId, revision: impact.revision, target: impact.observation.targetSource,
    provider: impact.provider, snapshotToken: impact.snapshotToken, kind, items, text: render(),
    coverage: { incomplete: true, completeness: impact.completeness, maxBytes,
      excludedByRole: impact.affectedFiles.length - matches.length, truncated: items.length < matches.length }
  };
}
