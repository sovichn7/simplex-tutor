import { describe, it, expect } from 'vitest';
import { makeTableau, pivot, type Tableau } from './tableau';
import { makeLP } from './problem';
import { phase1Setup } from './twoPhase';
import {
  checkArtificialRows,
  checkEntering,
  checkFlipRows,
  checkLeaving,
  checkPhase1End,
  checkPivot,
  checkRatios,
  checkTableau,
} from './checker';

const cols = ['x0', 'x1', 'x2', 'x3', 'x4', 'x5'];
// Example 5.2 initial tableau (5.13)
const ex52 = makeTableau(cols, [
  [1, -25, 40, 0, 0, 0, 0],
  [0, 3, 1, 1, 0, 0, 200],
  [0, -2, 5, 0, 1, 0, 500],
  [0, -4, 2, 0, 0, 1, 100],
]);
const asText = (t: Tableau) => t.rows.map((r) => r.map((v) => v.toString()));
const edit = (grid: string[][], i: number, j: number, value: string) =>
  grid.map((r, a) => r.map((v, b) => (a === i && b === j ? value : v)));

describe('checkTableau', () => {
  it('accepts a fully correct tableau', () => {
    const r = checkTableau(asText(ex52), ex52);
    expect(r.correct).toBe(true);
    expect(r.messages).toEqual(['Every entry is correct.']);
  });

  it('accepts 0.5 and 1/2 as the same answer', () => {
    const after = pivot(ex52, 3, 2);
    const grid = edit(asText(after), 3, 5, '1/2');
    expect(checkTableau(grid, after).correct).toBe(true);
  });

  it('points to the row and column of a wrong entry, without the answer', () => {
    const r = checkTableau(edit(asText(ex52), 2, 2, '6'), ex52);
    expect(r.correct).toBe(false);
    expect(r.rowsWithErrors).toEqual([2]);
    expect(r.cells[2][2].status).toBe('wrong');
    expect(r.messages).toEqual(['Row 2 has a mistake in the x2 column.']);
    expect(r.messages.join(' ')).not.toContain('5');
  });

  it('lists several wrong columns in one row', () => {
    let grid = edit(asText(ex52), 1, 1, '4');
    grid = edit(grid, 1, 6, '20');
    expect(checkTableau(grid, ex52).messages).toEqual(['Row 1 has mistakes in the x1 and RHS columns.']);
  });

  it('spots the classic row-0 sign mistake (writing c instead of -c)', () => {
    let grid = edit(asText(ex52), 0, 1, '25');
    grid = edit(grid, 0, 2, '-40');
    const msg = checkTableau(grid, ex52).messages[0];
    expect(msg).toContain('check the sign');
    expect(msg).toContain('x0 - cx = 0');
  });

  it('reports empty cells and things that are not numbers', () => {
    let grid = edit(asText(ex52), 1, 1, '');
    grid = edit(grid, 2, 3, 'abc');
    const r = checkTableau(grid, ex52);
    expect(r.cells[1][1].status).toBe('blank');
    expect(r.cells[2][3].status).toBe('invalid');
    expect(r.messages[0]).toBe('One cell is still empty.');
    expect(r.messages[1]).toContain('"abc" isn\'t a number');
  });

  it('keeps the expected value in each cell so the UI can reveal it later', () => {
    const r = checkTableau(edit(asText(ex52), 2, 2, '6'), ex52);
    expect(r.cells[2][2].expected.toString()).toBe('5');
  });

  it('rejects a grid of the wrong shape', () => {
    expect(() => checkTableau([['1']], ex52)).toThrow();
  });
});

describe('checkEntering', () => {
  it('accepts x2, the largest positive row-0 entry', () => {
    const r = checkEntering(ex52, 2);
    expect(r.correct).toBe(true);
    expect(r.message).toContain('40');
  });

  it('explains why a negative row-0 entry is wrong', () => {
    const r = checkEntering(ex52, 1);
    expect(r.correct).toBe(false);
    expect(r.message).toContain('-25');
  });

  it('explains that a basic variable cannot enter', () => {
    expect(checkEntering(ex52, 3).message).toContain('already basic');
  });

  it('explains that x0 never enters', () => {
    expect(checkEntering(ex52, 0).message).toContain('x0');
  });

  it('explains "positive but not the largest"', () => {
    const t = makeTableau(['x0', 'x1', 'x2', 'x3', 'x4'], [
      [1, 2, 5, 0, 0, 0],
      [0, 1, 1, 1, 0, 4],
      [0, 1, 2, 0, 1, 6],
    ]);
    expect(checkEntering(t, 1).message).toContain('largest positive');
  });

  it("explains Bland's rule on a tie", () => {
    const t = makeTableau(['x0', 'x1', 'x2', 'x3', 'x4'], [
      [1, 3, 3, 0, 0, 0],
      [0, 1, 1, 1, 0, 4],
      [0, 1, 2, 0, 1, 6],
    ]);
    expect(checkEntering(t, 1).correct).toBe(true);
    expect(checkEntering(t, 2).message).toContain("Bland's rule");
  });

  it('handles "optimal" both ways', () => {
    expect(checkEntering(ex52, 'optimal').correct).toBe(false);
    const optimal = makeTableau(['x0', 'x1', 'x2'], [
      [1, -1, 0, 5],
      [0, 1, 1, 3],
    ]);
    expect(checkEntering(optimal, 'optimal').correct).toBe(true);
    expect(checkEntering(optimal, 1).message).toContain('already optimal');
  });
});

describe('checkRatios', () => {
  it('accepts the Example 5.2 ratios 200, 100, 50', () => {
    expect(checkRatios(ex52, 2, ['200', '100', '50']).correct).toBe(true);
  });

  it('wants "-" for rows with a non-positive entry', () => {
    // In the x1 column, rows 2 and 3 have negative entries (-2, -4)
    expect(checkRatios(ex52, 1, ['200/3', '-', '-']).correct).toBe(true);
    const r = checkRatios(ex52, 1, ['200/3', '-250', '-']);
    expect(r.correct).toBe(false);
    expect(r.rows[1].status).toBe('should-skip');
    expect(r.messages[0]).toContain("isn't positive");
  });

  it('flags a wrong ratio and a row skipped by mistake', () => {
    const r = checkRatios(ex52, 2, ['200', '-', '25']);
    expect(r.rows.map((x) => x.status)).toEqual(['correct', 'should-not-skip', 'wrong']);
    expect(r.messages[0]).toContain("Don't skip it");
  });

  it('asks to fill in a blank ratio instead of calling it skipped', () => {
    const r = checkRatios(ex52, 2, ['200', '', '50']);
    expect(r.messages[0]).toContain('Fill it in');
  });

  it('tells the student to skip a row with no ratio', () => {
    expect(checkRatios(ex52, 1, ['200/3', '-250', '-']).messages[0]).toContain('has no ratio. Skip it.');
  });
});

describe('checkLeaving', () => {
  it('accepts row 3 (x5 leaves, theta = 50)', () => {
    const r = checkLeaving(ex52, 2, 3);
    expect(r.correct).toBe(true);
    expect(r.message).toContain('x5');
    expect(r.message).toContain('50');
  });

  it('explains a larger ratio without naming the right row', () => {
    const r = checkLeaving(ex52, 2, 2);
    expect(r.correct).toBe(false);
    expect(r.message).toContain('smaller ratio');
  });

  it('explains that rows with a non-positive entry are skipped', () => {
    expect(checkLeaving(ex52, 1, 2).message).toContain("isn't positive");
  });

  it('explains that row 0 is never the leaving row', () => {
    expect(checkLeaving(ex52, 2, 0).message).toContain('objective row');
  });

  it("explains Bland's rule on a ratio tie", () => {
    const t = makeTableau(['x0', 'x1', 'x2', 'x3'], [
      [1, 1, 0, 0, 0],
      [0, 1, 0, 1, 2],
      [0, 1, 1, 0, 2],
    ]);
    expect(checkLeaving(t, 1, 2).correct).toBe(true);
    expect(checkLeaving(t, 1, 1).message).toContain("Bland's rule");
  });

  it('handles "unbounded" both ways', () => {
    expect(checkLeaving(ex52, 2, 'unbounded').correct).toBe(false);
    const t = makeTableau(['x0', 'x1', 'x2'], [
      [1, 1, 0, 0],
      [0, -1, 1, 5],
    ]);
    expect(checkLeaving(t, 1, 'unbounded').correct).toBe(true);
    expect(checkLeaving(t, 1, 1).message).toContain('unbounded');
  });
});

describe('checkPivot', () => {
  const after = pivot(ex52, 3, 2); // tableau (5.16)

  it('accepts the correct pivot result', () => {
    expect(checkPivot(ex52, 3, 2, asText(after)).correct).toBe(true);
  });

  it('notices when the pivot row was not divided by the pivot value', () => {
    const grid = asText(after);
    grid[3] = asText(ex52)[3];
    const r = checkPivot(ex52, 3, 2, grid);
    expect(r.correct).toBe(false);
    expect(r.messages[0]).toContain('dividing the pivot row');
  });

  it('notices a row that was left unchanged', () => {
    const grid = asText(after);
    grid[0] = asText(ex52)[0];
    const r = checkPivot(ex52, 3, 2, grid);
    expect(r.messages[0]).toContain('Row 0 is unchanged');
    expect(r.messages[0]).toContain('Subtract 40 times');
  });

  it('says "Add" instead of "Subtract" a negative multiple', () => {
    // Pivot 2 of Example 5.2: x1 enters at row 1; row 3's x1 entry is -2.
    const before = after;
    const next = pivot(before, 1, 1);
    const grid = asText(next);
    grid[3] = asText(before)[3];
    const r = checkPivot(before, 1, 1, grid);
    expect(r.messages[0]).toContain('Row 3 is unchanged');
    expect(r.messages[0]).toContain('Add 2 times');
  });

  it('still points to the exact cell for other mistakes', () => {
    const grid = edit(asText(after), 2, 1, '7');
    const r = checkPivot(ex52, 3, 2, grid);
    expect(r.messages).toEqual(['Row 2 has a mistake in the x1 column.']);
  });
});

describe('two-phase setup checks (Example 5.4)', () => {
  const ex54 = makeLP([0, 0, 0], [
    [[3, 4, 0], '=', 100],
    [[5, -6, 7], '>=', 200],
    [[8, 9, -10], '<=', 300],
    [[-11, 12, 13], '<=', -400],
    [[14, 15, -16], '>=', -500],
    [[-17, -18, 19], '=', -600],
  ]);
  const setup = phase1Setup(ex54);

  it('flip: rows 4, 5, 6 have negative right-hand sides', () => {
    expect(checkFlipRows(setup.withSlacks, [3, 4, 5]).correct).toBe(true);
    const r = checkFlipRows(setup.withSlacks, [3, 4, 0]);
    expect(r.correct).toBe(false);
    expect(r.messages).toEqual([
      "Row 1's right-hand side is already 100, which isn't negative. Leave it as is.",
      'Row 6 has a negative right-hand side (-600), so multiply it by -1.',
    ]);
  });

  it('artificials: rows 1, 2, 4, 6 need a y', () => {
    expect(checkArtificialRows(setup.nonnegative, [0, 1, 3, 5]).correct).toBe(true);
    const r = checkArtificialRows(setup.nonnegative, [0, 1, 4]);
    expect(r.messages).toEqual([
      "Row 4's slack has coefficient -1, so it can't start in the basis. It needs a y.",
      "Row 5's slack has coefficient +1, so it can start in the basis. It doesn't need a y.",
      "Row 6 has no slack variable (it's an equality), so it needs a y.",
    ]);
  });

  it('end of Phase I: x0 > 0 means infeasible, x0 = 0 means feasible', () => {
    const positive = makeTableau(['x0', 'x1'], [
      [1, -1, 3],
      [0, 1, 2],
    ]);
    expect(checkPhase1End(positive, 'infeasible').correct).toBe(true);
    expect(checkPhase1End(positive, 'feasible').message).toContain('x0 = 3');
    const zero = makeTableau(['x0', 'x1'], [
      [1, -1, 0],
      [0, 1, 2],
    ]);
    expect(checkPhase1End(zero, 'feasible').correct).toBe(true);
    expect(checkPhase1End(zero, 'infeasible').correct).toBe(false);
  });

  it('numbers rows from 1 when checking constraint rows only', () => {
    const t = makeTableau(['x1', 'x2'], [
      [1, 2, 4],
      [3, 1, 6],
    ]);
    const r = checkTableau([['1', '2', '4'], ['3', '9', '6']], t, { firstRow: 1 });
    expect(r.messages).toEqual(['Row 2 has a mistake in the x2 column.']);
  });
});
