// The step-by-step flow of one practice problem (regular simplex, <= constraints).
// Pure functions, no React: each submit function checks the student's answer and returns the
// next state (unchanged if the answer is wrong). The UI just shows the state and calls these.
//
// Steps: setup (build the first tableau) -> entering -> ratios -> leaving -> pivot -> entering -> ...
//        -> done (optimal or unbounded)

import {
  checkEntering,
  checkLeaving,
  checkPivot,
  checkRatios,
  checkTableau,
  type ChoiceCheck,
  type RatioCheck,
  type TableauCheck,
} from './checker';
import { initialTableau, type LinearProgram } from './problem';
import {
  basicColumns,
  chooseEntering,
  chooseLeaving,
  pivot,
  ratios,
  type Tableau,
} from './tableau';

export type Step =
  | { kind: 'setup' }
  | { kind: 'entering' }
  | { kind: 'ratios'; col: number }
  | { kind: 'leaving'; col: number }
  | { kind: 'pivot'; col: number; row: number }
  | { kind: 'done'; outcome: 'optimal' | 'unbounded'; col?: number };

export interface HistoryEntry {
  label: string;
  tableau: Tableau;
}

export interface TutorState {
  readonly lp: LinearProgram;
  /** The current tableau. During setup, this is the answer the student is building. */
  readonly tableau: Tableau;
  readonly step: Step;
  /** Finished tableaus, oldest first. */
  readonly history: readonly HistoryEntry[];
  /** Number of pivots done so far. */
  readonly pivots: number;
}

export interface Submission<C> {
  check: C;
  next: TutorState;
}

export function startTutor(lp: LinearProgram): TutorState {
  return { lp, tableau: initialTableau(lp), step: { kind: 'setup' }, history: [], pivots: 0 };
}

function expectStep<K extends Step['kind']>(state: TutorState, kind: K): Extract<Step, { kind: K }> {
  if (state.step.kind !== kind) throw new Error(`Expected the ${kind} step, but the tutor is at ${state.step.kind}`);
  return state.step as Extract<Step, { kind: K }>;
}

export function submitSetup(state: TutorState, entries: string[][]): Submission<TableauCheck> {
  expectStep(state, 'setup');
  const check = checkTableau(entries, state.tableau);
  if (!check.correct) return { check, next: state };
  return {
    check,
    next: {
      ...state,
      step: { kind: 'entering' },
      history: [{ label: 'Initial tableau', tableau: state.tableau }],
    },
  };
}

export function submitEntering(state: TutorState, choice: number | 'optimal'): Submission<ChoiceCheck> {
  expectStep(state, 'entering');
  const check = checkEntering(state.tableau, choice);
  if (!check.correct) return { check, next: state };
  const step: Step =
    choice === 'optimal' ? { kind: 'done', outcome: 'optimal' } : { kind: 'ratios', col: choice };
  return { check, next: { ...state, step } };
}

export function submitRatios(state: TutorState, entries: string[]): Submission<RatioCheck> {
  const { col } = expectStep(state, 'ratios');
  const check = checkRatios(state.tableau, col, entries);
  if (!check.correct) return { check, next: state };
  return { check, next: { ...state, step: { kind: 'leaving', col } } };
}

export function submitLeaving(state: TutorState, choice: number | 'unbounded'): Submission<ChoiceCheck> {
  const { col } = expectStep(state, 'leaving');
  const check = checkLeaving(state.tableau, col, choice);
  if (!check.correct) return { check, next: state };
  const step: Step =
    choice === 'unbounded' ? { kind: 'done', outcome: 'unbounded', col } : { kind: 'pivot', col, row: choice };
  return { check, next: { ...state, step } };
}

export function submitPivot(state: TutorState, entries: string[][]): Submission<TableauCheck> {
  const { col, row } = expectStep(state, 'pivot');
  const check = checkPivot(state.tableau, row, col, entries);
  if (!check.correct) return { check, next: state };
  const t = state.tableau;
  const leavingCol = basicColumns(t)[row];
  const leavingName = leavingCol === null ? `row ${row}` : t.columns[leavingCol];
  const after = pivot(t, row, col);
  const pivots = state.pivots + 1;
  return {
    check,
    next: {
      ...state,
      tableau: after,
      pivots,
      step: { kind: 'entering' },
      history: [
        ...state.history,
        { label: `After pivot ${pivots}: ${t.columns[col]} enters, ${leavingName} leaves`, tableau: after },
      ],
    },
  };
}

// ---------- answers (for a "show answer" button) ----------

export const tableauAsText = (t: Tableau): string[][] => t.rows.map((r) => r.map((v) => v.toString()));

export type Answer =
  | { kind: 'grid'; entries: string[][] }
  | { kind: 'entering'; choice: number | 'optimal' }
  | { kind: 'ratios'; entries: string[] }
  | { kind: 'leaving'; choice: number | 'unbounded' }
  | { kind: 'none' };

/** The correct answer for the current step, in the same form the student submits it. */
export function answerFor(state: TutorState): Answer {
  const s = state.step;
  switch (s.kind) {
    case 'setup':
      return { kind: 'grid', entries: tableauAsText(state.tableau) };
    case 'entering':
      return { kind: 'entering', choice: chooseEntering(state.tableau) ?? 'optimal' };
    case 'ratios':
      return {
        kind: 'ratios',
        entries: ratios(state.tableau, s.col).map((r) => (r.ratio === null ? '-' : r.ratio.toString())),
      };
    case 'leaving':
      return { kind: 'leaving', choice: chooseLeaving(state.tableau, s.col) ?? 'unbounded' };
    case 'pivot':
      return { kind: 'grid', entries: tableauAsText(pivot(state.tableau, s.row, s.col)) };
    case 'done':
      return { kind: 'none' };
  }
}

/** Short instructions for each step, shown above the work area. */
export function instructions(state: TutorState): { title: string; text: string } {
  const s = state.step;
  const t = state.tableau;
  switch (s.kind) {
    case 'setup':
      return {
        title: 'Build the initial tableau',
        text:
          'Add a slack variable to each constraint, then fill in the tableau. ' +
          'Row 0 comes from x0 - cx = 0. Rows 1 and below are the constraints.',
      };
    case 'entering':
      return {
        title: 'Choose the entering variable',
        text: 'Click the variable that should enter the basis, or say the tableau is optimal.',
      };
    case 'ratios':
      return {
        title: 'Do the ratio test',
        text: `${t.columns[s.col]} enters. For each constraint row, write RHS ÷ the ${t.columns[s.col]} entry. Write "-" for rows where that entry isn't positive.`,
      };
    case 'leaving':
      return {
        title: 'Choose the leaving variable',
        text: 'Click the row that leaves the basis, or say the problem is unbounded.',
      };
    case 'pivot':
      return {
        title: 'Pivot',
        text: `Pivot on row ${s.row}, column ${t.columns[s.col]}: divide the pivot row by the pivot value, then make every other entry in the ${t.columns[s.col]} column 0.`,
      };
    case 'done':
      return s.outcome === 'optimal'
        ? { title: 'Optimal!', text: 'No row-0 entry is positive, so this basic solution is optimal.' }
        : {
            title: 'Unbounded!',
            text: `No entry in the ${t.columns[s.col!]} column is positive, so ${t.columns[s.col!]} can grow forever and x0 has no minimum.`,
          };
  }
}
