import { describe, it, expect } from 'vitest';
import { Fraction, frac } from './fraction';
import { makeLP, type LinearProgram } from './problem';
import { basicColumns, makeTableau, rhsIndex, type Tableau } from './tableau';
import { originalValues, phase1Setup, phase2Setup, solveTwoPhase } from './twoPhase';

const show = (t: Tableau) => t.rows.map((r) => r.map((v) => v.toString()));

/** Check that x satisfies every original constraint and x >= 0. */
function satisfies(lp: LinearProgram, x: Fraction[]): boolean {
  if (x.some((v) => v.isNegative())) return false;
  return lp.constraints.every((c) => {
    const lhs = c.coefficients.reduce((sum, a, j) => sum.add(a.mul(x[j])), Fraction.ZERO);
    const cmp = lhs.compare(c.rhs);
    return c.sense === '<=' ? cmp <= 0 : c.sense === '>=' ? cmp >= 0 : cmp === 0;
  });
}

// Textbook Example 5.4 (objective not given in the book; Phase I ignores it anyway).
const ex54 = makeLP(
  [0, 0, 0],
  [
    [[3, 4, 0], '=', 100],
    [[5, -6, 7], '>=', 200],
    [[8, 9, -10], '<=', 300],
    [[-11, 12, 13], '<=', -400],
    [[14, 15, -16], '>=', -500],
    [[-17, -18, 19], '=', -600],
  ],
);

describe('Phase I setup (Example 5.4)', () => {
  const setup = phase1Setup(ex54);

  it('multiplies rows 4, 5, 6 by -1 (the negative right-hand sides)', () => {
    expect(setup.flippedRows).toEqual([3, 4, 5]);
    expect(setup.nonnegative.b.map(String)).toEqual(['100', '200', '300', '400', '500', '600']);
  });

  it('adds y1..y4 to the equality rows and the rows whose slack is -1', () => {
    // Rows 1 and 6 have no slack; rows 2 and 4 have slack -1 (x4, and x6 after flipping).
    expect(setup.artificialRows).toEqual([0, 1, 3, 5]);
  });

  it('builds tableau (5.37), with the corrected signs in row 4', () => {
    expect(setup.beforeRow0Fix.columns).toEqual([
      'x0', 'x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'y1', 'y2', 'y3', 'y4',
    ]);
    expect(show(setup.beforeRow0Fix)).toEqual(
      [
        [1, 0, 0, 0, 0, 0, 0, 0, -1, -1, -1, -1, 0],
        [0, 3, 4, 0, 0, 0, 0, 0, 1, 0, 0, 0, 100],
        [0, 5, -6, 7, -1, 0, 0, 0, 0, 1, 0, 0, 200],
        [0, 8, 9, -10, 0, 1, 0, 0, 0, 0, 0, 0, 300],
        [0, 11, -12, -13, 0, 0, -1, 0, 0, 0, 1, 0, 400],
        [0, -14, -15, 16, 0, 0, 0, 1, 0, 0, 0, 0, 500],
        [0, 17, 18, -19, 0, 0, 0, 0, 0, 0, 0, 1, 600],
      ].map((r) => r.map(String)),
    );
  });

  it('adds the y rows to row 0, giving the corrected (5.38): 36, 4, -25 (book misprints 14, 28, 1)', () => {
    expect(show(setup.tableau)[0]).toEqual(
      ['1', '36', '4', '-25', '-1', '0', '-1', '0', '0', '0', '0', '0', '1300'],
    );
  });

  it('starts with y1, y2, x5, y3, x7, y4 basic', () => {
    const cols = setup.tableau.columns;
    expect(basicColumns(setup.tableau).map((j) => cols[j!])).toEqual(
      ['x0', 'y1', 'y2', 'x5', 'y3', 'x7', 'y4'],
    );
  });

  it('either finds a feasible point or reports infeasible', () => {
    const result = solveTwoPhase(ex54);
    if (result.status === 'optimal') {
      expect(satisfies(ex54, originalValues(result.phase2.final, 3))).toBe(true);
    } else {
      expect(['infeasible', 'artificial-in-basis']).toContain(result.status);
    }
  });
});

describe('Example 5.3', () => {
  const ex53 = makeLP(
    [0, 0],
    [
      [[2, 3], '<=', 4],
      [[4, -5], '<=', -6],
      [[-7, 8], '<=', -9],
      [[10, 11], '=', 12],
    ],
  );

  it('adds y1, y2 to the flipped rows and y3 to the equality, like the book', () => {
    const setup = phase1Setup(ex53);
    expect(setup.flippedRows).toEqual([1, 2]);
    expect(setup.artificialRows).toEqual([1, 2, 3]);
  });

  it('is infeasible: Phase I ends with a positive x0', () => {
    // x1 >= 9/7 from row 3 forces x2 > 2.2 from row 2, which breaks 2x1 + 3x2 <= 4.
    const result = solveTwoPhase(ex53);
    expect(result.status).toBe('infeasible');
    const final = result.phase1.final;
    expect(final.rows[0][rhsIndex(final)].isPositive()).toBe(true);
  });
});

describe('Phase II setup (Example 5.6)', () => {
  // A finished Phase I tableau whose constraint rows match the book's (5.42), plus a y1 column to delete.
  const phase1Final = makeTableau(['x0', 'x1', 'x2', 'x3', 'x4', 'x5', 'y1'], [
    [1, 0, 0, 0, 0, 0, -1, 0],
    [0, 0, -18, -4, 1, 0, 2, 0],
    [0, 1, 8, 1, 0, 0, 3, '11/2'],
    [0, 0, 2, '1/2', 0, 1, -1, 0],
  ]);
  const p2 = phase2Setup(phase1Final, [4, -2, 1, 2, 0].map(frac));

  it('deletes the y column and puts x0 - c·x = 0 in row 0, giving (5.42)', () => {
    expect(p2.beforeRow0Fix.columns).toEqual(['x0', 'x1', 'x2', 'x3', 'x4', 'x5']);
    expect(show(p2.beforeRow0Fix)).toEqual([
      ['1', '-4', '2', '-1', '-2', '0', '0'],
      ['0', '0', '-18', '-4', '1', '0', '0'],
      ['0', '1', '8', '1', '0', '0', '5.5'],
      ['0', '0', '2', '0.5', '0', '1', '0'],
    ]);
  });

  it('adds 2 × row 1 and 4 × row 2 to row 0, giving (5.43)', () => {
    expect(p2.rowMultipliers.map(String)).toEqual(['0', '2', '4', '0']);
    expect(show(p2.tableau)[0]).toEqual(['1', '0', '-2', '-5', '0', '0', '22']);
  });
});

describe('full two-phase solves (worked by hand)', () => {
  it('min x1 + x2 with x1 + 2x2 >= 4, 3x1 + x2 >= 6: optimum 14/5 at (8/5, 6/5)', () => {
    const lp = makeLP([1, 1], [
      [[1, 2], '>=', 4],
      [[3, 1], '>=', 6],
    ]);
    const result = solveTwoPhase(lp);
    expect(result.status).toBe('optimal');
    if (result.status !== 'optimal') return;
    const final = result.phase2.final;
    expect(final.rows[0][rhsIndex(final)].toString()).toBe('2.8');
    expect(originalValues(final, 2).map(String)).toEqual(['1.6', '1.2']);
  });

  it('x1 + x2 <= 1 and x1 + x2 >= 3 is infeasible', () => {
    const lp = makeLP([1, 1], [
      [[1, 1], '<=', 1],
      [[1, 1], '>=', 3],
    ]);
    expect(solveTwoPhase(lp).status).toBe('infeasible');
  });

  it('min -x1 with x1 - x2 >= 1 is unbounded', () => {
    const lp = makeLP([-1, 0], [[[1, -1], '>=', 1]]);
    expect(solveTwoPhase(lp).status).toBe('unbounded');
  });

  it('an equality constraint: min 2x1 + 3x2 with x1 + x2 = 5, x1 <= 3 gives 12 at (3, 2)', () => {
    const lp = makeLP([2, 3], [
      [[1, 1], '=', 5],
      [[1, 0], '<=', 3],
    ]);
    const result = solveTwoPhase(lp);
    expect(result.status).toBe('optimal');
    if (result.status !== 'optimal') return;
    const final = result.phase2.final;
    expect(final.rows[0][rhsIndex(final)].toString()).toBe('12');
    expect(originalValues(final, 2).map(String)).toEqual(['3', '2']);
  });
});
