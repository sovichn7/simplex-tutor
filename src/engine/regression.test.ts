// A small regression suite of edge cases (IDs from the review's table "Minimum mathematical regression suite").
// Each problem is worked start to finish with the app's own answers, the way a student would.

import { describe, it, expect } from 'vitest';
import { checkCustomProblem, readCustomProblem } from './custom';
import { chooseView, isOptimalCorner, simplexPath } from './geometry';
import { formatLP, makeLP, type LinearProgram } from './problem';
import { basicSolution, ratios } from './tableau';
import {
  answerFor,
  startTutor,
  startTwoPhaseTutor,
  submitEntering,
  submitGrid,
  submitLeaving,
  submitPhase1End,
  submitRatios,
  submitRows,
  type TutorState,
} from './tutor';
import { frac } from './fraction';

/** Work the problem with the app's own answers. Also returns every ratio test seen on the way. */
function work(lp: LinearProgram) {
  const check = checkCustomProblem(lp);
  if (!check.ok) throw new Error(check.message);
  let s: TutorState = check.kind === 'standard' ? startTutor(lp) : startTwoPhaseTutor(lp);
  const ratioTests: string[][] = [];
  for (let n = 0; n < 100 && s.step.kind !== 'done'; n++) {
    if (s.step.kind === 'ratios') ratioTests.push(ratios(s.tableau, s.step.col).map((r) => String(r.ratio)));
    const a = answerFor(s);
    const r =
      a.kind === 'grid' ? submitGrid(s, a.entries)
      : a.kind === 'rows' ? submitRows(s, a.rows)
      : a.kind === 'entering' ? submitEntering(s, a.choice)
      : a.kind === 'ratios' ? submitRatios(s, a.entries)
      : a.kind === 'leaving' ? submitLeaving(s, a.choice)
      : a.kind === 'phase1-end' ? submitPhase1End(s, a.choice)
      : null;
    if (!r?.check.correct) throw new Error(`answer rejected at ${s.step.kind}`);
    s = r.next;
  }
  const path = simplexPath(s.history).map((p) => `(${p.x}, ${p.y})`);
  return { kind: check.kind, s, path, ratioTests, x0: s.tableau.rows[0].at(-1)!.toString() };
}

const basisNames = (s: TutorState, k = 0) => basicSolution(s.history[k].tableau).map((v) => v.name);

describe('regression suite', () => {
  it('M01: min 0 with x1 + x2 <= 1 starts from the slack basis at (0, 0)', () => {
    const r = work(makeLP([0, 0], [[[1, 1], '<=', 1]]));
    expect(basisNames(r.s)).toEqual(['x0', 'x3']);
    expect(r.path).toEqual(['(0, 0)']);
    expect(r.s.step).toEqual({ kind: 'done', outcome: 'optimal' });
  });

  it('M02: duplicate equalities are turned away (a y stays basic, which the course method does not cover)', () => {
    const r = checkCustomProblem(makeLP([1, 1], [[[1, 1], '=', 1], [[1, 1], '=', 1]]));
    expect(r.ok).toBe(false);
  });

  it("M03: Beale's cycling example is turned away (the largest-entry rule loops on it)", () => {
    const lp = makeLP(['-3/4', 20, '-1/2', 6], [
      [['1/4', -8, -1, 9], '<=', 0],
      [['1/2', -12, '-1/2', 3], '<=', 0],
      [[0, 0, 1, 0], '<=', 1],
    ]);
    const r = checkCustomProblem(lp);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/loop/);
  });

  it('G01: tiny bounds (x1, x2 <= 0.00001) give positive axis sizes', () => {
    const lp = makeLP([1, 1], [[[1, 0], '<=', '0.00001'], [[0, 1], '<=', '0.00001']]);
    const view = chooseView(lp);
    expect(view.xMax.isPositive()).toBe(true);
    expect(view.yMax.isPositive()).toBe(true);
    expect(view.xMax.compare(frac('0.00001'))).toBeGreaterThan(0);
  });

  it('G02: min x1 + x2 with x1 + x2 >= 1: Phase II starts optimal with zero pivots, x0 = 1', () => {
    const r = work(makeLP([1, 1], [[[1, 1], '>=', 1]]));
    expect(r.kind).toBe('two-phase');
    expect(r.s.history.map((h) => h.label)).toContain('Phase II starting tableau');
    expect(r.s.history.at(-1)!.label).toBe('Phase II starting tableau'); // no Phase II pivots
    expect(r.s.step).toEqual({ kind: 'done', outcome: 'optimal' });
    expect(r.x0).toBe('1');
  });

  it('M04: x1 >= 2 and x1 <= 1 is infeasible, with a positive Phase I optimum', () => {
    const r = work(makeLP([1, 1], [[[1, 0], '>=', 2], [[1, 0], '<=', 1]]));
    expect(r.s.step).toEqual({ kind: 'done', outcome: 'infeasible' });
    expect(frac(r.x0).isPositive()).toBe(true);
  });

  it('M05: max x1 with x2 <= 1 is unbounded, starting from the slack basis at (0, 0)', () => {
    const r = work(makeLP([1, 0], [[[0, 1], '<=', 1]], 'max'));
    expect(basisNames(r.s)).toEqual(['x0', 'x3']);
    expect(r.path).toEqual(['(0, 0)']);
    expect(r.s.step).toMatchObject({ kind: 'done', outcome: 'unbounded' });
  });

  it('M06: max x1 + x2 with x1 + x2 <= 1 is optimal at x0 = 1, and both ends of the edge are optimal', () => {
    const lp = makeLP([1, 1], [[[1, 1], '<=', 1]], 'max');
    const r = work(lp);
    expect(r.x0).toBe('1');
    expect(isOptimalCorner(lp, { x: frac(1), y: frac(0) })).toBe(true);
    expect(isOptimalCorner(lp, { x: frac(0), y: frac(1) })).toBe(true);
  });

  it('M07: max x1 + x2 with x1 <= 0, x2 <= 1 takes a zero-ratio pivot and ends at x0 = 1', () => {
    const r = work(makeLP([1, 1], [[[1, 0], '<=', 0], [[0, 1], '<=', 1]], 'max'));
    expect(r.ratioTests.some((t) => t.includes('0'))).toBe(true);
    expect(r.s.step).toEqual({ kind: 'done', outcome: 'optimal' });
    expect(r.x0).toBe('1');
  });

  it('M08: integer, decimal, and fraction forms give the same problem and the same path', () => {
    const forms = [
      ['1', '1', '1', '2'],
      ['1.0', '1.00', '1/1', '2.0'],
      ['2/2', '3/3', '4/4', '10/5'],
    ];
    const results = forms.map(([c1, c2, a, b]) => {
      const read = readCustomProblem({
        goal: 'max',
        objective: [c1, c2],
        constraints: [{ coefficients: [a, '1'], sense: '<=', rhs: b }],
      });
      if (!read.ok) throw new Error(read.messages.join(' '));
      const r = work(read.lp);
      return { lp: formatLP(read.lp), path: r.path, x0: r.x0 };
    });
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });
});
