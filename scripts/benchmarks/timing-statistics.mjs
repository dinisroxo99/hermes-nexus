import assert from "node:assert/strict";

export const arms = ["full", "intact", "partial", "stale"];

// Each ordered pair occurs once as adjacent arms in the first four rounds.
export function balancedOrders(strategies) {
  assert.equal(new Set(strategies).size, 4);
  assert.equal(strategies.length, 4);
  const square = strategies.map((_, i) => [0, 1, 3, 2].map((j) => strategies[(i + j) % 4]));
  return [...square, ...[...square].reverse()];
}
export const orders = balancedOrders(arms);

export function distribution(values) {
  assert.ok(values.length > 0 && values.every(Number.isSafeInteger));
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1]
  };
}

export function pairedSavings(full, measured, setup) {
  assert.equal(full.length, orders.length);
  assert.equal(measured.length, orders.length);
  const differences = full.map((value, i) => value - measured[i]);
  let sum = 0;
  const warm = differences.map((delta) => (sum += delta));
  const cold = warm.map((total) => total - setup);
  const sustained = cold.findIndex((_, i) => cold.slice(i).every((saving) => saving > 0));
  const wins = differences.filter((x) => x > 0).length;
  return { wins, medianSaving: distribution(differences).median, warm, cold,
    sustainedFrom: sustained < 0 ? null : sustained + 1,
    passesTime: wins >= 6 && cold.at(-1) > 0 };
}

export function summarizeTiming({ setup, rounds }) {
  assert.equal(setup.length, orders.length);
  assert.ok(setup.every((n) => Number.isSafeInteger(n) && n > 0));
  assert.deepEqual(rounds.map((round) => round.map((r) => r.arm)), orders);
  const stats = { setup: { first: setup[0], ...distribution(setup) } };
  const full = rounds.map((r) => r.find((item) => item.arm === "full").total);
  for (const arm of arms) {
    const samples = rounds.map((r) => r.find((item) => item.arm === arm));
    const total = samples.map((s) => s.total);
    const planning = samples.map((s) => s.planning);
    assert.ok(samples.every((s) => s.planning >= 0 && s.total > s.planning));
    const execution = samples.map((s) => s.total - s.planning);
    stats[arm] = {
      total: distribution(total), planning: distribution(planning), execution: distribution(execution),
      ...(arm === "full" ? {} : pairedSavings(full, total, setup[0]))
    };
  }
  return stats;
}
