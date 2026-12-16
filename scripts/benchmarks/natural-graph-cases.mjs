import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Ignore inherited repository selection and disable transport, including
// lazy fetching from a partial clone. Missing objects must fail locally.
export function offlineGit(directory, args, input, maxBuffer = 8 * 1024 * 1024) {
  const env = { PATH: process.env.PATH, LC_ALL: "C", GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_ALLOW_PROTOCOL: "",
    GIT_NO_LAZY_FETCH: "1", GIT_OPTIONAL_LOCKS: "0" };
  return execFileSync("git", ["--no-replace-objects", "-C", directory, ...args],
    { input, maxBuffer, timeout: 10000, env, stdio: ["pipe", "pipe", "pipe"] });
}

export function projects() {
  const raw = readFileSync(new URL("../../docs/development/natural-graphs-projects.json", import.meta.url));
  assert.equal(createHash("sha256").update(raw).digest("hex"),
    "7577930894e35233fd8ffffc1d64daa4e803b81de78d55a0365f412a0dc31dfe");
  return JSON.parse(raw);
}
