// facts.js (training data, gen_data.py) and facts.ts (the app) must produce identical facts,
// or the model is served figures in a different shape from the ones it was trained on.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { computeFacts as computeFactsTs, BudgetInput } from './facts';

const require = createRequire(import.meta.url);
const computeFactsJs = require('../../../facts.js') as (b: BudgetInput) => Record<string, unknown>;

const CATS = ['Housing', 'Utilities', 'Groceries', 'Transport', 'Health', 'Dining', 'Shopping', 'Entertainment', 'Subscriptions', 'Other'];
const FREQS = ['Weekly', 'Monthly', 'Quarterly', 'Yearly'];

// Small seeded PRNG so failures are reproducible.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function randomBudget(r: () => number): BudgetInput {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const amt = (max: number) => Math.round(r() * max);
  const dim = pick([28, 30, 31]);
  const exps = (n: number) => Array.from({ length: n }, () => ({ category: pick(CATS), amount: amt(5000) }));
  return {
    currency: pick(['৳', '¥', '$']),
    income: r() < 0.05 ? 0 : amt(200000),
    day: 1 + Math.floor(r() * dim),
    dim,
    expenses: exps(Math.floor(r() * 15)),
    bills: Array.from({ length: Math.floor(r() * 6) }, (_, i) => ({ name: `Bill ${i}`, amount: amt(40000), frequency: pick(FREQS), category: pick(CATS) })),
    savings_pot: r() < 0.3 ? 0 : amt(300000),
    savings_goal: r() < 0.3 ? 0 : amt(500000),
    prev_expenses: r() < 0.3 ? [] : exps(Math.floor(r() * 20)),
  };
}

describe('facts.js and facts.ts parity', () => {
  it('match on 500 random budgets, key order included', () => {
    const r = rng(42);
    for (let i = 0; i < 500; i++) {
      const b = randomBudget(r);
      const js = computeFactsJs(JSON.parse(JSON.stringify(b)));
      const ts = computeFactsTs(JSON.parse(JSON.stringify(b)));
      expect(Object.keys(ts)).toEqual(Object.keys(js));
      expect(ts).toEqual(js);
    }
  });

  it('keep every v3 key unchanged when the v4 inputs are missing', () => {
    const b: BudgetInput = { currency: '৳', income: 50000, day: 10, dim: 30, expenses: [{ category: 'Dining', amount: 3000 }], bills: [] };
    const f = computeFactsTs(b);
    expect(f.has_last_month).toBe(false);
    expect(f.has_savings_goal).toBe(false);
    expect(f.last_month_variable).toBe('n/a');
    expect(f.months_to_goal).toBe('n/a');
    expect(f.savings_pot).toBe('৳0');
  });
});
