// The two-phase simplex method, following the textbook (Section 5.4, Examples 5.3–5.6).
// The book calls the artificial variables "temporary variables" and names them y1, y2, ...
//
// Phase I setup:
//   1. Add slacks (+ for <=, - for >=, none for =)           -> addSlacks in problem.ts
//   2. Multiply rows with a negative RHS by -1
//   3. Add y_j (+1) to each row whose slack is now -1, and to each row with no slack
//   4. Row 0 is x0 - (y1 + ... + yk) = 0
//   5. Add each y row to row 0 so the basic variables' row-0 entries are 0
// Phase II setup:
//   1. Delete the y columns
//   2. Replace row 0 with x0 - c·x = 0
//   3. Row operations so every basic variable's row-0 entry is 0

import { Fraction } from './fraction';
import {
  addSlacks,
  lpGoal,
  makeRhsNonnegative,
  rowsNeedingArtificial,
  type EqualityForm,
  type LinearProgram,
} from './problem';
import { basicColumns, columnValues, rhsIndex, solve, type Goal, type SimplexResult, type Tableau } from './tableau';

export interface Phase1Setup {
  /** After step 1: slacks added. */
  withSlacks: EqualityForm;
  /** After step 2: every right-hand side is >= 0. */
  nonnegative: EqualityForm;
  /** Constraint indices (0-based) that were multiplied by -1. */
  flippedRows: number[];
  /** Constraint indices (0-based) that got a temporary variable, in order y1, y2, ... */
  artificialRows: number[];
  /** After steps 3–4: y columns added, row 0 is x0 - sum(y) = 0. Like the book's tableau (5.37). */
  beforeRow0Fix: Tableau;
  /** After step 5: y rows added to row 0. Ready for Phase I pivots. Like the book's tableau (5.38). */
  tableau: Tableau;
}

export function phase1Setup(lp: LinearProgram): Phase1Setup {
  const withSlacks = addSlacks(lp);
  const { form: nonnegative, flippedRows } = makeRhsNonnegative(withSlacks);
  const artificialRows = rowsNeedingArtificial(nonnegative);
  const k = artificialRows.length;

  const columns = ['x0', ...nonnegative.variables, ...artificialRows.map((_, j) => `y${j + 1}`)];
  const zeros = (n: number) => Array<Fraction>(n).fill(Fraction.ZERO);

  const row0 = [Fraction.ONE, ...zeros(nonnegative.variables.length), ...Array<Fraction>(k).fill(Fraction.ONE.neg()), Fraction.ZERO];
  const constraintRows = nonnegative.A.map((a, i) => {
    const y = zeros(k);
    const j = artificialRows.indexOf(i);
    if (j >= 0) y[j] = Fraction.ONE;
    return [Fraction.ZERO, ...a, ...y, nonnegative.b[i]];
  });
  // The starting basis: each row's y if it has one, otherwise its slack (coefficient +1).
  const n = nonnegative.variables.length;
  const basis = [
    0,
    ...nonnegative.slackOf.map((s, i) => {
      const j = artificialRows.indexOf(i);
      return j >= 0 ? 1 + n + j : s === null ? null : s + 1;
    }),
  ];
  const beforeRow0Fix: Tableau = { columns, rows: [row0, ...constraintRows], basis };

  // Step 5: add each row containing a y to row 0.
  let fixedRow0 = row0;
  for (const i of artificialRows) {
    fixedRow0 = fixedRow0.map((v, j) => v.add(constraintRows[i][j]));
  }
  const tableau: Tableau = { columns, rows: [fixedRow0, ...constraintRows], basis };

  return { withSlacks, nonnegative, flippedRows, artificialRows, beforeRow0Fix, tableau };
}

export const isArtificial = (name: string) => name.startsWith('y');

export interface Phase2Setup {
  /** y columns deleted and row 0 replaced by x0 - c·x = 0. Like the book's tableau (5.42). */
  beforeRow0Fix: Tableau;
  /** Row operations done so basic variables have row-0 entries of 0. Like the book's tableau (5.43). */
  tableau: Tableau;
  /** The multiple of each constraint row that was added to row 0 (index 0 unused, always 0). */
  rowMultipliers: Fraction[];
}

/**
 * Start Phase II from the final Phase I tableau. (Phase I is always a min problem; Phase II has the
 * true objective's goal.)
 * `objective` has one coefficient per non-temporary variable (original variables, then slacks with 0).
 */
export function phase2Setup(phase1Final: Tableau, objective: readonly Fraction[], goal: Goal = 'min'): Phase2Setup {
  const keep = phase1Final.columns.map((name, j) => j === 0 || !isArtificial(name));
  const columns = phase1Final.columns.filter((_, j) => keep[j]);
  if (objective.length !== columns.length - 1) {
    throw new Error(`Objective needs ${columns.length - 1} coefficients, got ${objective.length}`);
  }
  const rhs = rhsIndex(phase1Final);
  const constraintRows = phase1Final.rows
    .slice(1)
    .map((row) => row.filter((_, j) => j === rhs || keep[j]));

  const row0 = [Fraction.ONE, ...objective.map((c) => c.neg()), Fraction.ZERO];

  // Read the basis from the Phase I tableau (where basic columns have 0 in row 0), then map the
  // column indices to the new tableau (which has the y columns removed).
  const newIndex = new Map<number, number>();
  phase1Final.columns.forEach((_, j) => {
    if (keep[j]) newIndex.set(j, newIndex.size);
  });
  const basics = basicColumns(phase1Final).map((col) => (col === null ? null : (newIndex.get(col) ?? null)));
  const withGoal = (t: Tableau): Tableau => ({ ...t, basis: basics, ...(goal === 'max' ? { goal } : {}) });
  const beforeRow0Fix = withGoal({ columns, rows: [row0, ...constraintRows] });
  const rowMultipliers = basics.map(() => Fraction.ZERO);
  let fixedRow0 = row0;
  basics.forEach((col, i) => {
    if (i === 0 || col === null) return;
    const multiplier = fixedRow0[col].neg();
    if (multiplier.isZero()) return;
    rowMultipliers[i] = multiplier;
    fixedRow0 = fixedRow0.map((v, j) => v.add(multiplier.mul(constraintRows[i - 1][j])));
  });

  return { beforeRow0Fix, tableau: withGoal({ columns, rows: [fixedRow0, ...constraintRows] }), rowMultipliers };
}

export type TwoPhaseResult =
  | { status: 'infeasible'; phase1Setup: Phase1Setup; phase1: SimplexResult }
  /** Phase I reached 0 but a y is still basic. The textbook doesn't cover this, so the generator avoids it. */
  | { status: 'artificial-in-basis'; phase1Setup: Phase1Setup; phase1: SimplexResult }
  | {
      status: 'optimal' | 'unbounded';
      phase1Setup: Phase1Setup;
      phase1: SimplexResult;
      phase2Setup: Phase2Setup;
      phase2: SimplexResult;
    };

/** Run both phases, recording every step. */
export function solveTwoPhase(lp: LinearProgram): TwoPhaseResult {
  const setup = phase1Setup(lp);
  const phase1 = solve(setup.tableau);
  if (phase1.status !== 'optimal') {
    // Phase I minimizes a sum of nonnegative variables, so it can't be unbounded.
    throw new Error('Phase I was unbounded, which should be impossible');
  }
  const final = phase1.final;
  if (final.rows[0][rhsIndex(final)].isPositive()) {
    return { status: 'infeasible', phase1Setup: setup, phase1 };
  }
  const yStillBasic = basicColumns(final).some((col) => col !== null && isArtificial(final.columns[col]));
  if (yStillBasic) {
    return { status: 'artificial-in-basis', phase1Setup: setup, phase1 };
  }
  const p2 = phase2Setup(final, setup.nonnegative.objective, lpGoal(lp));
  const phase2 = solve(p2.tableau);
  return { status: phase2.status, phase1Setup: setup, phase1, phase2Setup: p2, phase2 };
}

/** Values of the original variables x1..xn at the end of a solve (from the final tableau). */
export function originalValues(t: Tableau, n: number): Fraction[] {
  return columnValues(t).slice(1, n + 1);
}
