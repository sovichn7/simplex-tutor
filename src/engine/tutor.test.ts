import { describe, it, expect } from 'vitest';
import { makeLP } from './problem';
import { generateProblem } from './generator';
import {
  answerFor,
  instructions,
  startTutor,
  startTwoPhaseTutor,
  submitEntering,
  submitGrid,
  submitLeaving,
  submitPhase1End,
  submitPivot,
  submitRatios,
  submitRows,
  submitSetup,
  tableauAsText,
  type TutorState,
} from './tutor';

const ex52 = makeLP([25, -40], [
  [[3, 1], '<=', 200],
  [[-2, 5], '<=', 500],
  [[-4, 2], '<=', 100],
]);

describe('working Example 5.2 step by step', () => {
  it('goes setup -> entering -> ratios -> leaving -> pivot, twice, then optimal', () => {
    let s = startTutor(ex52);
    expect(s.step.kind).toBe('setup');

    s = submitSetup(s, [
      ['1', '-25', '40', '0', '0', '0', '0'],
      ['0', '3', '1', '1', '0', '0', '200'],
      ['0', '-2', '5', '0', '1', '0', '500'],
      ['0', '-4', '2', '0', '0', '1', '100'],
    ]).next;
    expect(s.step).toEqual({ kind: 'entering' });

    s = submitEntering(s, 2).next;
    expect(s.step).toEqual({ kind: 'ratios', col: 2 });
    s = submitRatios(s, ['200', '100', '50']).next;
    expect(s.step).toEqual({ kind: 'leaving', col: 2 });
    s = submitLeaving(s, 3).next;
    expect(s.step).toEqual({ kind: 'pivot', col: 2, row: 3 });
    s = submitPivot(s, [
      ['1', '55', '0', '0', '0', '-20', '-2000'],
      ['0', '5', '0', '1', '0', '-0.5', '150'],
      ['0', '8', '0', '0', '1', '-2.5', '250'],
      ['0', '-2', '1', '0', '0', '1/2', '50'],
    ]).next;
    expect(s.pivots).toBe(1);
    expect(s.history.at(-1)!.label).toBe('After pivot 1: x2 enters, x5 leaves');

    s = submitEntering(s, 1).next;
    s = submitRatios(s, ['30', '31.25', '-']).next;
    s = submitLeaving(s, 1).next;
    s = submitPivot(s, [
      ['1', '0', '0', '-11', '0', '-14.5', '-3650'],
      ['0', '1', '0', '0.2', '0', '-0.1', '30'],
      ['0', '0', '0', '-1.6', '1', '-1.7', '10'],
      ['0', '0', '1', '0.4', '0', '0.3', '110'],
    ]).next;
    expect(s.history.at(-1)!.label).toBe('After pivot 2: x1 enters, x3 leaves');

    s = submitEntering(s, 'optimal').next;
    expect(s.step).toEqual({ kind: 'done', outcome: 'optimal' });
    expect(instructions(s).title).toBe('Optimal!');
  });

  it('stays on the same step after a wrong answer, with feedback', () => {
    const s = startTutor(ex52);
    const wrong = tableauAsText(s.tableau);
    wrong[0][1] = '25';
    const { check, next } = submitSetup(s, wrong);
    expect(check.correct).toBe(false);
    expect(next).toBe(s);

    const atEntering = submitSetup(s, tableauAsText(s.tableau)).next;
    const r = submitEntering(atEntering, 1);
    expect(r.check.correct).toBe(false);
    expect(r.next).toBe(atEntering);
  });

  it('refuses a submission for the wrong step', () => {
    expect(() => submitEntering(startTutor(ex52), 2)).toThrow();
  });
});

/** Answer every step with answerFor until done. Returns the final state. */
function autoSolve(s: TutorState, maxSteps = 200): TutorState {
  for (let n = 0; n < maxSteps; n++) {
    const a = answerFor(s);
    let r: { check: { correct: boolean }; next: TutorState };
    switch (a.kind) {
      case 'none':
        return s;
      case 'grid':
        r = submitGrid(s, a.entries);
        break;
      case 'rows':
        r = submitRows(s, a.rows);
        break;
      case 'phase1-end':
        r = submitPhase1End(s, a.choice);
        break;
      case 'entering':
        r = submitEntering(s, a.choice);
        break;
      case 'ratios':
        r = submitRatios(s, a.entries);
        break;
      case 'leaving':
        r = submitLeaving(s, a.choice);
        break;
    }
    expect(r.check.correct).toBe(true);
    s = r.next;
  }
  throw new Error('did not finish');
}

describe('the "show answer" answers are always accepted', () => {
  it('Example 5.2 reaches optimal in 2 pivots', () => {
    const s = autoSolve(startTutor(ex52));
    expect(s.step).toEqual({ kind: 'done', outcome: 'optimal' });
    expect(s.pivots).toBe(2);
  });

  it.each(Array.from({ length: 20 }, (_, i) => i + 1))('generated problem, seed %i', (seed) => {
    const p = generateProblem({ variables: 3 }, seed);
    if (p.kind !== 'standard') throw new Error('expected a standard problem');
    const s = autoSolve(startTutor(p.lp));
    expect(s.step.kind).toBe('done');
    expect(s.pivots).toBe(p.result.steps.length);
  });

  it('an unbounded problem ends at "unbounded"', () => {
    const p = generateProblem({ outcome: 'unbounded', minPivots: 1 }, 5);
    const s = autoSolve(startTutor(p.lp));
    expect(s.step).toMatchObject({ kind: 'done', outcome: 'unbounded' });
    expect(instructions(s).title).toBe('Unbounded!');
  });
});

describe('two-phase flow, worked by hand', () => {
  // min x1 + x2 with x1 + 2x2 >= 4 and 3x1 + x2 >= 6. Optimum 2.8 at (1.6, 1.2).
  const lp = makeLP([1, 1], [
    [[1, 2], '>=', 4],
    [[3, 1], '>=', 6],
  ]);

  it('walks every setup step in the textbook order', () => {
    let s = startTwoPhaseTutor(lp);
    expect(s.step.kind).toBe('slacks');

    // Step 1: slacks (-x3, -x4 for the >= rows)
    const wrongSlack = submitGrid(s, [
      ['1', '2', '1', '0', '4'],
      ['3', '1', '0', '-1', '6'],
    ]);
    expect(wrongSlack.check.correct).toBe(false);
    expect(wrongSlack.check.messages[0]).toBe('Row 1: check the sign in the x3 column.');
    s = submitGrid(s, [
      ['1', '2', '-1', '0', '4'],
      ['3', '1', '0', '-1', '6'],
    ]).next;
    expect(s.step.kind).toBe('flip');

    // Step 2: no negative right-hand sides
    const wrongFlip = submitRows(s, [0]);
    expect(wrongFlip.check.correct).toBe(false);
    expect(wrongFlip.check.messages[0]).toContain("isn't negative");
    s = submitRows(s, []).next;
    expect(s.step.kind).toBe('artificials');

    // Step 3: both rows have slack -1, so both need a y
    const missing = submitRows(s, [0]);
    expect(missing.check.messages[0]).toContain('Row 2');
    expect(missing.check.messages[0]).toContain('-1');
    s = submitRows(s, [0, 1]).next;
    expect(s.step.kind).toBe('phase1-tableau');

    // Step 4: Phase I tableau, wrong sign on the y's in row 0 gets the Phase I note
    const wrongRow0 = submitGrid(s, [
      ['1', '0', '0', '0', '0', '1', '1', '0'],
      ['0', '1', '2', '-1', '0', '1', '0', '4'],
      ['0', '3', '1', '0', '-1', '0', '1', '6'],
    ]);
    expect(wrongRow0.check.messages[0]).toContain('each y has entry -1');
    s = submitGrid(s, [
      ['1', '0', '0', '0', '0', '-1', '-1', '0'],
      ['0', '1', '2', '-1', '0', '1', '0', '4'],
      ['0', '3', '1', '0', '-1', '0', '1', '6'],
    ]).next;
    expect(s.step.kind).toBe('phase1-row0');

    // Step 5: add both y rows to row 0
    s = submitGrid(s, [['1', '4', '3', '-1', '-1', '0', '0', '10']]).next;
    expect(s.step.kind).toBe('entering');
    expect(s.twoPhase!.phase).toBe(1);
    expect(instructions(s).title).toBe('Phase I: Choose the entering variable');

    // Phase I pivots, then Phase II
    s = autoSolveUntil(s, 'phase1-end');
    expect(submitPhase1End(s, 'infeasible').check.correct).toBe(false);
    s = submitPhase1End(s, 'feasible').next;
    expect(s.step.kind).toBe('phase2-row0');
    expect(s.history.at(-1)!.label).toMatch(/^Phase I, after pivot \d+: /);

    s = autoSolve(s);
    expect(s.step).toEqual({ kind: 'done', outcome: 'optimal' });
    expect(s.twoPhase!.phase).toBe(2);
    expect(s.tableau.rows[0].at(-1)!.toString()).toBe('2.8');
    expect(s.history.map((h) => h.label)).toContain('Phase II starting tableau');
  });
});

/** Like autoSolve, but stops when the given step is reached. */
function autoSolveUntil(s: TutorState, kind: TutorState['step']['kind']): TutorState {
  for (let n = 0; n < 200 && s.step.kind !== kind; n++) {
    const a = answerFor(s);
    if (a.kind === 'grid') s = submitGrid(s, a.entries).next;
    else if (a.kind === 'entering') s = submitEntering(s, a.choice).next;
    else if (a.kind === 'ratios') s = submitRatios(s, a.entries).next;
    else if (a.kind === 'leaving') s = submitLeaving(s, a.choice).next;
    else if (a.kind === 'rows') s = submitRows(s, a.rows).next;
    else if (a.kind === 'phase1-end') s = submitPhase1End(s, a.choice).next;
    else break;
  }
  expect(s.step.kind).toBe(kind);
  return s;
}

describe('two-phase "show answer" answers are always accepted', () => {
  it.each(Array.from({ length: 20 }, (_, i) => i + 1))('generated optimal problem, seed %i', (seed) => {
    const p = generateProblem({ kind: 'two-phase', constraints: 3 }, seed);
    if (p.kind !== 'two-phase' || p.result.status !== 'optimal') throw new Error('expected optimal two-phase');
    const s = autoSolve(startTwoPhaseTutor(p.lp));
    expect(s.step).toEqual({ kind: 'done', outcome: 'optimal' });
    expect(s.pivots).toBe(p.result.phase1.steps.length + p.result.phase2.steps.length);
    expect(s.tableau.rows[0].at(-1)!.equals(p.result.phase2.final.rows[0].at(-1)!)).toBe(true);
  });

  it.each([1, 2, 3, 4, 5])('generated infeasible problem, seed %i', (seed) => {
    const p = generateProblem({ kind: 'two-phase', outcome: 'infeasible', minPivots: 1, maxPivots: 4 }, seed);
    const s = autoSolve(startTwoPhaseTutor(p.lp));
    expect(s.step).toEqual({ kind: 'done', outcome: 'infeasible' });
    expect(instructions(s).title).toBe('Infeasible!');
  });

  it('textbook Example 5.3 ends infeasible', () => {
    const ex53 = makeLP([0, 0], [
      [[2, 3], '<=', 4],
      [[4, -5], '<=', -6],
      [[-7, 8], '<=', -9],
      [[10, 11], '=', 12],
    ]);
    expect(autoSolve(startTwoPhaseTutor(ex53)).step).toEqual({ kind: 'done', outcome: 'infeasible' });
  });
});

describe('setup instructions', () => {
  it('mention multiplying by -1 only when a right-hand side is negative', () => {
    expect(instructions(startTutor(ex52)).text).not.toMatch(/-1/);
    // x1 + x2 >= -3 is fine without two phases: after multiplying by -1 its slack is +1.
    const lp = makeLP([-1, -1], [
      [[1, 1], '>=', -3],
      [[1, 0], '<=', 2],
    ]);
    expect(instructions(startTutor(lp)).text).toMatch(/multiply that row by -1/);
  });
});
