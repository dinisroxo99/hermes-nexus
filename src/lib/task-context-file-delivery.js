import { contextPathContains } from "./project-context-files.js";
import { contextError } from "./task-context-policy.js";

const BYTE_TRIM_ORDER = ["references", "symbols", "files", "tests", "documents", "workspaces", "constraints", "diagnostics"];

function fileOmissions(paths, { files, explicitOmissions = [] }, retained) {
  const kept = new Set(retained.map(({ path }) => path));
  const omissions = new Map(explicitOmissions.map(({ code, path }) => [path, code]));
  for (const target of paths) {
    if (omissions.has(target)) continue;
    const matching = files.filter(({ path }) => contextPathContains(target, path));
    if (!matching.length) omissions.set(target, "explicit_path_not_observed");
    else if (matching.some(({ path }) => !kept.has(path))) omissions.set(target, "explicit_path_file_section_limit");
  }
  return omissions;
}

function renderOmissions(section, paths, omissions, ordinary) {
  const rows = paths.filter((path) => omissions.has(path)).map((path) => ({
    code: omissions.get(path), path,
    provenance: { trust: "derived_analysis", source: { kind: "context_observation" }, reason: "observation_diagnostic" }
  }));
  section.items = [...rows, ...ordinary].slice(0, section.limit);
  section.truncated ||= rows.length + ordinary.length > section.limit;
  if (rows.length) section.status = "available";
}

function omitLast(pack, section) {
  const item = section.items.pop();
  section.truncated = true;
  if (!section.items.length) section.status = "omitted";
  pack.observation.incomplete = true;
  return item;
}

function isExplicit(item) {
  return item?.provenance.reason === "task_path";
}

export function fitTaskContextPack(pack, paths, snapshot) {
  const { files, diagnostics } = pack.sections;
  const overBudget = () => Buffer.byteLength(JSON.stringify(pack)) > pack.limits.maxBytes;
  const omissions = fileOmissions(paths, snapshot, files.items);
  if (omissions.size) {
    renderOmissions(diagnostics, paths, omissions, diagnostics.items);
    pack.observation.incomplete = true;
  }
  for (const name of BYTE_TRIM_ORDER) {
    const section = pack.sections[name];
    while (section.items.length && overBudget()) {
      if (paths.length && name === "files" && isExplicit(section.items.at(-1))) break;
      if (name === "diagnostics" && section.items.length <= Math.min(diagnostics.limit, omissions.size)) break;
      omitLast(pack, section);
    }
  }
  while (paths.length && files.items.length && overBudget()) {
    const { path } = omitLast(pack, files);
    for (const target of paths) {
      if (contextPathContains(target, path) && !omissions.has(target)) omissions.set(target, "explicit_path_pack_byte_limit");
    }
    renderOmissions(diagnostics, paths, omissions, []);
  }
  while (diagnostics.items.length && overBudget()) omitLast(pack, diagnostics);
  if (overBudget()) throw contextError("context_budget_exceeded");
}
