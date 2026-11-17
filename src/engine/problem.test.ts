import { describe, it, expect } from 'vitest';
import { frac } from './fraction';
import { addSlacks, formatLinear, formatLP, initialTableau, makeLP, needsTwoPhase } from './problem';
import { solve, basicColumns, type Tableau } from './tableau';

const show = (t: Tableau) => t.rows.map((r) => r.map((v) => v.toString()));
const showRows = (rows: readonly (readonly { toString(): string }[])[]) =>
  rows.map((r) => r.map((v) => v.toString()));

// Example 5.2 as students first see it, with <= constraints.
const ex52 = makeLP(
  [25, -40],
  [
    [[3, 1], '<=', 200],
    [[-2, 5], '<=', 500],
    [[-4, 2], '<=', 100],
  ],
);

describe('initialTableau (Example 5.2)', () => {
  it('adds slacks x3, x4, x5 and builds the textbook tableau (5.13)', () => {
    const t = initialTableau(ex52);
    expect(t.columns).toEqual(['x0', 'x1', 'x2', 'x3', 'x4', 'x5']);
    expect(show(t)).toEqual([
      ['1', '-25', '40', '0', '0', '0', '0'],
      ['0', '3', '1', '1', '0', '0', '200'],
      ['0', '-2', '5', '0', '1', '0', '500'],
      ['0', '-4', '2', '0', '0', '1', '100'],
    ]);
  });

  it('starts with the slacks basic', () => {
    expect(basicColumns(initialTableau(ex52))).toEqual([0, 3, 4, 5]);
  });

  it('solves to the textbook optimum, -3650', () => {
    const result = solve(initialTableau(ex52));
    expect(result.status).toBe('optimal');
    expect(result.final.rows[0][6].equals(frac(-3650))).toBe(true);
  });

  it('refuses problems that need two phases', () => {
    const lp = makeLP([1, 1], [[[1, 1], '>=', 2]]);
    expect(() => initialTableau(lp)).toThrow(/two-phase/);
  });
});

describe('addSlacks', () => {
  it('Example 5.3: slacks x3, x4, x5 for the inequalities, none for the equality', () => {
    const lp = makeLP(
      [0, 0],
      [
        [[2, 3], '<=', 4],
        [[4, -5], '<=', -6],
        [[-7, 8], '<=', -9],
        [[10, 11], '=', 12],
      ],
    );
    const eq = addSlacks(lp);
    expect(eq.variables).toEqual(['x1', 'x2', 'x3', 'x4', 'x5']);
    expect(showRows(eq.A)).toEqual([
      ['2', '3', '1', '0', '0'],
      ['4', '-5', '0', '1', '0'],
      ['-7', '8', '0', '0', '1'],
      ['10', '11', '0', '0', '0'],
    ]);
    expect(eq.b.map(String)).toEqual(['4', '-6', '-9', '12']);
    expect(eq.slackOf).toEqual([2, 3, 4, null]);
  });

  it('Example 5.4: +slack for <=, -slack for >=, numbered x4..x7 in constraint order', () => {
    const lp = makeLP(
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
    const eq = addSlacks(lp);
    expect(eq.variables).toEqual(['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7']);
    expect(showRows(eq.A).map((r) => r.slice(3))).toEqual([
      ['0', '0', '0', '0'],
      ['-1', '0', '0', '0'],
      ['0', '1', '0', '0'],
      ['0', '0', '1', '0'],
      ['0', '0', '0', '-1'],
      ['0', '0', '0', '0'],
    ]);
    expect(eq.slackOf).toEqual([null, 3, 4, 5, 6, null]);
  });

  it('pads the objective with zeros for the slacks', () => {
    expect(addSlacks(ex52).objective.map(String)).toEqual(['25', '-40', '0', '0', '0']);
  });
});

describe('needsTwoPhase', () => {
  it('is false for <= constraints with nonnegative right-hand sides', () => {
    expect(needsTwoPhase(ex52)).toBe(false);
  });
  it.each([
    ['a >= constraint', makeLP([1], [[[1], '>=', 1]])],
    ['a >= constraint with RHS 0', makeLP([1], [[[1], '>=', 0]])],
    ['an = constraint', makeLP([1], [[[1], '=', 1]])],
    ['a <= constraint with a negative RHS', makeLP([1], [[[1], '<=', -1]])],
  ])('is true for %s', (_, lp) => {
    expect(needsTwoPhase(lp)).toBe(true);
  });

  it('is false for a >= constraint with a negative RHS (after flipping, its slack is +1)', () => {
    expect(needsTwoPhase(makeLP([1], [[[-1], '>=', -5]]))).toBe(false);
  });
});

describe('initialTableau with a flipped row', () => {
  it('-x1 + x2 >= -5 becomes x1 - x2 + x3 = 5, with x3 basic', () => {
    const lp = makeLP([-1, 0], [[[-1, 1], '>=', -5]]);
    const t = initialTableau(lp);
    expect(show(t)).toEqual([
      ['1', '1', '0', '0', '0'],
      ['0', '1', '-1', '1', '5'],
    ]);
    expect(basicColumns(t)).toEqual([0, 3]);
  });
});

describe('formatting', () => {
  it('writes expressions like the textbook', () => {
    const names = ['x1', 'x2', 'x3', 'x4', 'x5'];
    expect(formatLinear([3, 1, 1, 0, 0].map(frac), names)).toBe('3x1 + x2 + x3');
    expect(formatLinear([-2, 5, 0, 1, 0].map(frac), names)).toBe('-2x1 + 5x2 + x4');
    expect(formatLinear(['0', '0', '0', '1', '-0.5'].map(frac), names)).toBe('x4 - 0.5x5');
    expect(formatLinear(['2/3', '-1', '0', '0', '0'].map(frac), names)).toBe('(2/3)x1 - x2');
    expect(formatLinear([0, 0, 0, 0, 0].map(frac), names)).toBe('0');
  });

  it('writes the whole problem', () => {
    expect(formatLP(ex52)).toEqual([
      'min 25x1 - 40x2',
      '3x1 + x2 <= 200',
      '-2x1 + 5x2 <= 500',
      '-4x1 + 2x2 <= 100',
    ]);
  });

  it('rejects constraints with the wrong number of coefficients', () => {
    expect(() => makeLP([1, 2], [[[1], '<=', 3]])).toThrow();
  });
});
