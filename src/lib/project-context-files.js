import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { validateRelativeProjectPath, isPathInsideRoot } from "./project-roots.js";
import { isIgnoredProjectScanDir } from "./project-scan-policy.js";
import { isContextSecretSegment } from "./context-path-secret-policy.js";
import { isTestPath } from "./test-path.js";

export const CONTEXT_SOURCE_LIMITS = Object.freeze({ maxDepth: 8, maxEntries: 10000, maxFiles: 500, maxFileBytes: 128 * 1024, maxTotalBytes: 4 * 1024 * 1024 });
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".cs", ".csproj", ".sln", ".slnx", ".py", ".go", ".rs", ".java", ".sh", ".bash", ".ps1", ".psm1", ".psd1", ".md", ".json", ".yaml", ".yml", ".txt"]);

export const compareContextStrings = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export const contextDigest = (value) => createHash("sha256").update(value).digest("hex");
export const contextPathContains = (target, file) => target === "." || target === file || file.startsWith(`${target}/`);

export function contextPathRank(targets, file) {
  const index = targets.findIndex((target) => contextPathContains(target, file));
  return index < 0 ? targets.length : index;
}

export function isContextPathAllowed(value) {
  if (typeof value !== "string" || value.length > 1024 || /[\u0000-\u001f\u007f]/.test(value) || /^[A-Za-z]:/.test(value)) return false;
  const valid = validateRelativeProjectPath(value);
  if (!valid.valid || valid.relativePath !== value) return false;
  return value.split("/").every((part) => !isIgnoredProjectScanDir(part)
    && !isContextSecretSegment(part));
}

export function normalizeContextSources(sourceFiles) {
  const invalid = () => Object.assign(new Error("Invalid bounded context sources."), { code: "invalid_context_sources" });
  if (!Array.isArray(sourceFiles) || sourceFiles.length > CONTEXT_SOURCE_LIMITS.maxFiles) throw invalid();
  let total = 0;
  const seen = new Set();
  return sourceFiles.map((file) => {
    if (!isContextPathAllowed(file?.path) || !EXTENSIONS.has(path.posix.extname(file.path).toLowerCase())
      || typeof file.text !== "string" || file.text.includes("\0") || seen.has(file.path)) throw invalid();
    const byteSize = Buffer.byteLength(file.text);
    total += byteSize;
    if (byteSize > CONTEXT_SOURCE_LIMITS.maxFileBytes || total > CONTEXT_SOURCE_LIMITS.maxTotalBytes) throw invalid();
    seen.add(file.path);
    return { path: file.path, text: file.text, byteSize, sha256: contextDigest(file.text) };
  }).sort((a, b) => compareContextStrings(a.path, b.path));
}

// Kernel-backed descriptor paths bind the opened object, not a raceable pathname.
// Without this facility collection fails closed; never fall back to path prechecks.
function verifyDescriptor(fd, expected) {
  if (fs.readlinkSync(`/proc/self/fd/${fd}`) !== expected) throw new Error("Context source moved.");
}

function readSource(scan, absolute, relative, reserveBytes = Infinity) {
  const { root, limits, files, issue, includeFile } = scan;
  if (includeFile && !includeFile(relative)) return;
  if (files.length >= limits.maxFiles) { issue("source_file_limit", relative); return; }
  let fd;
  try {
    if (!isPathInsideRoot(root, fs.realpathSync(absolute))) { issue("source_unavailable"); return; }
    fd = fs.openSync(absolute, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
    verifyDescriptor(fd, absolute);
    const before = fs.fstatSync(fd);
    if (!before.isFile() || before.size > limits.maxFileBytes || scan.bytes + before.size > limits.maxTotalBytes) {
      issue("source_byte_limit", relative); return;
    }
    // Not fitting the reserve just defers the file to the ordinary queue.
    if (before.size > reserveBytes) return false;
    const buffer = Buffer.alloc(Math.min(before.size + 1, reserveBytes));
    const count = fs.readSync(fd, buffer, 0, buffer.length, 0);
    scan.bytes += count;
    const after = fs.fstatSync(fd);
    if (count !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs
        || after.ctimeMs !== before.ctimeMs) {
      issue("source_changed", relative); return;
    }
    const text = buffer.subarray(0, count).toString("utf8");
    if (text.includes("\0") || text.includes("\ufffd")) { issue("source_binary", relative); return; }
    files.push({ path: relative, text, byteSize: count, sha256: contextDigest(text) });
  } catch { issue("source_unavailable", relative); }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}

function directoryEntries(scan, dir, relative) {
  const { limits, issue } = scan;
  const entries = [];
  let handle;
  let directoryFd;
  try {
    directoryFd = fs.openSync(dir, fs.constants.O_RDONLY | (fs.constants.O_DIRECTORY || 0) | (fs.constants.O_NOFOLLOW || 0));
    verifyDescriptor(directoryFd, dir);
    handle = fs.opendirSync(`/proc/self/fd/${directoryFd}`);
    let entry;
    while ((entry = handle.readSync())) {
      scan.visited += 1;
      if (scan.visited > limits.maxEntries) { issue("source_scan_limit", relative, true); return []; }
      entries.push(entry);
    }
  } catch { issue("source_directory_unavailable", relative, true); return []; }
  finally { handle?.closeSync(); if (directoryFd !== undefined) fs.closeSync(directoryFd); }
  return entries;
}

function noteOmission(omissions, code, relative, { subtree = false, excluded = false } = {}) {
  for (const [target, reason] of omissions) {
    if (reason) continue;
    if ((!excluded && contextPathContains(target, relative)) || (subtree && contextPathContains(relative, target))) {
      omissions.set(target, code);
    }
  }
}

function branchRank(paths, relative, directory) {
  if (!directory) return contextPathRank(paths, relative);
  const index = paths.findIndex((target) => contextPathContains(target, relative) || contextPathContains(relative, target));
  return index < 0 ? paths.length : index;
}

function visit(scan, dir, depth) {
  const { root, limits, priorityPaths, omissions } = scan;
  const dirPath = path.relative(root, dir).replaceAll("\\", "/") || ".";
  if (scan.visited > limits.maxEntries) {
    noteOmission(omissions, "source_scan_limit", dirPath, { subtree: true });
    return;
  }
  const entries = directoryEntries(scan, dir, dirPath).map((entry) => {
    const absolute = path.join(dir, entry.name);
    const relative = path.relative(root, absolute).replaceAll("\\", "/");
    return { entry, absolute, relative, rank: branchRank(priorityPaths, relative, entry.isDirectory()) };
  }).sort((a, b) => a.rank - b.rank || compareContextStrings(a.entry.name, b.entry.name));
  for (const entry of entries) {
    visitEntry(scan, entry, depth);
  }
}

function visitEntry(scan, { entry, absolute, relative, rank }, depth) {
  const { limits, excluded, issue, omissions, candidates } = scan;
  const disallow = () => noteOmission(omissions, "source_path_excluded", relative, { subtree: true, excluded: true });
  if (!isContextPathAllowed(relative)) return;
  if (entry.isSymbolicLink() || excluded.some((p) => relative === p || relative.startsWith(`${p}/`))) {
    disallow();
    return;
  }
  if (entry.isDirectory()) {
    if (scan.deferred && rank === scan.priorityPaths.length) {
      scan.deferred.push({ entry, absolute, relative, rank, depth });
      return;
    }
    try { fs.lstatSync(path.join(absolute, ".git")); disallow(); return; } catch (error) {
      if (error.code !== "ENOENT") { issue("source_unavailable", relative, true); return; }
    }
    if (depth >= limits.maxDepth) { issue("source_depth_limit", relative, true); return; }
    visit(scan, absolute, depth + 1);
  } else if (entry.isFile() && EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
    if (candidates) candidates.set(relative, { absolute, relative, rank });
    else readSource(scan, absolute, relative);
  } else {
    disallow();
  }
}

function advanceTestSources(scan, candidates) {
  const processed = new Set();
  if (scan.includeFile) return processed;
  let bytes = Math.min(256 * 1024, Math.floor((scan.limits.maxTotalBytes - scan.bytes) / 16));
  let places = Math.min(8, Math.floor((scan.limits.maxFiles - scan.files.length) / 2));
  for (const { absolute, relative } of candidates) {
    if (bytes <= 0 || places <= 0) break;
    if (!isTestPath(relative)) continue;
    const beforeBytes = scan.bytes;
    const beforeFiles = scan.files.length;
    if (readSource(scan, absolute, relative, bytes) === false) continue;
    processed.add(relative);
    bytes -= scan.bytes - beforeBytes;
    places -= scan.files.length - beforeFiles;
  }
  return processed;
}

function readPrioritizedSources(scan) {
  const ordered = [...scan.candidates.values()].sort((a, b) => a.rank - b.rank);
  let next = 0;
  for (; next < ordered.length && ordered[next].rank < scan.priorityPaths.length; next += 1) {
    const { absolute, relative } = ordered[next];
    readSource(scan, absolute, relative);
  }
  const remaining = ordered.slice(next);
  const processed = advanceTestSources(scan, remaining);
  for (const { absolute, relative } of remaining) {
    if (!processed.has(relative)) readSource(scan, absolute, relative);
  }
}

export function collectContextSources(project, options = {}, includeFile = null) {
  const limits = Object.fromEntries(Object.entries(CONTEXT_SOURCE_LIMITS).map(([key, max]) => [key,
    Number.isFinite(options[key]) ? Math.max(key === "maxDepth" ? 0 : 1, Math.min(max, Math.floor(options[key]))) : max
  ]));
  const root = path.resolve(project.absolutePath);
  if (fs.realpathSync(root) !== root) {
    throw Object.assign(new Error("Resolved context root changed."), { code: "invalid_context_sources" });
  }
  const excluded = options.excludedPaths || [];
  if (!Array.isArray(excluded) || excluded.some((p) => !isContextPathAllowed(p))) {
    throw Object.assign(new Error("Invalid context boundaries."), { code: "invalid_context_sources" });
  }
  const files = [];
  const diagnostics = [];
  const priorityPaths = [...new Set((options.priorityPaths || []).filter(isContextPathAllowed))].sort(compareContextStrings);
  const omissions = new Map(priorityPaths.map((target) => [target, null]));
  const candidates = priorityPaths.length ? new Map() : null;
  let truncated = false;
  const issue = (code, file, subtree = false) => {
    truncated = true;
    if (file) noteOmission(omissions, code, file, { subtree });
    const global = ["source_file_limit", "source_scan_limit", "source_directory_unavailable"].includes(code);
    if (diagnostics.length < 40) diagnostics.push({ code, ...(file && !global ? { path: file } : {}) });
  };
  const deferred = candidates ? [] : null;
  const scan = { root, limits, excluded, files, issue, includeFile, visited: 0, bytes: 0,
    priorityPaths, omissions, candidates, deferred };
  visit(scan, root, 0);
  if (candidates) {
    // Finish discovering every explicit branch before spending entries on unrelated subtrees.
    scan.deferred = null;
    for (const entry of deferred) visitEntry(scan, entry, entry.depth);
    readPrioritizedSources(scan);
  }
  files.sort((a, b) => compareContextStrings(a.path, b.path));
  diagnostics.sort((a, b) => compareContextStrings(JSON.stringify(a), JSON.stringify(b)));
  const digest = contextDigest(JSON.stringify(files.map((file) => [file.path, file.sha256])));
  const explicitOmissions = [...omissions].filter(([, code]) => code).map(([path, code]) => ({ code, path }));
  return { files, limits, truncated, diagnostics, digest, ...(priorityPaths.length ? { explicitOmissions } : {}) };
}
