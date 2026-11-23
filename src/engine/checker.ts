// Checks what a student typed against the engine's answer and writes feedback.
// Feedback says *where* the mistake is (row, column) and *what kind* (sign, unchanged row, ...)
// without giving the number away. Each cell result also carries the expected value, so the UI
// can reveal it later if the student asks.
// Rows are numbered like the textbook: row 0 is the objective row, rows 1..m are constraints.

import { Fraction } from './fraction';
import { rowsNeedingArtificial, type EqualityForm } from './problem';
import {
  basicColumns,
  chooseEntering,
  chooseLeaving,
  goalOf,
  isImproving,
  pivot,
  ratios,
  rhsIndex,
  type Tableau,
} from './tableau';

// ---------- tableau cells ----------

export type CellStatus = 'correct' | 'wrong' | 'blank' | 'invalid';

export interface CellResult {
  status: CellStatus;
  /** What the student typed, parsed. Null if blank or not a number. */
  given: Fraction | null;
  expected: Fraction;
}

export interface TableauCheck {
  correct: boolean;
  /** Same shape as the tableau: rows x (columns + RHS). */
  cells: CellResult[][];
  /** Rows (0 = objective row) with at least one wrong, blank, or invalid cell. */
  rowsWithErrors: number[];
  messages: string[];
}

function columnLabel(t: Tableau, j: number): string {
  return j === rhsIndex(t) ? 'RHS' : t.columns[j];
}

function listWords(items: string[]): string {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

function checkCell(text: string, expected: Fraction): CellResult {
  if (text.trim() === '') return { status: 'blank', given: null, expected };
  const given = Fraction.parse(text);
  if (!given) return { status: 'invalid', given: null, expected };
  return { status: given.equals(expected) ? 'correct' : 'wrong', given, expected };
}

/**
 * Check a whole tableau the student filled in. `entries` has one string per cell, row by row,
 * with the RHS last, e.g. [['1', '-25', '40', '0', '0', '0', '0'], ...].
 * Options: `firstRow` is the row number shown for entries[0] (use 1 for a grid of constraint rows only);
 * `row0Note` is added when row 0 only has sign mistakes (null for none).
 */
export interface CheckTableauOptions {
  firstRow?: number;
  row0Note?: string | null;
}

export const ROW0_NOTE = 'Row 0 comes from x0 - cx = 0, so a variable with cost c has entry -c.';
export const PHASE1_ROW0_NOTE = 'In Phase I, row 0 comes from x0 - (y1 + ... + yk) = 0, so each y has entry -1.';

export function checkTableau(
  entries: string[][],
  expected: Tableau,
  { firstRow = 0, row0Note = ROW0_NOTE }: CheckTableauOptions = {},
): TableauCheck {
  const width = expected.columns.length + 1;
  if (entries.length !== expected.rows.length || entries.some((r) => r.length !== width)) {
    throw new Error(`Expected ${expected.rows.length} rows of ${width} entries`);
  }
  const cells = entries.map((row, i) => row.map((text, j) => checkCell(text, expected.rows[i][j])));

  const messages: string[] = [];
  const blanks = cells.flat().filter((c) => c.status === 'blank').length;
  if (blanks > 0) {
    messages.push(blanks === 1 ? 'One cell is still empty.' : `${blanks} cells are still empty.`);
  }

  cells.forEach((row, i) =>
    row.forEach((c, j) => {
      if (c.status === 'invalid') {
        messages.push(
          `Row ${i + firstRow}, ${columnLabel(expected, j)}: "${entries[i][j].trim()}" isn't a number. ` +
            'Use a form like 3, -0.5, or 2/3.',
        );
      }
    }),
  );

  const rowsWithErrors: number[] = [];
  cells.forEach((row, i) => {
    if (row.some((c) => c.status !== 'correct')) rowsWithErrors.push(i);
    const wrong = row.map((c, j) => ({ c, j })).filter(({ c }) => c.status === 'wrong');
    if (wrong.length === 0) return;
    const where = listWords(wrong.map(({ j }) => columnLabel(expected, j)));
    const rowNumber = i + firstRow;
    const allSignFlips = wrong.every(({ c }) => c.given!.equals(c.expected.neg()));
    if (allSignFlips) {
      const extra = rowNumber === 0 && row0Note ? ` ${row0Note}` : '';
      messages.push(
        `Row ${rowNumber}: check the sign in the ${where} column${wrong.length > 1 ? 's' : ''}.${extra}`,
      );
    } else {
      const noun = wrong.length > 1 ? `mistakes in the ${where} columns` : `a mistake in the ${where} column`;
      messages.push(`Row ${rowNumber} has ${noun}.`);
    }
  });

  const correct = rowsWithErrors.length === 0;
  if (correct) messages.push('Every entry is correct.');
  return { correct, cells, rowsWithErrors, messages };
}

// ---------- entering variable ----------

export interface ChoiceCheck {
  correct: boolean;
  message: string;
}

/**
 * Check the entering variable. `choice` is a column index, or 'optimal' if the student says
 * no variable should enter.
 */
export function checkEntering(t: Tableau, choice: number | 'optimal'): ChoiceCheck {
  const expected = chooseEntering(t);
  const max = goalOf(t) === 'max';
  // Words that depend on whether x0 is minimized or maximized.
  const w = max
    ? { sign: 'negative', best: 'most negative', improve: 'raise', other: 'zero or positive' }
    : { sign: 'positive', best: 'largest positive', improve: 'lower', other: 'zero or negative' };
  if (choice === 'optimal') {
    return expected === null
      ? { correct: true, message: `Right: no row-0 entry is ${w.sign}, so the tableau is optimal.` }
      : {
          correct: false,
          message: `Not optimal yet: row 0 still has a ${w.sign} entry, so some variable can ${w.improve} x0.`,
        };
  }
  const name = t.columns[choice];
  if (choice === 0) {
    return { correct: false, message: 'x0 is the objective value. It always stays basic and never enters.' };
  }
  if (expected === null) {
    return {
      correct: false,
      message: `Every row-0 entry is ${w.other}, so the tableau is already optimal. No variable enters.`,
    };
  }
  if (choice === expected) {
    return { correct: true, message: `Right: ${name} has the ${w.best} row-0 entry, ${t.rows[0][choice]}.` };
  }
  const value = t.rows[0][choice];
  if (basicColumns(t).includes(choice)) {
    return { correct: false, message: `${name} is already basic, so it can't enter.` };
  }
  if (!isImproving(t, value)) {
    return {
      correct: false,
      message: max
        ? `${name}'s row-0 entry is ${value}. In a max problem, only a negative entry raises x0.`
        : `${name}'s row-0 entry is ${value}. Only a positive entry (a negative reduced cost) lowers x0.`,
    };
  }
  if (value.equals(t.rows[0][expected])) {
    return {
      correct: false,
      message: `${name} ties for the ${w.best} row-0 entry. Bland's rule breaks ties by picking the lowest-index variable.`,
    };
  }
  return {
    correct: false,
    message: `${name} would ${w.improve} x0 too, but the rule is to pick the ${w.best} row-0 entry.`,
  };
}

// ---------- ratio test ----------

export interface RatioCheck {
  correct: boolean;
  /** One per constraint row (index 0 is row 1). */
  rows: { status: CellStatus | 'should-skip' | 'should-not-skip'; expected: Fraction | null }[];
  messages: string[];
}

const SKIP_WORDS = new Set(['', '-', '—', 'x', 'na', 'n/a', 'none', 'skip', 'inf', '∞']);

/**
 * Check the ratios a student wrote for each constraint row, for entering column `col`.
 * A row that should be skipped (entry not positive) should be marked with "-" (or left blank).
 */
export function checkRatios(t: Tableau, col: number, entries: string[]): RatioCheck {
  const expected = ratios(t, col);
  if (entries.length !== expected.length) throw new Error(`Expected ${expected.length} ratios`);
  const messages: string[] = [];
  const rows = expected.map(({ row, ratio }, k) => {
    const text = entries[k].trim().toLowerCase();
    const skipped = SKIP_WORDS.has(text);
    if (ratio === null) {
      if (skipped) return { status: 'correct' as const, expected: null };
      messages.push(
        `Row ${row}: its ${t.columns[col]} entry is ${t.rows[row][col]}, which isn't positive, so this row has no ratio. Skip it.`,
      );
      return { status: 'should-skip' as const, expected: null };
    }
    if (skipped) {
      messages.push(
        text === ''
          ? `Row ${row}: its ${t.columns[col]} entry is positive, so this row needs a ratio. Fill it in.`
          : `Row ${row}: its ${t.columns[col]} entry is positive, so this row does have a ratio. Don't skip it.`,
      );
      return { status: 'should-not-skip' as const, expected: ratio };
    }
    const result = checkCell(entries[k], ratio);
    if (result.status === 'invalid') messages.push(`Row ${row}: "${entries[k].trim()}" isn't a number.`);
    if (result.status === 'wrong') messages.push(`Row ${row}: the ratio should be RHS ÷ the ${t.columns[col]} entry.`);
    return { status: result.status, expected: ratio };
  });
  const correct = rows.every((r) => r.status === 'correct');
  if (correct) messages.push('All ratios are correct.');
  return { correct, rows, messages };
}

// ---------- leaving variable ----------

/**
 * Check the leaving row for entering column `col`. `choice` is a row number (1..m),
 * or 'unbounded' if the student says no row can leave.
 */
export function checkLeaving(t: Tableau, col: number, choice: number | 'unbounded'): ChoiceCheck {
  const expected = chooseLeaving(t, col);
  const enteringName = t.columns[col];
  if (choice === 'unbounded') {
    return expected === null
      ? {
          correct: true,
          message: `Right: no entry in the ${enteringName} column is positive, so ${enteringName} can grow forever and the problem is unbounded.`,
        }
      : {
          correct: false,
          message: `Not unbounded: the ${enteringName} column has a positive entry, so the ratio test picks a row.`,
        };
  }
  if (expected === null) {
    return {
      correct: false,
      message: `No entry in the ${enteringName} column is positive, so no row limits ${enteringName}. The problem is unbounded.`,
    };
  }
  const basics = basicColumns(t);
  const leavingName = (row: number) => {
    const c = basics[row];
    return c === null ? `row ${row}` : t.columns[c];
  };
  if (choice === expected) {
    const theta = ratios(t, col).find((r) => r.row === choice)!.ratio!;
    return {
      correct: true,
      message: `Right: row ${choice} has the smallest ratio (theta = ${theta}), so ${leavingName(choice)} leaves.`,
    };
  }
  if (choice === 0) {
    return { correct: false, message: 'Row 0 is the objective row. The leaving variable comes from rows 1 and below.' };
  }
  const a = t.rows[choice][col];
  if (!a.isPositive()) {
    return {
      correct: false,
      message: `Row ${choice}'s ${enteringName} entry is ${a}, which isn't positive, so this row is skipped in the ratio test.`,
    };
  }
  const all = ratios(t, col);
  const mine = all.find((r) => r.row === choice)!.ratio!;
  const best = all.find((r) => r.row === expected)!.ratio!;
  if (mine.equals(best)) {
    return {
      correct: false,
      message: `Row ${choice} ties for the smallest ratio. Bland's rule picks the row whose basic variable has the lowest index.`,
    };
  }
  return {
    correct: false,
    message: `Row ${choice}'s ratio is ${mine}, but another row has a smaller ratio. The leaving row has the smallest ratio.`,
  };
}

// ---------- pivot ----------

/**
 * Check the tableau the student wrote after pivoting on (row, col).
 * On top of the cell-by-cell check, it spots common pivot mistakes.
 */
export function checkPivot(
  before: Tableau,
  row: number,
  col: number,
  entries: string[][],
  options: CheckTableauOptions = {},
): TableauCheck {
  const after = pivot(before, row, col);
  const result = checkTableau(entries, after, options);
  if (result.correct) return result;

  const hints: string[] = [];
  const parsedRow = (i: number) => entries[i].map((s) => Fraction.parse(s));
  const sameAs = (i: number, target: readonly Fraction[]) =>
    parsedRow(i).every((v, j) => v !== null && v.equals(target[j]));

  const pivotValue = before.rows[row][col];
  if (!pivotValue.equals(Fraction.ONE) && sameAs(row, before.rows[row])) {
    hints.push(`Start by dividing the pivot row (row ${row}) by the pivot value, ${pivotValue}.`);
  }
  for (let i = 0; i < before.rows.length; i++) {
    if (i === row || before.rows[i][col].isZero()) continue;
    if (sameAs(i, before.rows[i])) {
      const factor = before.rows[i][col];
      const how = factor.isNegative()
        ? `Add ${factor.neg()} times the new pivot row.`
        : `Subtract ${factor} times the new pivot row.`;
      hints.push(`Row ${i} is unchanged, but its ${before.columns[col]} entry must become 0. ${how}`);
    }
  }
  const pivotCell = result.cells[row][col];
  if (pivotCell.status === 'wrong') {
    hints.push(`After the pivot, the ${before.columns[col]} column should be all 0s with a 1 in row ${row}.`);
  }
  return { ...result, messages: [...hints, ...result.messages] };
}

// ---------- two-phase setup: choosing rows ----------

export interface RowsCheck {
  correct: boolean;
  messages: string[];
}

/** Compare a set of chosen constraint rows (0-based) to the expected set and explain each difference. */
function checkRowSet(
  selected: readonly number[],
  expected: readonly number[],
  count: number,
  explainMissing: (i: number) => string,
  explainExtra: (i: number) => string,
  whenCorrect: string,
): RowsCheck {
  const chosen = new Set(selected);
  const want = new Set(expected);
  const messages: string[] = [];
  for (let i = 0; i < count; i++) {
    if (want.has(i) && !chosen.has(i)) messages.push(explainMissing(i));
    if (!want.has(i) && chosen.has(i)) messages.push(explainExtra(i));
  }
  return messages.length === 0 ? { correct: true, messages: [whenCorrect] } : { correct: false, messages };
}

/** Phase I step 2: which rows get multiplied by -1. `eq` is the form after adding slacks. */
export function checkFlipRows(eq: EqualityForm, selected: readonly number[]): RowsCheck {
  const expected = eq.b.map((v, i) => (v.isNegative() ? i : -1)).filter((i) => i >= 0);
  return checkRowSet(
    selected,
    expected,
    eq.b.length,
    (i) => `Row ${i + 1} has a negative right-hand side (${eq.b[i]}), so multiply it by -1.`,
    (i) => `Row ${i + 1}'s right-hand side is already ${eq.b[i]}, which isn't negative. Leave it as is.`,
    expected.length === 0
      ? 'Right: no right-hand side is negative, so no row needs to be multiplied by -1.'
      : 'Right: those are the rows with a negative right-hand side.',
  );
}

/** Phase I step 3: which rows get a temporary variable y. `eq` is the form after flipping rows. */
export function checkArtificialRows(eq: EqualityForm, selected: readonly number[]): RowsCheck {
  const expected = rowsNeedingArtificial(eq);
  return checkRowSet(
    selected,
    expected,
    eq.b.length,
    (i) =>
      eq.slackOf[i] === null
        ? `Row ${i + 1} has no slack variable (it's an equality), so it needs a y.`
        : `Row ${i + 1}'s slack has coefficient -1, so it can't start in the basis. It needs a y.`,
    (i) => `Row ${i + 1}'s slack has coefficient +1, so it can start in the basis. It doesn't need a y.`,
    'Right: those rows have no slack or a slack with coefficient -1.',
  );
}

// ---------- end of Phase I ----------

/** Is the problem feasible, judging from the optimal Phase I tableau? */
export function checkPhase1End(final: Tableau, choice: 'feasible' | 'infeasible'): ChoiceCheck {
  const x0 = final.rows[0][rhsIndex(final)];
  const feasible = x0.isZero();
  if (choice === 'feasible') {
    return feasible
      ? { correct: true, message: 'Right: x0 = 0, so every y is 0 and we have a feasible starting point for Phase II.' }
      : {
          correct: false,
          message: `Look at the RHS of row 0: x0 = ${x0}. Phase I couldn't drive the y's to 0.`,
        };
  }
  return feasible
    ? { correct: false, message: 'Look at the RHS of row 0: x0 = 0, so all the y\'s reached 0.' }
    : {
        correct: true,
        message: `Right: the smallest possible x0 = y1 + ... + yk is ${x0} > 0, so no point satisfies every constraint. The problem is infeasible.`,
      };
}
