import { describe, it, expect } from 'vitest';
import { checkCustomProblem, decodeLP, encodeLP, readCustomProblem, toCustomInput, type CustomInput } from './custom';
import { formatLP, makeLP } from './problem';

// Textbook Example 5.2, as a student would type it.
const ex52Input: CustomInput = {
  objective: ['25', '-40'],
  constraints: [
    { coefficients: ['3', '1'], sense: '<=', rhs: '200' },
    { coefficients: ['-2', '5'], sense: '<=', rhs: '500' },
    { coefficients: ['-4', '2'], sense: '<=', rhs: '100' },
  ],
};

describe('readCustomProblem', () => {
  it('reads Example 5.2', () => {
    const r = readCustomProblem(ex52Input);
    if (!r.ok) throw new Error(r.messages.join(' '));
    expect(formatLP(r.lp)).toEqual(['min 25x1 - 40x2', '3x1 + x2 <= 200', '-2x1 + 5x2 <= 500', '-4x1 + 2x2 <= 100']);
  });

  it('treats blank boxes as 0 and accepts decimals and fractions', () => {
    const r = readCustomProblem({
      objective: ['-1', ''],
      constraints: [{ coefficients: ['0.5', '2/3'], sense: '>=', rhs: '' }],
    });
    if (!r.ok) throw new Error(r.messages.join(' '));
    expect(formatLP(r.lp)).toEqual(['min -x1', '0.5x1 + (2/3)x2 >= 0']);
  });

  it('says which box is not a number', () => {
    const r = readCustomProblem({
      objective: ['1', 'abc'],
      constraints: [{ coefficients: ['1', '1'], sense: '<=', rhs: '4x' }],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.messages).toEqual([
      'Objective, x2: "abc" isn\'t a number. Use a form like 3, -0.5, or 2/3.',
      'Constraint 1, right-hand side: "4x" isn\'t a number. Use a form like 3, -0.5, or 2/3.',
    ]);
  });

  it('turns away a constraint with no variables', () => {
    const r = readCustomProblem({
      objective: ['1', '1'],
      constraints: [{ coefficients: ['0', ''], sense: '<=', rhs: '5' }],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.messages[0]).toMatch(/Constraint 1 has no variables/);
  });

  it('limits the size', () => {
    const r = readCustomProblem({ objective: ['1', '1'], constraints: [] });
    expect(r.ok).toBe(false);
  });
});

describe('checkCustomProblem', () => {
  it('calls Example 5.2 a regular problem', () => {
    const r = readCustomProblem(ex52Input);
    if (!r.ok) throw new Error();
    expect(checkCustomProblem(r.lp)).toEqual({ ok: true, kind: 'standard' });
  });

  it('calls a problem with >= or = a two-phase problem', () => {
    const lp = makeLP([2, 1], [
      [[1, 1], '>=', 4],
      [[1, 0], '<=', 6],
    ]);
    expect(checkCustomProblem(lp)).toEqual({ ok: true, kind: 'two-phase' });
  });

  it('accepts unbounded and infeasible problems (students practice those too)', () => {
    expect(checkCustomProblem(makeLP([0, -1], [[[1, -1], '<=', 1]]))).toEqual({ ok: true, kind: 'standard' });
    expect(
      checkCustomProblem(
        makeLP([1, 1], [
          [[1, 1], '>=', 5],
          [[1, 1], '<=', 2],
        ]),
      ),
    ).toEqual({ ok: true, kind: 'two-phase' });
  });

  it('turns away a problem where a y stays basic at the end of Phase I', () => {
    // Both rows say x1 + x2 = 2, so one y can't leave the basis.
    const lp = makeLP([1, 1], [
      [[1, 1], '=', 2],
      [[1, 1], '=', 2],
    ]);
    const r = checkCustomProblem(lp);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/temporary variable y is still in the basis/);
  });

  it('turns away a problem where simplex loops (Beale\'s cycling example)', () => {
    // min -3/4 x4 + 20 x5 - 1/2 x6 + 6 x7, the classic problem where the largest-entry rule cycles.
    const lp = makeLP(['-3/4', 20, '-1/2', 6], [
      [['1/4', -8, -1, 9], '<=', 0],
      [['1/2', -12, '-1/2', 3], '<=', 0],
      [[0, 0, 1, 0], '<=', 1],
    ]);
    const r = checkCustomProblem(lp);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/loop/);
  });
});

describe('encodeLP / decodeLP', () => {
  const lp = makeLP(['2/3', -1], [
    [[3, '0.5'], '<=', 200],
    [[-2, 5], '>=', -500],
    [[1, 1], '=', '11/2'],
  ]);

  it('writes a short text form', () => {
    expect(encodeLP(lp)).toBe('2/3,-1;3,0.5<=200;-2,5>=-500;1,1=5.5');
  });

  it('reads it back to the same problem', () => {
    const back = decodeLP(encodeLP(lp));
    expect(back && formatLP(back)).toEqual(formatLP(lp));
  });

  it('rejects text that is not a problem', () => {
    for (const bad of ['', '1,2', '1,2;3<=4', '1,2;3,4<5', 'a,b;1,1<=2', '1,2;3,4<=', 'max:1,1;0,0<=1']) {
      expect(decodeLP(bad)).toBeNull();
    }
  });

  it('toCustomInput fills the editor boxes', () => {
    expect(toCustomInput(lp).constraints[1]).toEqual({ coefficients: ['-2', '5'], sense: '>=', rhs: '-500' });
  });
});
