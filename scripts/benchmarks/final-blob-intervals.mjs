// Compare whole lines, keeping the terminator so EOF-only edits remain visible.
const lines = (text) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
const MAX_CELLS = 1_000_000;
const MAX_HUNKS = 32;

function prefixTable(base, edit) {
  const width = edit.length + 1;
  const table = new Uint16Array((base.length + 1) * width);
  for (let i = 1; i <= base.length; i++) {
    for (let j = 1; j <= edit.length; j++) {
      const k = i * width + j;
      table[k] = base[i - 1] === edit[j - 1]
        ? table[k - width - 1] + 1 : Math.max(table[k - width], table[k - 1]);
    }
  }
  return table;
}

// A matching pair belongs to some optimum exactly when its best prefix, the
// pair and its best suffix reach the optimum length. If the union contains
// more pairs than one alignment can hold, repeated lines make the spans ambiguous.
function uniqueMatches(base, edit) {
  const width = edit.length + 1;
  const prefix = prefixTable(base, edit);
  const length = prefix.at(-1);
  const matches = [];
  let next = new Uint16Array(width);
  let current = new Uint16Array(width);
  for (let i = base.length - 1; i >= 0; i--) {
    for (let j = edit.length - 1; j >= 0; j--) {
      if (base[i] === edit[j]) {
        current[j] = 1 + next[j + 1];
        if (prefix[i * width + j] + current[j] === length) {
          matches.push([i, j]);
          if (matches.length > length) return null;
        }
      } else current[j] = Math.max(next[j], current[j + 1]);
    }
    [current, next] = [next, current];
  }
  return matches.reverse();
}

// Zero-based, half-open ranges in the common base. [i,i) is the gap before line i.
function intervals(base, edit) {
  if ((base.length + 1) * (edit.length + 1) > MAX_CELLS) return "over_budget";
  const matches = uniqueMatches(base, edit);
  if (!matches) return "ambiguous";
  let left = 0;
  let right = 0;
  const ranges = [];
  for (const [i, j] of [...matches, [base.length, edit.length]]) {
    if (i !== left || j !== right) ranges.push([left, i]);
    if (ranges.length > MAX_HUNKS) return "over_budget";
    left = i + 1;
    right = j + 1;
  }
  return ranges;
}

export function originalIntervals(original, edited) {
  return intervals(lines(original), lines(edited));
}

const distant = ([a, b], [c, d]) => b < c || d < a;
const envelope = (ranges) => [ranges[0][0], ranges.at(-1)[1]];

export function compareFinalText(original, first, second) {
  if (original === first || original === second) return { relation: "unchanged" };
  if (first === second) return { relation: "identical" };
  const base = lines(original);
  const left = intervals(base, lines(first));
  const right = intervals(base, lines(second));
  if (left === "over_budget" || right === "over_budget") return { relation: "over_budget" };
  if (left === "ambiguous" || right === "ambiguous") return { relation: "ambiguous" };
  const separated = left.every((a) => right.every((b) => distant(a, b)));
  const apart = distant(envelope(left), envelope(right));
  return { relation: apart ? "separated" : separated ? "interleaved" : "contact", left, right };
}

export function reductions(files) {
  const eligible = (file) => ["identical", "separated"].includes(file.relation);
  return {
    envelope: files.length > 0 && files.every(eligible),
    hunks: files.length > 0 && files.every((file) => eligible(file) || file.relation === "interleaved")
  };
}
