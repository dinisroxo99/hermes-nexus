import { kernelModelNameKey, nameKey, namesCollide } from "./create-name-key.js";

// Only inspect names in the existing observation. A different spelling of an ancestor
// can be ambiguous even when the two directories contain different leaf names.
export function ambiguousStagePath(path, paths) {
  const target = path.split("/");
  if (target.some((part) => !nameKey(part) || !kernelModelNameKey(part))) return true;
  for (const sibling of paths) {
    if (sibling === path) continue;
    const parts = sibling.split("/");
    let i = 0;
    while (i < target.length && target[i] === parts[i]) i++;
    if (i === target.length || i === parts.length || namesCollide(target[i], parts[i])) return true;
  }
  return false;
}

export function checkStageReferences(stage, required, byPath) {
  const references = new Map(stage.inputReferences.map((ref) => [ref.name, ref]));
  const uncertain = (name, reason) => ({ name, status: "unknown", reason });
  if (ambiguousStagePath(stage.contextPath, byPath.keys())) {
    return required.map((name) => uncertain(name, "ambiguous_stage"));
  }
  return required.map((name) => {
    if (!stage.suppliedInputs.includes(name)) return uncertain(name, "not_supplied");
    const ref = references.get(name);
    if (!ref) return uncertain(name, "no_reference");
    const file = byPath.get(ref.path);
    if (!file) return uncertain(name, "not_observed");
    if (ambiguousStagePath(ref.path, byPath.keys())) return uncertain(name, "ambiguous_path");
    return { name, status: file.sha256 === ref.sha256 ? "match" : "mismatch" };
  });
}
