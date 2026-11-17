// A linear program as students first see it (with inequalities), and the step that turns it into
// equations by adding slack variables, then into the first tableau.
// Conventions (see CLAUDE.md): problems are minimizations; slacks are numbered after the original
// variables in constraint order; +slack for <=, -slack for >=, none for =.

import { Fraction, frac } from './fraction';
import type { Tableau } from './tableau';

export type Sense = '<=' | '>=' | '=';

export interface Constraint {
  readonly coefficients: readonly Fraction[];
  readonly sense: Sense;
  readonly rhs: Fraction;
}

/** min c·x subject to the constraints, with x >= 0. */
export interface LinearProgram {
  /** Objective coefficients c, one per original variable. */
  readonly objective: readonly Fraction[];
  readonly constraints: readonly Constraint[];
}

type Num = number | string;

/** Build an LP from plain numbers, e.g. makeLP([25, -40], [[[3, 1], '<=', 200], ...]). */
export function makeLP(objective: Num[], constraints: [Num[], Sense, Num][]): LinearProgram {
  const n = objective.length;
  for (const [coeffs] of constraints) {
    if (coeffs.length !== n) {
      throw new Error(`Each constraint needs ${n} coefficients (one per variable)`);
    }
  }
  return {
    objective: objective.map(frac),
    constraints: constraints.map(([coeffs, sense, rhs]) => ({
      coefficients: coeffs.map(frac),
      sense,
      rhs: frac(rhs),
    })),
  };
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

/**
 * True if the slacks alone don't give a starting basis, so the problem needs the two-phase method:
 * any >= or = constraint, or any negative right-hand side.
 */
export function needsTwoPhase(lp: LinearProgram): boolean {
  return lp.constraints.some((c) => c.sense !== '<=' || c.rhs.isNegative());
}

/**
 * The first tableau for a problem with only <= constraints and b >= 0.
 * Row 0 is x0 - c·x = 0, i.e. (1, -c, 0 | 0). The slacks are the starting basis.
 * Two-phase problems are handled separately (Phase I setup).
 */
export function initialTableau(lp: LinearProgram): Tableau {
  if (needsTwoPhase(lp)) {
    throw new Error('This problem needs the two-phase method (it has >=, =, or a negative right-hand side)');
  }
  const eq = addSlacks(lp);
  const row0 = [Fraction.ONE, ...eq.objective.map((c) => c.neg()), Fraction.ZERO];
  const rows = eq.A.map((a, i) => [Fraction.ZERO, ...a, eq.b[i]]);
  return { columns: ['x0', ...eq.variables], rows: [row0, ...rows] };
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
    `min ${formatLinear(lp.objective, names)}`,
    ...lp.constraints.map((c) => `${formatLinear(c.coefficients, names)} ${c.sense} ${c.rhs}`),
  ];
}
