import { isUtf8 } from "node:buffer";
import { batchObjects, batchOutputBytes, treeListingBytes } from "../../tests/helpers/git-fixture.js";

// Accept the literal ls-tree -lz response only as a whole. Project it
// back to the existing short listing so module evidence stays identical.
export function sizedListing(raw, names) {
  if (!Buffer.isBuffer(raw) || !raw.length || raw.length > treeListingBytes ||
      raw.at(-1) !== 0 || !isUtf8(raw)) return null;
  const missing = new Set(names);
  const lengths = new Map(), records = [];
  if (!missing.size || missing.size !== names.length || names.length > 96) return null;
  for (const line of raw.toString("utf8", 0, raw.length - 1).split("\0")) {
    const match = /^100644 blob ([0-9a-f]{40}) ( *[0-9]+)\t([^\t\r\n]+)$/.exec(line);
    if (!match) return null;
    const [, id, field, name] = match;
    const size = Number(field);
    if (!missing.delete(name) || /^0+$/.test(id) || !Number.isSafeInteger(size) ||
        field !== String(size).padStart(7) || (lengths.has(id) && lengths.get(id) !== size)) return null;
    lengths.set(id, size);
    records.push("100644 blob " + id + "\t" + name + "\0");
  }
  return missing.size ? null : { raw: Buffer.from(records.join("")), lengths };
}

// Only the packing order changes. Keep the original path and evidence
// order, and do not infer future demand from an earlier contract run.
function moveLargeToEnds(ids, lengths) {
  const large = (id) => lengths.get(id) >= batchOutputBytes / 4;
  const first = ids.findIndex(large);
  const last = ids.findLastIndex(large);
  if (first === last || (first === 0 && last === ids.length - 1)) return ids;
  const middle = ids.filter((_, i) => i !== first && i !== last);
  return [ids[first], ...middle, ids[last]];
}

// The default batch header is "<sha1> blob <size>\n". Git emits one
// more LF after each payload, even when the file ends in a newline.
export function framedBytes(id, size) {
  return Buffer.byteLength(id + " blob " + size + "\n") + size + 1;
}

export function sizedGroups(ids, lengths, arm = "sized") {
  const groups = [];
  let splits = 0, group;
  const order = arm === "ends" ? moveLargeToEnds(ids, lengths) : ids;
  for (const id of order) {
    const size = lengths.get(id);
    const bytes = framedBytes(id, size);
    if ((arm === "demand" || arm === "fence") && size >= batchOutputBytes / 4) {
      // Singletons are fetched only on demand. Leave the current small
      // group open across this gap unless the boundary ends the group.
      groups.push({ ids: [id], bytes, payload: size });
      if (arm === "fence") group = undefined;
      continue;
    }
    if (!group || group.ids.length === batchObjects || group.bytes + bytes > batchOutputBytes) {
      if (group && group.ids.length < batchObjects) splits++;
      group = { ids: [], bytes: 0, payload: 0 };
      groups.push(group);
    }
    group.ids.push(id);
    group.bytes += bytes;
    group.payload += size;
  }
  // An object larger than the frame budget is necessarily a singleton.
  // Its individual read still has the fixture's original output limit.
  return { groups, splits };
}
