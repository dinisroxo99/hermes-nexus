// Replay only metadata. Raw source, Git and VM modules are not needed.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { batchOutputBytes, treeListingBytes } from "../../tests/helpers/git-fixture.js";
import { maxBytes } from "./contract-blob-reader.mjs";
import { projects } from "./natural-graph-cases.mjs";

const large = batchOutputBytes / 4;
const literal = /^src\/(?:internal\/)?[a-zA-Z0-9_-]+\.js$/;
const framed = (n) => n + 48 + String(n).length;
const count = (object, key) => { object[key] = (object[key] ?? 0) + 1; };

export function graphOf({ paths, blobs, nonregular }) {
  const sources = new Map(), nodes = new Map();
  for (const [id, length, requests] of blobs) {
    assert.match(id, /^[0-9a-f]{40}$/);
    assert.ok(!sources.has(id) && Number.isSafeInteger(length) && length >= 0);
    if (length > batchOutputBytes) assert.equal(requests, "oversize");
    else assert.ok(Array.isArray(requests) || ["invalidText", "syntax"].includes(requests));
    sources.set(id, { id, length, requests });
  }
  const excluded = new Set(nonregular.map(([name]) => name));
  for (const [path, id] of paths) {
    assert.match(path, /^src\/[\s\S]+\.js$/);
    assert.ok(!nodes.has(path) && !excluded.has(path) && sources.has(id));
    nodes.set(path, { ...sources.get(id), next: [], issues: new Set() });
  }
  assert.equal(new Set(paths.map(([, id]) => id)).size, sources.size);
  for (const [name, node] of nodes) {
    if (!Array.isArray(node.requests)) {
      node.issues.add(node.requests);
      continue;
    }
    for (const specifier of node.requests) {
      if (typeof specifier !== "string") {
        assert.equal(typeof specifier.attributed, "string");
        node.issues.add("attributes");
      } else if (!/^\.{1,2}\//.test(specifier)) {
        node.issues.add("external");
      } else {
        const path = posix.join(posix.dirname(name), specifier);
        if (!path.startsWith("src/")) node.issues.add("outside");
        else if (excluded.has(path)) node.issues.add("mode");
        else if (!nodes.has(path)) node.issues.add("missing");
        else node.next.push(path);
      }
    }
  }
  return nodes;
}

// Traverse by path because identical bytes can have different neighbors.
// Charge each immutable object once when counting large blobs and bytes.
function inspectRoot(root, nodes) {
  const visited = new Set([root]), objects = new Map(), issues = new Set();
  const big = [];
  let nameBytes = 0, listingBytes = 0, payload = 0, unsupported = 0, longest = 0;
  const limits = [];
  for (const name of visited) {
    const node = nodes.get(name);
    for (const issue of node.issues) issues.add(issue);
    for (const target of node.next) visited.add(target);
    const bytes = Buffer.byteLength(name);
    nameBytes += bytes + 1;
    listingBytes += bytes + 55 + Math.max(7, String(node.length).length);
    longest = Math.max(longest, bytes);
    if (!literal.test(name)) unsupported++;
    if (objects.has(node.id)) continue;
    objects.set(node.id, node.length);
    payload += node.length;
    if (node.length >= large) big.push(name);
  }
  if (longest > 256) limits.push("pathLength");
  if (visited.size > 96) limits.push("pathCount");
  if (nameBytes > 16384) limits.push("nameBytes");
  if (listingBytes > treeListingBytes) limits.push("listingBytes");
  if (payload > maxBytes) limits.push("payload");
  const sizes = big.map((name) => nodes.get(name).length).sort((a, b) => b - a);
  const split = sizes.length >= 2 && framed(sizes[0]) + framed(sizes[1]) > batchOutputBytes;
  return { root, paths: visited.size, objects: objects.size, nameBytes, listingBytes, payload,
    large: big.sort(), split, issues: [...issues].sort(), limits, unsupported };
}

export function summarizeProject(record) {
  const nodes = graphOf(record);
  const summary = { repo: record.repo, revision: record.revision, tree: record.tree,
    files: nodes.size, nonregular: record.nonregular.length, distinct: record.blobs.length,
    large: [], unreadable: {}, roots: 0, closed: 0, together: 0, resolved: 0,
    bounded: 0, eligible: 0, excluded: {}, candidates: [] };
  for (const [name, node] of nodes) {
    if (node.length >= large) summary.large.push([name, node.length]);
    if (!Array.isArray(node.requests)) {
      count(summary.unreadable, node.requests);
      continue;
    }
    summary.roots++;
    const row = inspectRoot(name, nodes);
    if (!row.issues.length) summary.closed++;
    if (row.large.length < 2) continue;
    summary.together++;
    summary.candidates.push(row);
    for (const issue of [...row.issues, ...row.limits]) count(summary.excluded, issue);
    if (row.unsupported) count(summary.excluded, "literalPath");
    if (row.issues.length) continue;
    summary.resolved++;
    if (row.limits.length) continue;
    summary.bounded++;
    if (!row.unsupported) summary.eligible++;
  }
  return summary;
}

export function naturalReport(inventory) {
  const inventorySha256 = createHash("sha256").update(inventory).digest("hex");
  assert.equal(inventorySha256, "d9483ea484659e3b786d826cb2a0aedea712e91f559f2ac7152fa4c06f22b698");
  const { version, node, records } = JSON.parse(inventory);
  assert.equal(version, 1);
  const pins = projects();
  assert.equal(records.length, pins.length);
  const results = records.map((record, i) => {
    assert.equal(record.repo, pins[i].repo);
    assert.equal(record.revision, pins[i].revision);
    assert.match(record.tree, /^[0-9a-f]{40}$/);
    return summarizeProject(record);
  });
  return { version, node, inventorySha256, results };
}

if (process.argv[1] === import.meta.filename) {
  assert.equal(process.argv.length, 3);
  console.log(JSON.stringify(naturalReport(readFileSync(process.argv[2])), null, 1));
}
