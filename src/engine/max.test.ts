// Max problems, solved directly: row 0 is still x0 - cx = 0, the entering variable is the most negative
// row-0 entry, and the tableau is optimal when no row-0 entry is negative.

import { describe, it, expect } from 'vitest';
import { checkEntering } from './checker';
import { decodeLP, encodeLP, readCustomProblem, toCustomInput } from './custom';
import { asMax, generateProblem } from './generator';
import { formatLP, initialTableau, makeLP } from './problem';
import { chooseEntering, makeTableau, pivot, solve, type Tableau } from './tableau';
import { answerFor, instructions, startTutor, startTwoPhaseTutor, submitEntering, submitGrid, submitLeaving, submitPhase1End, submitRatios, submitRows, type TutorState } from './tutor';
import { originalValues, solveTwoPhase } from './twoPhase';

const show = (t: Tableau) => t.rows.map((r) => r.map((v) => v.toString()));

// Example 5.2 written as a max problem: max -25x1 + 40x2 has the same answer, with x0 = 3650.
const ex52max = makeLP(
  [-25, 40],
  [
    [[3, 1], '<=', 200],
    [[-2, 5], '<=', 500],
    [[-4, 2], '<=', 100],
  ],
  'max',
);

/** Work every step with the app's own answers. */
function autoSolve(start: TutorState): TutorState {
  let s = start;
  for (let n = 0; n < 100 && s.step.kind !== 'done'; n++) {
    const a = answerFor(s);
    const r =
      a.kind === 'grid' ? submitGrid(s, a.entries)
      : a.kind === 'rows' ? submitRows(s, a.rows)
      : a.kind === 'entering' ? submitEntering(s, a.choice)
      : a.kind === 'ratios' ? submitRatios(s, a.entries)
      : a.kind === 'leaving' ? submitLeaving(s, a.choice)
      : a.kind === 'phase1-end' ? submitPhase1End(s, a.choice)
      : null;
    if (!r || !r.check.correct) throw new Error(`answer rejected at ${s.step.kind}`);
    s = r.next;
  }
  return s;
}

describe('max problems: the entering rule', () => {
  const t = makeTableau(['x0', 'x1', 'x2', 'x3'], [
    [1, -3, 2, -5, 0],
    [0, 1, 1, 1, 4],
  ], 'max');

  it('picks the most negative row-0 entry', () => {
    expect(chooseEntering(t)).toBe(3);
  });

  it('breaks ties by the lowest index (Bland)', () => {
    const tie = makeTableau(['x0', 'x1', 'x2'], [[1, -4, -4, 0], [0, 1, 1, 4]], 'max');
    expect(chooseEntering(tie)).toBe(1);
  });

  it('is optimal when no row-0 entry is negative', () => {
    expect(chooseEntering(makeTableau(['x0', 'x1', 'x2'], [[1, 0, 3, 7], [0, 1, 1, 4]], 'max'))).toBeNull();
  });

  it('a pivot keeps the tableau a max tableau', () => {
    expect(pivot(t, 1, 3).goal).toBe('max');
  });
});

describe('Example 5.2 as a max problem', () => {
  it('writes "max" in the problem', () => {
    expect(formatLP(ex52max)[0]).toBe('max -25x1 + 40x2');
  });

  it('has row 0 = 1, 25, -40, 0, 0, 0 | 0 (still x0 - cx = 0)', () => {
    expect(show(initialTableau(ex52max))[0]).toEqual(['1', '25', '-40', '0', '0', '0', '0']);
  });

  it('pivots like the min version (x2 then x1 enters) and ends at x0 = 3650', () => {
    const r = solve(initialTableau(ex52max));
    expect(r.status).toBe('optimal');
    expect(r.steps.map((s) => [s.entering, s.leaving])).toEqual([
      [2, 3],
      [1, 1],
    ]);
    expect(show(r.final)[0]).toEqual(['1', '0', '0', '11', '0', '14.5', '3650']);
  });

  it('the tutor works it start to finish', () => {
    const s = autoSolve(startTutor(ex52max));
    expect(s.step).toEqual({ kind: 'done', outcome: 'optimal' });
    expect(instructions(s).text).toMatch(/No row-0 entry is negative/);
  });
});

describe('max feedback', () => {
  const t = initialTableau(ex52max); // row 0: 1, 25, -40, 0, 0, 0

  it('explains the max rule', () => {
    expect(checkEntering(t, 2)).toEqual({ correct: true, message: 'Right: x2 has the most negative row-0 entry, -40.' });
    expect(checkEntering(t, 1).message).toBe("x1's row-0 entry is 25. In a max problem, only a negative entry raises x0.");
    expect(checkEntering(t, 'optimal').message).toBe(
      'Not optimal yet: row 0 still has a negative entry, so some variable can raise x0.',
    );
  });
});

describe('two-phase max', () => {
  // max x1 + 2x2 with x1 + x2 >= 2, x1 <= 4, x2 <= 3: optimal at (4, 3), x0 = 10.
  const lp = makeLP(
    [1, 2],
    [
      [[1, 1], '>=', 2],
      [[1, 0], '<=', 4],
      [[0, 1], '<=', 3],
    ],
    'max',
  );

  it('Phase I minimizes, Phase II maximizes', () => {
    const r = solveTwoPhase(lp);
    if (r.status !== 'optimal') throw new Error(r.status);
    expect(r.phase1Setup.tableau.goal).toBeUndefined();
    expect(r.phase2Setup.tableau.goal).toBe('max');
    expect(originalValues(r.phase2.final, 2).map(String)).toEqual(['4', '3']);
    expect(r.phase2.final.rows[0].at(-1)!.toString()).toBe('10');
  });

  it('the tutor works it start to finish', () => {
    const s = autoSolve(startTwoPhaseTutor(lp));
    expect(s.step).toEqual({ kind: 'done', outcome: 'optimal' });
  });
});

describe('generated max problems', () => {
  it('asMax flips the objective and keeps the constraints', () => {
    const m = asMax(makeLP([3, -2], [[[1, 1], '<=', 4]]));
    expect(formatLP(m)).toEqual(['max -3x1 + 2x2', 'x1 + x2 <= 4']);
  });

  it.each(Array.from({ length: 10 }, (_, i) => i + 1))('seed %i: same constraints and pivots as min', (seed) => {
    for (const kind of ['standard', 'two-phase'] as const) {
      const min = generateProblem({ kind }, seed);
      const max = generateProblem({ kind, goal: 'max' }, seed);
      expect(max.lp.goal).toBe('max');
      expect(formatLP(max.lp).slice(1)).toEqual(formatLP(min.lp).slice(1));
      expect(max.lp.objective.map(String)).toEqual(min.lp.objective.map((v) => v.neg().toString()));
      const s = autoSolve(kind === 'standard' ? startTutor(max.lp) : startTwoPhaseTutor(max.lp));
      expect(s.step.kind).toBe('done');
      expect(s.step).toEqual(autoSolve(kind === 'standard' ? startTutor(min.lp) : startTwoPhaseTutor(min.lp)).step);
    }
  });

  it('mix gives both min and max problems', () => {
    const goals = new Set(Array.from({ length: 20 }, (_, i) => generateProblem({ goal: 'mix' }, i + 1).lp.goal ?? 'min'));
    expect(goals).toEqual(new Set(['min', 'max']));
  });

  it('min problems are the same as before (problem numbers still match)', () => {
    expect(generateProblem({ goal: 'min' }, 7).lp).toEqual(generateProblem({}, 7).lp);
  });
});

describe('your own max problem', () => {
  it('reads max from the editor', () => {
    const r = readCustomProblem({
      goal: 'max',
      objective: ['3', '5'],
      constraints: [{ coefficients: ['1', '2'], sense: '<=', rhs: '8' }],
    });
    if (!r.ok) throw new Error(r.messages.join(' '));
    expect(formatLP(r.lp)[0]).toBe('max 3x1 + 5x2');
  });

  it('keeps max in the link', () => {
    expect(encodeLP(ex52max)).toBe('max:-25,40;3,1<=200;-2,5<=500;-4,2<=100');
    const back = decodeLP(encodeLP(ex52max));
    expect(back?.goal).toBe('max');
    expect(back && formatLP(back)).toEqual(formatLP(ex52max));
    expect(toCustomInput(ex52max).goal).toBe('max');
  });
});
