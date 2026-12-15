// One reader owns these names. An interrupted probe contributes no paths.
// Only exact queries from the first visit may populate the list.
const now = process.hrtime.bigint;
export const nameLimit = 96;
export const pathBytes = 2048;

export function taskPaths(prefix) {
  const pending = new Set();
  const stats = { baseReads: 0, laterExact: 0, literalCalls: 0,
    names: [], bytes: 0, rejected: false, ns: 0 };
  let sealed = false;

  function record(name) {
    if (sealed) {
      stats.laterExact++;
      return;
    }
    const start = now();
    stats.baseReads++;
    if (!stats.rejected && !pending.has(name)) {
      const size = Buffer.byteLength(name) + 1;
      if (pending.size >= nameLimit || stats.bytes + size > pathBytes ||
          size > 257 || !name.startsWith(prefix + "/")) {
        stats.rejected = true;
        stats.bytes = 0;
        pending.clear();
      } else {
        pending.add(name);
        stats.bytes += size;
      }
    }
    stats.ns += Number(now() - start);
  }

  function forVisit(directory) {
    if (!sealed) {
      const start = now();
      stats.names = Object.freeze([...pending].sort());
      pending.clear();
      sealed = true;
      stats.ns += Number(now() - start);
    }
    return directory === prefix && stats.names.length ? stats.names : null;
  }
  return { stats, record, forVisit };
}
