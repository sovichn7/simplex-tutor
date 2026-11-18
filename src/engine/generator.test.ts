import { describe, it, expect } from 'vitest';
import { frac } from './fraction';
import { formatLP, needsTwoPhase } from './problem';
import { rhsIndex, type SimplexResult, type Tableau } from './tableau';
import {
  DEFAULT_OPTIONS,
  generateProblem,
  isNiceNumber,
  isNiceTableau,
  seededRandom,
  type GeneratorOptions,
} from './generator';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

function allTableaus(r: SimplexResult): Tableau[] {
  return [...r.steps.map((s) => s.before), r.final];
}

function noDegeneratePivots(r: SimplexResult): boolean {
  return r.steps.every((s) => !s.before.rows[s.leaving][rhsIndex(s.before)].isZero());
}

describe('seededRandom', () => {
  it('gives the same sequence for the same seed', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
  it('stays in [0, 1)', () => {
    const r = seededRandom(7);
    for (let i = 0; i < 1000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('niceness checks', () => {
  it.each([
    ['3', true],
    ['-14.5', true],
    ['0.2', true],
    ['-0.1', true],
    ['1/3', false],
    ['1/8', false],
    ['1000', false],
  ])('%s is nice: %s', (value, nice) => {
    expect(isNiceNumber(frac(value), DEFAULT_OPTIONS)).toBe(nice);
  });
});

describe('same seed, same problem', () => {
  it.each<[string, Partial<GeneratorOptions>]>([
    ['standard', {}],
    ['two-phase', { kind: 'two-phase', maxPivots: 4 }],
  ])('%s', (_, opts) => {
    expect(formatLP(generateProblem(opts, 123).lp)).toEqual(formatLP(generateProblem(opts, 123).lp));
  });

  it('different seeds give different problems', () => {
    const problems = new Set(SEEDS.map((s) => formatLP(generateProblem({}, s).lp).join('\n')));
    expect(problems.size).toBeGreaterThan(30);
  });
});

describe('standard problems (<= constraints, b > 0)', () => {
  it.each([
    ['2 variables, 3 constraints', { variables: 2, constraints: 3 }],
    ['3 variables, 3 constraints', { variables: 3, constraints: 3 }],
    ['2 variables, 2 constraints', { variables: 2, constraints: 2, minPivots: 1 }],
  ])('%s: optimal, right pivot count, nice numbers, no degenerate pivots', (_, opts) => {
    const o = { ...DEFAULT_OPTIONS, ...opts };
    for (const seed of SEEDS) {
      const p = generateProblem(o, seed);
      if (p.kind !== 'standard') throw new Error('wrong kind');
      expect(p.lp.objective).toHaveLength(o.variables);
      expect(p.lp.constraints).toHaveLength(o.constraints);
      expect(needsTwoPhase(p.lp)).toBe(false);
      expect(p.lp.constraints.every((c) => c.rhs.isPositive())).toBe(true);
      expect(p.result.status).toBe('optimal');
      expect(p.result.steps.length).toBeGreaterThanOrEqual(o.minPivots);
      expect(p.result.steps.length).toBeLessThanOrEqual(o.maxPivots);
      expect(allTableaus(p.result).every((t) => isNiceTableau(t, o))).toBe(true);
      expect(noDegeneratePivots(p.result)).toBe(true);
    }
  });

  it('can make unbounded problems', () => {
    for (const seed of SEEDS) {
      const p = generateProblem({ outcome: 'unbounded', minPivots: 1 }, seed);
      expect(p.result.status).toBe('unbounded');
    }
  });
});

describe('two-phase problems', () => {
  const opts: Partial<GeneratorOptions> = { kind: 'two-phase', minPivots: 2, maxPivots: 4 };

  it('need two phases, end optimal, and have nice numbers in both phases', () => {
    const o = { ...DEFAULT_OPTIONS, ...opts };
    for (const seed of SEEDS) {
      const p = generateProblem(o, seed);
      if (p.kind !== 'two-phase') throw new Error('wrong kind');
      expect(needsTwoPhase(p.lp)).toBe(true);
      const r = p.result;
      expect(r.status).toBe('optimal');
      if (r.status !== 'optimal') continue;
      expect(r.phase1Setup.artificialRows.length).toBeGreaterThan(0);
      expect(r.phase2.steps.length).toBeGreaterThanOrEqual(1);
      const pivots = r.phase1.steps.length + r.phase2.steps.length;
      expect(pivots).toBeGreaterThanOrEqual(o.minPivots);
      expect(pivots).toBeLessThanOrEqual(o.maxPivots);
      const tableaus = [
        r.phase1Setup.beforeRow0Fix,
        ...allTableaus(r.phase1),
        r.phase2Setup.beforeRow0Fix,
        ...allTableaus(r.phase2),
      ];
      expect(tableaus.every((t) => isNiceTableau(t, o))).toBe(true);
    }
  });

  it('sometimes include negative right-hand sides, like the textbook', () => {
    const withNegative = SEEDS.filter((seed) =>
      generateProblem(opts, seed).lp.constraints.some((c) => c.rhs.isNegative()),
    );
    expect(withNegative.length).toBeGreaterThan(0);
  });

  it('default to at most 5 pivots when no limit is given', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const p = generateProblem({ kind: 'two-phase' }, seed);
      if (p.kind !== 'two-phase' || p.result.status !== 'optimal') throw new Error('expected optimal two-phase');
      const r = p.result;
      expect(r.phase1.steps.length + r.phase2.steps.length).toBeLessThanOrEqual(5);
    }
  });

  it('can make infeasible problems', () => {
    for (const seed of SEEDS) {
      const p = generateProblem({ kind: 'two-phase', outcome: 'infeasible', minPivots: 1, maxPivots: 4 }, seed);
      expect(p.result.status).toBe('infeasible');
    }
  });
});

describe('no empty constraints', () => {
  // Before the fix, regular problem #10 (2 variables, 2 constraints) had the constraint "0 <= 90".
  it('regular problem #10 has no "0 <= ..." constraint', () => {
    const p = generateProblem({ variables: 2, constraints: 2, minPivots: 1 }, 10);
    expect(formatLP(p.lp).slice(1).some((line) => line.startsWith('0 '))).toBe(false);
  });

  it('every constraint has a nonzero coefficient, for every kind and size', () => {
    for (const kind of ['standard', 'two-phase'] as const) {
      for (const variables of [2, 3]) {
        for (const constraints of [2, 3, 4]) {
          for (const seed of SEEDS) {
            const p = generateProblem({ kind, variables, constraints, minPivots: 1 }, seed);
            for (const c of p.lp.constraints) {
              expect(c.coefficients.some((v) => !v.isZero())).toBe(true);
            }
          }
        }
      }
    }
  });
});

describe('option checks', () => {
  it('rejects outcomes that do not fit the problem kind', () => {
    expect(() => generateProblem({ kind: 'standard', outcome: 'infeasible' })).toThrow();
    expect(() => generateProblem({ kind: 'two-phase', outcome: 'unbounded' })).toThrow();
  });

  it('gives a clear error when the options are impossible to satisfy', () => {
    expect(() => generateProblem({ minPivots: 30, maxPivots: 30, maxAttempts: 50 }, 1)).toThrow(/try looser options/);
  });
});
