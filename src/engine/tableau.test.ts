import { describe, it, expect } from 'vitest';
import { frac } from './fraction';
import {
  makeTableau,
  basicColumns,
  basicSolution,
  chooseEntering,
  chooseLeaving,
  isOptimal,
  pivot,
  ratios,
  solve,
  type Tableau,
} from './tableau';

/** Compare two tableaus by value, with a readable failure message. */
function expectTableau(actual: Tableau, expected: Tableau) {
  const show = (t: Tableau) => t.rows.map((r) => r.map((v) => v.toString()));
  expect(show(actual)).toEqual(show(expected));
}

// Textbook Example 5.2: min 25x1 - 40x2, three <= constraints with slacks x3, x4, x5.
const cols = ['x0', 'x1', 'x2', 'x3', 'x4', 'x5'];
const ex52_initial = makeTableau(cols, [
  [1, -25, 40, 0, 0, 0, 0],
  [0, 3, 1, 1, 0, 0, 200],
  [0, -2, 5, 0, 1, 0, 500],
  [0, -4, 2, 0, 0, 1, 100],
]);
// Tableau (5.16), after the first pivot
const ex52_afterPivot1 = makeTableau(cols, [
  [1, 55, 0, 0, 0, -20, -2000],
  [0, 5, 0, 1, 0, '-0.5', 150],
  [0, 8, 0, 0, 1, '-2.5', 250],
  [0, -2, 1, 0, 0, '0.5', 50],
]);
// Tableau (5.17), optimal
const ex52_optimal = makeTableau(cols, [
  [1, 0, 0, -11, 0, '-14.5', -3650],
  [0, 1, 0, '0.2', 0, '-0.1', 30],
  [0, 0, 0, '-1.6', 1, '-1.7', 10],
  [0, 0, 1, '0.4', 0, '0.3', 110],
]);

describe('Example 5.2 from the textbook', () => {
  it('starts with slacks x3, x4, x5 basic', () => {
    expect(basicColumns(ex52_initial)).toEqual([0, 3, 4, 5]);
  });

  it('pivot 1: x2 enters (largest positive row-0 entry, 40)', () => {
    expect(chooseEntering(ex52_initial)).toBe(2);
  });

  it('pivot 1: ratios are 200, 100, 50, so x5 leaves (row 3, theta = 50)', () => {
    const r = ratios(ex52_initial, 2).map((e) => e.ratio?.toString());
    expect(r).toEqual(['200', '100', '50']);
    expect(chooseLeaving(ex52_initial, 2)).toBe(3);
  });

  it('pivot 1 gives tableau (5.16)', () => {
    expectTableau(pivot(ex52_initial, 3, 2), ex52_afterPivot1);
  });

  it('basic solution after pivot 1 is x_B = (x0, x3, x4, x2) = (-2000, 150, 250, 50)', () => {
    const xb = basicSolution(ex52_afterPivot1);
    expect(xb.map((v) => v.name)).toEqual(['x0', 'x3', 'x4', 'x2']);
    expect(xb.map((v) => v.value.toString())).toEqual(['-2000', '150', '250', '50']);
  });

  it('pivot 2: x1 enters, x3 leaves (row 1, theta = 30 because 150/5 < 250/8)', () => {
    expect(chooseEntering(ex52_afterPivot1)).toBe(1);
    expect(chooseLeaving(ex52_afterPivot1, 1)).toBe(1);
  });

  it('pivot 2 gives the optimal tableau (5.17)', () => {
    const result = pivot(ex52_afterPivot1, 1, 1);
    expectTableau(result, ex52_optimal);
    expect(isOptimal(result)).toBe(true);
  });

  it('solve() runs the whole example: 2 pivots, optimal value -3650', () => {
    const result = solve(ex52_initial);
    expect(result.status).toBe('optimal');
    expect(result.steps.map((s) => [s.entering, s.leaving])).toEqual([
      [2, 3],
      [1, 1],
    ]);
    expectTableau(result.final, ex52_optimal);
    expect(result.final.rows[0][6].equals(frac(-3650))).toBe(true);
  });

  it('pivot does not change the original tableau', () => {
    pivot(ex52_initial, 3, 2);
    expect(ex52_initial.rows[0][2].toString()).toBe('40');
  });
});

describe("Bland's rule for ties", () => {
  it('entering: a tie for the largest row-0 entry goes to the lower-index variable', () => {
    const t = makeTableau(['x0', 'x1', 'x2', 'x3', 'x4'], [
      [1, 0, 3, 3, 0, 0],
      [0, 1, 1, 1, 0, 4],
      [0, 0, 1, 2, 1, 6],
    ]);
    expect(chooseEntering(t)).toBe(2);
  });

  it('leaving: a ratio tie goes to the row whose basic variable has the lower index', () => {
    // Row 1 has x3 basic and row 2 has x2 basic. Both ratios are 2, so row 2 (x2) leaves.
    const t = makeTableau(['x0', 'x1', 'x2', 'x3'], [
      [1, 1, 0, 0, 0],
      [0, 1, 0, 1, 2],
      [0, 1, 1, 0, 2],
    ]);
    expect(chooseLeaving(t, 1)).toBe(2);
  });
});

describe('special cases', () => {
  it('detects an unbounded problem (no positive entry in the entering column)', () => {
    const t = makeTableau(['x0', 'x1', 'x2'], [
      [1, 1, 0, 0],
      [0, -1, 1, 5],
    ]);
    expect(chooseLeaving(t, 1)).toBeNull();
    const result = solve(t);
    expect(result.status).toBe('unbounded');
    if (result.status === 'unbounded') expect(result.enteringColumn).toBe(1);
  });

  it('reports optimal immediately when no row-0 entry is positive', () => {
    expect(solve(ex52_optimal).steps).toHaveLength(0);
  });

  it('refuses to pivot on a zero entry', () => {
    expect(() => pivot(ex52_initial, 1, 4)).toThrow();
  });

  it('rejects rows with the wrong number of entries', () => {
    expect(() => makeTableau(['x0', 'x1'], [[1, 2]])).toThrow();
  });
});
