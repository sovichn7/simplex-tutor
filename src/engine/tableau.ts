// The simplex tableau and the core steps: choose entering, ratio test, pivot.
// Follows the textbook conventions in CLAUDE.md:
//   - column 0 is x0, the last entry of each row is the RHS
//   - row 0 is the objective row (x0 - cx = 0), constraint rows are 1..m
//   - entering: largest positive row-0 entry; leaving: minimum ratio; ties by Bland's rule
//   - max problems are solved directly: row 0 is still x0 - cx = 0, but the entering variable is the
//     most negative row-0 entry, and the tableau is optimal when no row-0 entry is negative

import { Fraction, frac } from './fraction';

export interface Tableau {
  /** Variable names for each column, not including RHS. columns[0] is always "x0". */
  readonly columns: readonly string[];
  /** rows[0] is the objective row. Each row has columns.length + 1 entries (the last is the RHS). */
  readonly rows: readonly (readonly Fraction[])[];
  /** 'max' for a maximization tableau (flips the entering rule). Missing means 'min'. */
  readonly goal?: Goal;
  /**
   * The basic variable's column in each row (index 0 is row 0, always x0). Kept up to date by pivot().
   * Needed because the tableau alone can be ambiguous: an original variable with cost 0 that appears in
   * only one constraint has the same column as that row's slack. When missing, basicColumns() works it
   * out from the tableau.
   */
  readonly basis?: readonly (number | null)[];
}

export type Goal = 'min' | 'max';

export const goalOf = (t: Tableau): Goal => t.goal ?? 'min';

/** A row-0 entry whose variable would improve x0 if it entered: positive for min, negative for max. */
export function isImproving(t: Tableau, value: Fraction): boolean {
  return goalOf(t) === 'max' ? value.isNegative() : value.isPositive();
}

/** Build a tableau from plain numbers or strings like '0.5' or '11/2'. Handy for tests and examples. */
export function makeTableau(columns: string[], rows: (number | string)[][], goal: Goal = 'min'): Tableau {
  for (const row of rows) {
    if (row.length !== columns.length + 1) {
      throw new Error(`Each row needs ${columns.length + 1} entries (one per column plus RHS)`);
    }
  }
  const t = { columns, rows: rows.map((r) => r.map(frac)) };
  return goal === 'max' ? { ...t, goal } : t;
}

export function rhsIndex(t: Tableau): number {
  return t.columns.length;
}

/** Number of constraint rows (not counting row 0). */
export function constraintCount(t: Tableau): number {
  return t.rows.length - 1;
}

/**
 * Which column is basic in each row. Uses the tableau's recorded basis when it has one. Otherwise:
 * the column that has a 1 in that row
 * and 0 in every other constraint row. Returns one column index per row (index 0 is row 0, always x0).
 * If several columns qualify, one with a 0 in row 0 wins (a basic variable has reduced cost 0),
 * then the lowest index. A row with no such column gets null.
 */
export function basicColumns(t: Tableau): (number | null)[] {
  if (t.basis) return [...t.basis];
  const result: (number | null)[] = [0];
  for (let i = 1; i < t.rows.length; i++) {
    let found: number | null = null;
    for (let j = 1; j < t.columns.length; j++) {
      if (!t.rows[i][j].equals(Fraction.ONE)) continue;
      let isUnit = true;
      for (let k = 1; k < t.rows.length; k++) {
        if (k !== i && !t.rows[k][j].isZero()) {
          isUnit = false;
          break;
        }
      }
      if (!isUnit) continue;
      if (t.rows[0][j].isZero()) {
        found = j;
        break;
      }
      found ??= j;
    }
    result.push(found);
  }
  return result;
}

/**
 * The entering column (x0 column excluded): the largest positive row-0 entry for min,
 * the most negative row-0 entry for max. Ties go to the lowest-index variable (Bland's rule).
 * Returns null if no entry improves x0 (optimal).
 */
export function chooseEntering(t: Tableau): number | null {
  const sign = goalOf(t) === 'max' ? -1 : 1;
  let best: number | null = null;
  for (let j = 1; j < t.columns.length; j++) {
    const value = t.rows[0][j];
    if (!isImproving(t, value)) continue;
    // Strictly better, so on a tie the earlier (lower-index) column stays.
    if (best === null || sign * value.compare(t.rows[0][best]) > 0) best = j;
  }
  return best;
}

export function isOptimal(t: Tableau): boolean {
  return chooseEntering(t) === null;
}

export interface RatioEntry {
  row: number;
  /** RHS / column entry, or null if the column entry isn't positive (row is skipped). */
  ratio: Fraction | null;
}

/** The ratio test for every constraint row, so the UI can show students each ratio. */
export function ratios(t: Tableau, col: number): RatioEntry[] {
  const rhs = rhsIndex(t);
  const result: RatioEntry[] = [];
  for (let i = 1; i < t.rows.length; i++) {
    const a = t.rows[i][col];
    result.push({ row: i, ratio: a.isPositive() ? t.rows[i][rhs].div(a) : null });
  }
  return result;
}

/**
 * The leaving row: minimum ratio RHS / a over rows where a > 0.
 * Ties go to the row whose basic variable has the lowest index (Bland's rule).
 * Returns null if no entry in the column is positive (the problem is unbounded).
 */
export function chooseLeaving(t: Tableau, col: number): number | null {
  const basics = basicColumns(t);
  // If a row somehow has no basic variable, fall back to its row number for tie-breaking.
  const tieKey = (row: number) => basics[row] ?? t.columns.length + row;
  let bestRow: number | null = null;
  let bestRatio: Fraction | null = null;
  for (const { row, ratio } of ratios(t, col)) {
    if (ratio === null) continue;
    const cmp = bestRatio === null ? -1 : ratio.compare(bestRatio);
    if (cmp < 0 || (cmp === 0 && tieKey(row) < tieKey(bestRow!))) {
      bestRow = row;
      bestRatio = ratio;
    }
  }
  return bestRow;
}

/**
 * Pivot on (row, col) and return a new tableau. The original isn't changed.
 * Same order as the textbook: (1) divide the pivot row by the pivot value,
 * (2) eliminate in row 0, (3) eliminate in the other rows, top to bottom.
 */
export function pivot(t: Tableau, row: number, col: number): Tableau {
  const pivotValue = t.rows[row][col];
  if (pivotValue.isZero()) throw new Error(`Can't pivot on a zero entry (row ${row}, ${t.columns[col]})`);

  const rows = t.rows.map((r) => [...r]);
  rows[row] = rows[row].map((v) => v.div(pivotValue));
  for (let i = 0; i < rows.length; i++) {
    if (i === row) continue;
    const factor = rows[i][col];
    if (factor.isZero()) continue;
    rows[i] = rows[i].map((v, j) => v.sub(factor.mul(rows[row][j])));
  }
  if (!t.basis) return { ...t, rows };
  const basis = [...t.basis];
  basis[row] = col; // the entering variable replaces the leaving one in the pivot row
  return { ...t, rows, basis };
}

/** The current basic solution, x_B = (x0, ...), listed in row order like the textbook. */
export function basicSolution(t: Tableau): { name: string; value: Fraction }[] {
  const rhs = rhsIndex(t);
  return basicColumns(t).map((col, i) => ({
    name: col === null ? '?' : t.columns[col],
    value: t.rows[i][rhs],
  }));
}

/** The value of every column's variable in the current basic solution (nonbasic variables are 0). */
export function columnValues(t: Tableau): Fraction[] {
  const rhs = rhsIndex(t);
  const values = t.columns.map(() => Fraction.ZERO);
  basicColumns(t).forEach((col, i) => {
    if (col !== null) values[col] = t.rows[i][rhs];
  });
  return values;
}

export interface PivotStep {
  entering: number;
  leaving: number;
  before: Tableau;
  after: Tableau;
}

export type SimplexResult =
  | { status: 'optimal'; steps: PivotStep[]; final: Tableau }
  | { status: 'unbounded'; steps: PivotStep[]; final: Tableau; enteringColumn: number };

/** Run simplex to the end, recording every pivot. Used to build answer keys and check generated problems. */
export function solve(t: Tableau, maxPivots = 100): SimplexResult {
  const steps: PivotStep[] = [];
  let current = t;
  for (let n = 0; n < maxPivots; n++) {
    const entering = chooseEntering(current);
    if (entering === null) return { status: 'optimal', steps, final: current };
    const leaving = chooseLeaving(current, entering);
    if (leaving === null) {
      return { status: 'unbounded', steps, final: current, enteringColumn: entering };
    }
    const next = pivot(current, leaving, entering);
    steps.push({ entering, leaving, before: current, after: next });
    current = next;
  }
  throw new Error(`Simplex did not finish within ${maxPivots} pivots`);
}
