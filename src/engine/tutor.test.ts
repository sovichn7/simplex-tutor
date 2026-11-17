import { describe, it, expect } from 'vitest';
import { makeLP } from './problem';
import { generateProblem } from './generator';
import {
  answerFor,
  instructions,
  startTutor,
  submitEntering,
  submitLeaving,
  submitPivot,
  submitRatios,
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
function autoSolve(s: TutorState, maxSteps = 100): TutorState {
  for (let n = 0; n < maxSteps; n++) {
    const a = answerFor(s);
    let r: { check: { correct: boolean }; next: TutorState };
    switch (a.kind) {
      case 'none':
        return s;
      case 'grid':
        r = s.step.kind === 'setup' ? submitSetup(s, a.entries) : submitPivot(s, a.entries);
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
