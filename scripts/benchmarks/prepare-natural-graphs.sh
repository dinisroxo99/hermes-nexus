#!/usr/bin/env bash
# Network preparation only. A new bare object store has no working tree
# and no configured remote for a later scan to fetch from.
set -euo pipefail
test "$#" = 1
manifest="$(dirname "$0")/../../docs/development/natural-graphs-projects.json"
root=$1
mkdir -m 700 -- "$root"
unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY
unset GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0
export GIT_ALLOW_PROTOCOL=https
node - "$manifest" <<'JS' | while read -r repo revision; do
const raw = require("node:fs").readFileSync(process.argv[2]);
const digest = require("node:crypto").createHash("sha256").update(raw).digest("hex");
require("node:assert/strict").equal(digest, "7577930894e35233fd8ffffc1d64daa4e803b81de78d55a0365f412a0dc31dfe");
for (const { repo, revision } of JSON.parse(raw)) console.log(repo, revision);
JS
  dir="$root/$revision"
  url="https://github.com/$repo.git"
  git init --quiet --bare --template= "$dir"
  git -C "$dir" fetch --quiet --no-tags --no-recurse-submodules --depth=1 \
    --filter=blob:none "$url" "$revision"
  test "$(git -C "$dir" rev-parse 'FETCH_HEAD^{commit}')" = "$revision"
  git -C "$dir" update-ref refs/heads/study "$revision"
  git -C "$dir" ls-tree -rz "$revision" -- src/ |
    node -e '
      const records = require("node:fs").readFileSync(0, "utf8").split("\0");
      const ids = new Set();
      for (const record of records) {
        const match = /^100644 blob ([0-9a-f]{40})\tsrc\/[\s\S]+\.js$/.exec(record);
        if (match) ids.add(match[1]);
      }
      if (!ids.size) throw Error("No source files");
      for (const id of ids) console.log(id);
    ' | git -C "$dir" fetch --quiet --no-tags --no-recurse-submodules \
      --no-filter --refetch --no-write-fetch-head --stdin "$url"
  # Git may save the initial filter under the URL. Disconnect this
  # newly created store before reading it in the offline scanner.
  if git -C "$dir" config --local --get "remote.$url.promisor" >/dev/null; then
    git -C "$dir" config --local --remove-section "remote.$url"
  fi
  echo "$repo $revision"
done
