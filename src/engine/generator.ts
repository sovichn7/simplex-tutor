// Random practice problems that are "nice" to work by hand.
// Approach: generate a random problem, solve it with the engine, and keep it only if every tableau
// along the way has friendly numbers and the solve has the shape we want. Otherwise try again.
// Problems come from a seed, so the same seed always gives the same problem (good for sharing "problem #1234").

import { Fraction } from './fraction';
import { makeLP, needsTwoPhase, initialTableau, type LinearProgram, type Sense } from './problem';
import { rhsIndex, solve, type SimplexResult, type Tableau } from './tableau';
import { solveTwoPhase, type TwoPhaseResult } from './twoPhase';

// ---------- seeded random numbers ----------

/** Small, fast seeded random number generator (mulberry32). Returns numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const randInt = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(rng: Rng, items: readonly T[]) => items[Math.floor(rng() * items.length)];

// ---------- options ----------

export type ProblemKind = 'standard' | 'two-phase';
export type Outcome = 'optimal' | 'unbounded' | 'infeasible';
/** 'mix' picks min or max from the seed. */
export type GoalOption = 'min' | 'max' | 'mix';

export interface GeneratorOptions {
  kind: ProblemKind;
  /** Minimize, maximize, or either (picked from the seed). */
  goal: GoalOption;
  /** 'standard' problems can be optimal or unbounded; 'two-phase' problems can be optimal or infeasible. */
  outcome: Outcome;
  variables: number;
  constraints: number;
  /** Total pivots (both phases for two-phase), inclusive range. */
  minPivots: number;
  /** Default 3 for standard problems and 5 for two-phase problems. */
  maxPivots: number;
  /** Two-phase optimal problems only: at least this many pivots in Phase II, so students practice it. */
  minPhase2Pivots: number;
  /** Every tableau entry must have one of these denominators (default: ones that give short decimals). */
  allowedDenominators: readonly bigint[];
  /** Every tableau entry must be at most this big (in absolute value). */
  maxMagnitude: number;
  /** Skip problems with a degenerate pivot (theta = 0), which confuse beginners. */
  avoidDegenerate: boolean;
  maxAttempts: number;
}

export const DEFAULT_OPTIONS: GeneratorOptions = {
  kind: 'standard',
  goal: 'min',
  outcome: 'optimal',
  variables: 2,
  constraints: 3,
  minPivots: 2,
  maxPivots: 3,
  minPhase2Pivots: 1,
  allowedDenominators: [1n, 2n, 4n, 5n, 10n],
  maxMagnitude: 999,
  avoidDegenerate: true,
  maxAttempts: 20000,
};

export type GeneratedProblem =
  | { kind: 'standard'; seed: number; lp: LinearProgram; result: SimplexResult; attempts: number }
  | { kind: 'two-phase'; seed: number; lp: LinearProgram; result: TwoPhaseResult; attempts: number };

// ---------- niceness checks ----------

export function isNiceNumber(v: Fraction, opts: Pick<GeneratorOptions, 'allowedDenominators' | 'maxMagnitude'>): boolean {
  if (!opts.allowedDenominators.includes(v.den)) return false;
  const abs = v.num < 0n ? -v.num : v.num;
  return abs <= BigInt(opts.maxMagnitude) * v.den;
}

export function isNiceTableau(t: Tableau, opts: Pick<GeneratorOptions, 'allowedDenominators' | 'maxMagnitude'>): boolean {
  return t.rows.every((row) => row.every((v) => isNiceNumber(v, opts)));
}

function hasDegeneratePivot(result: SimplexResult): boolean {
  return result.steps.some((s) => s.before.rows[s.leaving][rhsIndex(s.before)].isZero());
}

/** Every tableau a student will see during this solve. */
function tableausOf(result: SimplexResult): Tableau[] {
  return [...result.steps.map((s) => s.before), result.final];
}

// ---------- random problems ----------

function randomStandardLP(rng: Rng, o: GeneratorOptions): LinearProgram {
  // Make sure at least one cost is negative, otherwise the origin is already optimal.
  let c: number[];
  do {
    c = Array.from({ length: o.variables }, () => randInt(rng, -8, 4));
  } while (!c.some((v) => v < 0));
  const rows: [number[], Sense, number][] = [];
  for (let i = 0; i < o.constraints; i++) {
    const a = Array.from({ length: o.variables }, () => randInt(rng, -3, 6));
    rows.push([a, '<=', randInt(rng, 1, 20) * pick(rng, [1, 2, 5, 10])]);
  }
  return makeLP(c, rows);
}

function randomTwoPhaseLP(rng: Rng, o: GeneratorOptions): LinearProgram {
  const c = Array.from({ length: o.variables }, () => randInt(rng, -5, 8));
  // For a feasible problem, build every constraint around a known feasible point x*.
  const xStar = Array.from({ length: o.variables }, () => randInt(rng, 0, 6));
  const rows: [number[], Sense, number][] = [];
  for (let i = 0; i < o.constraints; i++) {
    const a = Array.from({ length: o.variables }, () => randInt(rng, -4, 6));
    const sense = pick<Sense>(rng, ['<=', '>=', '>=', '=']);
    const ax = a.reduce((s, v, j) => s + v * xStar[j], 0);
    const gap = randInt(rng, 0, 8);
    let b = sense === '<=' ? ax + gap : sense === '>=' ? ax - gap : ax;
    if (o.outcome === 'infeasible') b += randInt(rng, -10, 10); // break the guarantee on purpose
    // Sometimes write a constraint flipped (negative RHS), like the textbook's examples.
    if (b > 0 && sense !== '=' && rng() < 0.25) {
      rows.push([a.map((v) => -v), sense === '<=' ? '>=' : '<=', -b]);
    } else {
      rows.push([a, sense, b]);
    }
  }
  return makeLP(c, rows);
}

// ---------- acceptance ----------

/** A constraint like "0 <= 90" (every coefficient 0) says nothing, so skip problems that have one. */
function hasEmptyConstraint(lp: LinearProgram): boolean {
  return lp.constraints.some((c) => c.coefficients.every((v) => v.isZero()));
}

function acceptStandard(lp: LinearProgram, o: GeneratorOptions): SimplexResult | null {
  if (needsTwoPhase(lp) || hasEmptyConstraint(lp)) return null;
  if (lp.constraints.some((c) => c.rhs.isZero())) return null;
  let result: SimplexResult;
  try {
    result = solve(initialTableau(lp), 50);
  } catch {
    return null; // took too many pivots (or cycled)
  }
  if (result.status !== o.outcome) return null;
  const pivots = result.steps.length;
  if (pivots < o.minPivots || pivots > o.maxPivots) return null;
  if (o.avoidDegenerate && hasDegeneratePivot(result)) return null;
  if (!tableausOf(result).every((t) => isNiceTableau(t, o))) return null;
  return result;
}

function acceptTwoPhase(lp: LinearProgram, o: GeneratorOptions): TwoPhaseResult | null {
  if (!needsTwoPhase(lp) || hasEmptyConstraint(lp)) return null;
  let result: TwoPhaseResult;
  try {
    result = solveTwoPhase(lp);
  } catch {
    return null;
  }
  if (result.status !== o.outcome) return null;
  const toCheck: Tableau[] = [result.phase1Setup.beforeRow0Fix, ...tableausOf(result.phase1)];
  let pivots = result.phase1.steps.length;
  let degenerate = hasDegeneratePivot(result.phase1);
  if (result.status === 'optimal' || result.status === 'unbounded') {
    if (result.status === 'optimal' && result.phase2.steps.length < o.minPhase2Pivots) return null;
    toCheck.push(result.phase2Setup.beforeRow0Fix, ...tableausOf(result.phase2));
    pivots += result.phase2.steps.length;
    degenerate ||= hasDegeneratePivot(result.phase2);
  }
  if (pivots < o.minPivots || pivots > o.maxPivots) return null;
  if (o.avoidDegenerate && degenerate) return null;
  if (!toCheck.every((t) => isNiceTableau(t, o))) return null;
  return result;
}

// ---------- max problems ----------

/**
 * Turn min c·x into max (-c)·x, with the same constraints. Solved with the max rules, every tableau is the
 * same except row 0 changes sign, so the pivots (and the nice numbers) are exactly the same.
 */
export function asMax(lp: LinearProgram): LinearProgram {
  return { ...lp, objective: lp.objective.map((v) => v.neg()), goal: 'max' };
}

function wantsMax(goal: GoalOption, seed: number): boolean {
  if (goal !== 'mix') return goal === 'max';
  // Its own random stream, so the problem itself is the same as for 'min' and 'max'.
  return seededRandom(seed ^ 0x5bd1e995)() < 0.5;
}

// ---------- public entry point ----------

/**
 * Generate a practice problem. Pass a seed to get the same problem every time.
 * Throws if no acceptable problem is found within maxAttempts (loosen the options if so).
 */
export function generateProblem(options: Partial<GeneratorOptions> = {}, seed?: number): GeneratedProblem {
  const o: GeneratorOptions = {
    ...DEFAULT_OPTIONS,
    maxPivots: options.kind === 'two-phase' ? 5 : DEFAULT_OPTIONS.maxPivots,
    ...options,
  };
  const valid =
    (o.kind === 'standard' && (o.outcome === 'optimal' || o.outcome === 'unbounded')) ||
    (o.kind === 'two-phase' && (o.outcome === 'optimal' || o.outcome === 'infeasible'));
  if (!valid) throw new Error(`A ${o.kind} problem can't have outcome "${o.outcome}"`);

  const usedSeed = seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = seededRandom(usedSeed);
  for (let attempt = 1; attempt <= o.maxAttempts; attempt++) {
    if (o.kind === 'standard') {
      const lp = randomStandardLP(rng, o);
      const result = acceptStandard(lp, o);
      if (result) {
        if (!wantsMax(o.goal, usedSeed)) return { kind: 'standard', seed: usedSeed, lp, result, attempts: attempt };
        const max = asMax(lp);
        return { kind: 'standard', seed: usedSeed, lp: max, result: solve(initialTableau(max), 50), attempts: attempt };
      }
    } else {
      const lp = randomTwoPhaseLP(rng, o);
      const result = acceptTwoPhase(lp, o);
      if (result) {
        if (!wantsMax(o.goal, usedSeed)) return { kind: 'two-phase', seed: usedSeed, lp, result, attempts: attempt };
        const max = asMax(lp);
        return { kind: 'two-phase', seed: usedSeed, lp: max, result: solveTwoPhase(max), attempts: attempt };
      }
    }
  }
  throw new Error(`Couldn't find a nice ${o.kind} problem in ${o.maxAttempts} attempts; try looser options`);
}
