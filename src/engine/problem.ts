// A linear program as students first see it (with inequalities), and the step that turns it into
// equations by adding slack variables, then into the first tableau.
// Conventions (see CLAUDE.md): problems are minimizations; slacks are numbered after the original
// variables in constraint order; +slack for <=, -slack for >=, none for =.

import { Fraction, frac } from './fraction';
import type { Goal, Tableau } from './tableau';

export type Sense = '<=' | '>=' | '=';

export interface Constraint {
  readonly coefficients: readonly Fraction[];
  readonly sense: Sense;
  readonly rhs: Fraction;
}

/** min (or max) c·x subject to the constraints, with x >= 0. */
export interface LinearProgram {
  /** Objective coefficients c, one per original variable. */
  readonly objective: readonly Fraction[];
  readonly constraints: readonly Constraint[];
  /** 'max' for a maximization problem. Missing means 'min'. */
  readonly goal?: Goal;
}

export const lpGoal = (lp: LinearProgram): Goal => lp.goal ?? 'min';

type Num = number | string;

/** Build an LP from plain numbers, e.g. makeLP([25, -40], [[[3, 1], '<=', 200], ...]). */
export function makeLP(objective: Num[], constraints: [Num[], Sense, Num][], goal: Goal = 'min'): LinearProgram {
  const n = objective.length;
  for (const [coeffs] of constraints) {
    if (coeffs.length !== n) {
      throw new Error(`Each constraint needs ${n} coefficients (one per variable)`);
    }
  }
  const lp: LinearProgram = {
    objective: objective.map(frac),
    constraints: constraints.map(([coeffs, sense, rhs]) => ({
      coefficients: coeffs.map(frac),
      sense,
      rhs: frac(rhs),
    })),
  };
  return goal === 'max' ? { ...lp, goal } : lp;
}

export function variableCount(lp: LinearProgram): number {
  return lp.objective.length;
}

/** The equality form after adding slack variables: A x = b, with x = (original vars, slacks). */
export interface EqualityForm {
  /** Names of every variable, e.g. ['x1', 'x2', 'x3', 'x4', 'x5']. */
  readonly variables: readonly string[];
  /** Objective coefficients, padded with 0 for the slacks. */
  readonly objective: readonly Fraction[];
  /** One row per constraint, one entry per variable. */
  readonly A: readonly (readonly Fraction[])[];
  readonly b: readonly Fraction[];
  /** For each constraint, the column index (into variables) of its slack, or null for an equality. */
  readonly slackOf: readonly (number | null)[];
}

/**
 * Add slack variables: +x_s to each <= constraint, -x_s to each >= constraint, nothing to = constraints.
 * The book calls both kinds "slack". This is step 1 of both the regular setup and the Phase I setup.
 */
export function addSlacks(lp: LinearProgram): EqualityForm {
  const n = variableCount(lp);
  const slackCount = lp.constraints.filter((c) => c.sense !== '=').length;
  const total = n + slackCount;
  const variables = Array.from({ length: total }, (_, j) => `x${j + 1}`);

  const A: Fraction[][] = [];
  const slackOf: (number | null)[] = [];
  let nextSlack = n;
  for (const c of lp.constraints) {
    const row = [...c.coefficients, ...Array<Fraction>(slackCount).fill(Fraction.ZERO)];
    if (c.sense === '=') {
      slackOf.push(null);
    } else {
      row[nextSlack] = c.sense === '<=' ? Fraction.ONE : Fraction.ONE.neg();
      slackOf.push(nextSlack);
      nextSlack++;
    }
    A.push(row);
  }

  return {
    variables,
    objective: [...lp.objective, ...Array<Fraction>(slackCount).fill(Fraction.ZERO)],
    A,
    b: lp.constraints.map((c) => c.rhs),
    slackOf,
  };
}

/** Multiply each row with a negative right-hand side by -1 (this also flips its slack's sign). */
export function makeRhsNonnegative(eq: EqualityForm): { form: EqualityForm; flippedRows: number[] } {
  const flippedRows: number[] = [];
  const A = eq.A.map((row, i) => {
    if (!eq.b[i].isNegative()) return row;
    flippedRows.push(i);
    return row.map((v) => v.neg());
  });
  const b = eq.b.map((v) => (v.isNegative() ? v.neg() : v));
  return { form: { ...eq, A, b }, flippedRows };
}

/**
 * Which constraint rows need a temporary variable y (after makeRhsNonnegative):
 * rows whose slack has coefficient -1, and rows with no slack.
 */
export function rowsNeedingArtificial(eq: EqualityForm): number[] {
  const rows: number[] = [];
  eq.slackOf.forEach((slack, i) => {
    if (slack === null || eq.A[i][slack].isNegative()) rows.push(i);
  });
  return rows;
}

/**
 * True if the slacks don't give a starting basis, so the problem needs the two-phase method.
 * That happens for any = constraint, a >= constraint with RHS >= 0, or a <= constraint with RHS < 0.
 * (A >= constraint with a negative RHS is fine: after multiplying by -1 its slack is +1.)
 */
export function needsTwoPhase(lp: LinearProgram): boolean {
  return rowsNeedingArtificial(makeRhsNonnegative(addSlacks(lp)).form).length > 0;
}

/**
 * The first tableau when the slacks give a starting basis (no temporary variables needed).
 * Row 0 is x0 - c·x = 0, i.e. (1, -c, 0 | 0). Rows with a negative RHS are multiplied by -1 first.
 * Two-phase problems are handled separately (Phase I setup).
 */
export function initialTableau(lp: LinearProgram): Tableau {
  if (needsTwoPhase(lp)) {
    throw new Error('This problem needs the two-phase method (the slacks do not give a starting basis)');
  }
  const eq = makeRhsNonnegative(addSlacks(lp)).form;
  const row0 = [Fraction.ONE, ...eq.objective.map((c) => c.neg()), Fraction.ZERO];
  const rows = eq.A.map((a, i) => [Fraction.ZERO, ...a, eq.b[i]]);
  // The starting basis is the slacks: every row's slack has coefficient +1 here.
  const basis = [0, ...eq.slackOf.map((s) => (s === null ? null : s + 1))];
  const t: Tableau = { columns: ['x0', ...eq.variables], rows: [row0, ...rows], basis };
  return lpGoal(lp) === 'max' ? { ...t, goal: 'max' } : t;
}

/**
 * Write a linear expression the way the textbook does: "3x1 + x2 + x3", "-2x1 + 5x2", "x4 - 0.5x5".
 * Coefficients without an exact decimal get parentheses: "(2/3)x1".
 * Zero terms are left out.
 */
export function formatLinear(coefficients: readonly Fraction[], names: readonly string[]): string {
  let out = '';
  coefficients.forEach((c, j) => {
    if (c.isZero()) return;
    const abs = c.isNegative() ? c.neg() : c;
    const shown = abs.toString();
    const magnitude = abs.equals(Fraction.ONE) ? '' : shown.includes('/') ? `(${shown})` : shown;
    const term = magnitude + names[j];
    if (out === '') out = (c.isNegative() ? '-' : '') + term;
    else out += (c.isNegative() ? ' - ' : ' + ') + term;
  });
  return out === '' ? '0' : out;
}

/** The problem as students see it, one line per row, e.g. ["min 25x1 - 40x2", "3x1 + x2 <= 200", ...]. */
export function formatLP(lp: LinearProgram): string[] {
  const names = lp.objective.map((_, j) => `x${j + 1}`);
  return [
    `${lpGoal(lp)} ${formatLinear(lp.objective, names)}`,
    ...lp.constraints.map((c) => `${formatLinear(c.coefficients, names)} ${c.sense} ${c.rhs}`),
  ];
}
