// Resolve a binding from the bounded index and already collected bytes. Never initiate a read.
export function observeStageDeclaration({ id, contextPath }, { indexed, byPath }, options, policy) {
  if (!contextPath) return { reason: "missing_binding" };
  const docs = indexed.filter((doc) => doc?.path === contextPath);
  if (docs.length > 1) return { reason: "ambiguous_document" };
  const source = byPath.get(contextPath);
  if (!policy.isStageDocument(docs[0]) || !source) return { reason: "not_observed" };
  if (policy.ambiguousPath(contextPath, byPath.keys())) return { reason: "ambiguous_path" };
  return { sha256: source.sha256, ...policy.readDeclaration(source.text, id, options) };
}
