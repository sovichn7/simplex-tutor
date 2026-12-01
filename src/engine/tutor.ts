// The step-by-step flow of one practice problem. Pure functions, no React: each submit function
// checks the student's answer and returns the next state (unchanged if the answer is wrong).
// The UI just shows the state and calls these.
//
// Regular problems:
//   setup (first tableau) -> entering -> ratios -> leaving -> pivot -> entering -> ... -> done
// Two-phase problems (textbook Section 5.4):
//   slacks -> flip -> artificials -> phase1-tableau -> phase1-row0
//   -> [Phase I pivots: entering -> ratios -> leaving -> pivot ...] -> phase1-end
//   -> phase2-row0 -> phase2-fix -> [Phase II pivots ...] -> done
//   (or phase1-end -> done, infeasible)

import {
  checkArtificialRows,
  checkEntering,
  checkFlipRows,
  checkLeaving,
  checkPhase1End,
  checkPivot,
  checkRatios,
  checkTableau,
  PHASE1_ROW0_NOTE,
  type CheckTableauOptions,
  type ChoiceCheck,
  type RatioCheck,
  type RowsCheck,
  type TableauCheck,
} from './checker';
import { initialTableau, lpGoal, type EqualityForm, type LinearProgram } from './problem';
import {
  basicColumns,
  chooseEntering,
  chooseLeaving,
  goalOf,
  pivot,
  ratios,
  rhsIndex,
  type Tableau,
} from './tableau';
import { phase1Setup, phase2Setup, type Phase1Setup, type Phase2Setup } from './twoPhase';

export type GridStep =
  | 'setup'
  | 'pivot'
  | 'slacks'
  | 'phase1-tableau'
  | 'phase1-row0'
  | 'phase2-row0'
  | 'phase2-fix';

export type Step =
  | { kind: 'setup' }
  | { kind: 'slacks' }
  | { kind: 'flip' }
  | { kind: 'artificials' }
  | { kind: 'phase1-tableau' }
  | { kind: 'phase1-row0' }
  | { kind: 'entering' }
  | { kind: 'ratios'; col: number }
  | { kind: 'leaving'; col: number }
  | { kind: 'pivot'; col: number; row: number }
  | { kind: 'phase1-end' }
  | { kind: 'phase2-row0' }
  | { kind: 'phase2-fix' }
  | { kind: 'done'; outcome: 'optimal' | 'unbounded' | 'infeasible'; col?: number };

export interface HistoryEntry {
  label: string;
  tableau: Tableau;
  /** Two-phase problems only: which phase this tableau belongs to. */
  phase?: 1 | 2;
}

export interface TwoPhaseInfo {
  setup: Phase1Setup;
  phase: 1 | 2;
  /** Set once Phase I ends with x0 = 0. */
  phase2?: Phase2Setup;
}

export interface TutorState {
  readonly lp: LinearProgram;
  /** The current tableau for pivoting. During setup steps, the tableau the student is working toward. */
  readonly tableau: Tableau;
  readonly step: Step;
  /** Finished tableaus, oldest first. */
  readonly history: readonly HistoryEntry[];
  /** Number of pivots done so far (both phases). */
  readonly pivots: number;
  /** Only for two-phase problems. */
  readonly twoPhase?: TwoPhaseInfo;
}

export interface Submission<C> {
  check: C;
  next: TutorState;
}

// ---------- starting ----------

export function startTutor(lp: LinearProgram): TutorState {
  return { lp, tableau: initialTableau(lp), step: { kind: 'setup' }, history: [], pivots: 0 };
}

export function startTwoPhaseTutor(lp: LinearProgram): TutorState {
  const setup = phase1Setup(lp);
  return {
    lp,
    tableau: setup.tableau,
    step: { kind: 'slacks' },
    history: [],
    pivots: 0,
    twoPhase: { setup, phase: 1 },
  };
}

// ---------- helpers ----------

function expectStep<K extends Step['kind']>(state: TutorState, kind: K): Extract<Step, { kind: K }> {
  if (state.step.kind !== kind) throw new Error(`Expected the ${kind} step, but the tutor is at ${state.step.kind}`);
  return state.step as Extract<Step, { kind: K }>;
}

function needTwoPhase(state: TutorState): TwoPhaseInfo {
  if (!state.twoPhase) throw new Error('This step is only for two-phase problems');
  return state.twoPhase;
}

/** An equality form (A | b) as a tableau-shaped object, so it can be shown and checked like one. */
export function equalityAsTableau(eq: EqualityForm): Tableau {
  return { columns: eq.variables, rows: eq.A.map((row, i) => [...row, eq.b[i]]) };
}

const firstRowOnly = (t: Tableau): Tableau => ({ columns: t.columns, rows: [t.rows[0]], goal: t.goal });

export const tableauAsText = (t: Tableau): string[][] => t.rows.map((r) => r.map((v) => v.toString()));

/** In Phase I, row-0 hints talk about the y's instead of the cost vector c. */
function row0Options(state: TutorState): CheckTableauOptions {
  return state.twoPhase?.phase === 1 ? { row0Note: PHASE1_ROW0_NOTE } : {};
}

function phaseName(state: TutorState): string {
  if (!state.twoPhase) return '';
  return state.twoPhase.phase === 1 ? 'Phase I, ' : 'Phase II, ';
}

/** What a grid step is checked against, and how its rows are numbered. */
export function gridTarget(state: TutorState): { expected: Tableau; firstRow: number } {
  const s = state.step;
  const tp = state.twoPhase;
  switch (s.kind) {
    case 'setup':
      return { expected: state.tableau, firstRow: 0 };
    case 'pivot':
      return { expected: pivot(state.tableau, s.row, s.col), firstRow: 0 };
    case 'slacks':
      return { expected: equalityAsTableau(needTwoPhase(state).setup.withSlacks), firstRow: 1 };
    case 'phase1-tableau':
      return { expected: needTwoPhase(state).setup.beforeRow0Fix, firstRow: 0 };
    case 'phase1-row0':
      return { expected: firstRowOnly(needTwoPhase(state).setup.tableau), firstRow: 0 };
    case 'phase2-row0':
      return { expected: firstRowOnly(tp!.phase2!.beforeRow0Fix), firstRow: 0 };
    case 'phase2-fix':
      return { expected: firstRowOnly(tp!.phase2!.tableau), firstRow: 0 };
    default:
      throw new Error(`The ${s.kind} step has no grid`);
  }
}

export function isGridStep(step: Step): step is Extract<Step, { kind: GridStep }> {
  return ['setup', 'pivot', 'slacks', 'phase1-tableau', 'phase1-row0', 'phase2-row0', 'phase2-fix'].includes(
    step.kind,
  );
}

// ---------- grid steps ----------

/** Submit any step where the student fills in a grid of numbers. */
export function submitGrid(state: TutorState, entries: string[][]): Submission<TableauCheck> {
  const s = state.step;
  if (s.kind === 'pivot') return submitPivot(state, entries);
  const { expected, firstRow } = gridTarget(state);
  const options: CheckTableauOptions =
    s.kind === 'phase1-tableau' || s.kind === 'phase1-row0'
      ? { firstRow, row0Note: PHASE1_ROW0_NOTE }
      : { firstRow };
  const check = checkTableau(entries, expected, options);
  if (!check.correct) return { check, next: state };

  const tp = state.twoPhase;
  switch (s.kind) {
    case 'setup':
      return {
        check,
        next: { ...state, step: { kind: 'entering' }, history: [{ label: 'Initial tableau', tableau: state.tableau }] },
      };
    case 'slacks':
      return { check, next: { ...state, step: { kind: 'flip' } } };
    case 'phase1-tableau':
      return { check, next: { ...state, step: { kind: 'phase1-row0' } } };
    case 'phase1-row0':
      return {
        check,
        next: {
          ...state,
          tableau: tp!.setup.tableau,
          step: { kind: 'entering' },
          history: [{ label: 'Phase I starting tableau', tableau: tp!.setup.tableau, phase: 1 }],
        },
      };
    case 'phase2-row0':
      return { check, next: { ...state, step: { kind: 'phase2-fix' } } };
    case 'phase2-fix': {
      const start = tp!.phase2!.tableau;
      return {
        check,
        next: {
          ...state,
          tableau: start,
          step: { kind: 'entering' },
          twoPhase: { ...tp!, phase: 2 },
          history: [...state.history, { label: 'Phase II starting tableau', tableau: start, phase: 2 }],
        },
      };
    }
    default:
      throw new Error(`Unexpected grid step ${s.kind}`);
  }
}

export function submitSetup(state: TutorState, entries: string[][]): Submission<TableauCheck> {
  expectStep(state, 'setup');
  return submitGrid(state, entries);
}

export function submitPivot(state: TutorState, entries: string[][]): Submission<TableauCheck> {
  const { col, row } = expectStep(state, 'pivot');
  const check = checkPivot(state.tableau, row, col, entries, row0Options(state));
  if (!check.correct) return { check, next: state };
  const t = state.tableau;
  const leavingCol = basicColumns(t)[row];
  const leavingName = leavingCol === null ? `row ${row}` : t.columns[leavingCol];
  const after = pivot(t, row, col);
  const pivots = state.pivots + 1;
  const what = `pivot ${pivots}: ${t.columns[col]} enters, ${leavingName} leaves`;
  const label = state.twoPhase ? `${phaseName(state)}after ${what}` : `After ${what}`;
  return {
    check,
    next: {
      ...state,
      tableau: after,
      pivots,
      step: { kind: 'entering' },
      history: [...state.history, { label, tableau: after, phase: state.twoPhase?.phase }],
    },
  };
}

// ---------- choosing rows (two-phase setup) ----------

export function submitRows(state: TutorState, selected: number[]): Submission<RowsCheck> {
  const tp = needTwoPhase(state);
  if (state.step.kind === 'flip') {
    const check = checkFlipRows(tp.setup.withSlacks, selected);
    return { check, next: check.correct ? { ...state, step: { kind: 'artificials' } } : state };
  }
  if (state.step.kind === 'artificials') {
    const check = checkArtificialRows(tp.setup.nonnegative, selected);
    return { check, next: check.correct ? { ...state, step: { kind: 'phase1-tableau' } } : state };
  }
  throw new Error(`The ${state.step.kind} step doesn't choose rows`);
}

// ---------- pivot loop ----------

export function submitEntering(state: TutorState, choice: number | 'optimal'): Submission<ChoiceCheck> {
  expectStep(state, 'entering');
  const check = checkEntering(state.tableau, choice);
  if (!check.correct) return { check, next: state };
  let step: Step;
  if (choice !== 'optimal') step = { kind: 'ratios', col: choice };
  else if (state.twoPhase?.phase === 1) step = { kind: 'phase1-end' };
  else step = { kind: 'done', outcome: 'optimal' };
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

// ---------- end of Phase I ----------

export function submitPhase1End(state: TutorState, choice: 'feasible' | 'infeasible'): Submission<ChoiceCheck> {
  expectStep(state, 'phase1-end');
  const tp = needTwoPhase(state);
  const check = checkPhase1End(state.tableau, choice);
  if (!check.correct) return { check, next: state };
  if (choice === 'infeasible') {
    return { check, next: { ...state, step: { kind: 'done', outcome: 'infeasible' } } };
  }
  const p2 = phase2Setup(state.tableau, tp.setup.nonnegative.objective, lpGoal(state.lp));
  return { check, next: { ...state, step: { kind: 'phase2-row0' }, twoPhase: { ...tp, phase2: p2 } } };
}

// ---------- answers (for a "show answer" button) ----------

export type Answer =
  | { kind: 'grid'; entries: string[][] }
  | { kind: 'rows'; rows: number[] }
  | { kind: 'entering'; choice: number | 'optimal' }
  | { kind: 'ratios'; entries: string[] }
  | { kind: 'leaving'; choice: number | 'unbounded' }
  | { kind: 'phase1-end'; choice: 'feasible' | 'infeasible' }
  | { kind: 'none' };

/** The correct answer for the current step, in the same form the student submits it. */
export function answerFor(state: TutorState): Answer {
  const s = state.step;
  if (isGridStep(s)) return { kind: 'grid', entries: tableauAsText(gridTarget(state).expected) };
  switch (s.kind) {
    case 'flip':
      return { kind: 'rows', rows: needTwoPhase(state).setup.flippedRows };
    case 'artificials':
      return { kind: 'rows', rows: needTwoPhase(state).setup.artificialRows };
    case 'entering':
      return { kind: 'entering', choice: chooseEntering(state.tableau) ?? 'optimal' };
    case 'ratios':
      return {
        kind: 'ratios',
        entries: ratios(state.tableau, s.col).map((r) => (r.ratio === null ? '-' : r.ratio.toString())),
      };
    case 'leaving':
      return { kind: 'leaving', choice: chooseLeaving(state.tableau, s.col) ?? 'unbounded' };
    case 'phase1-end':
      return {
        kind: 'phase1-end',
        choice: state.tableau.rows[0][rhsIndex(state.tableau)].isZero() ? 'feasible' : 'infeasible',
      };
    default:
      return { kind: 'none' };
  }
}

// ---------- instructions ----------

/** Short instructions for each step, shown above the work area. */
export function instructions(state: TutorState): { title: string; text: string } {
  const s = state.step;
  const t = state.tableau;
  const phase = state.twoPhase ? (state.twoPhase.phase === 1 ? 'Phase I: ' : 'Phase II: ') : '';
  switch (s.kind) {
    case 'setup':
      return {
        title: 'Build the initial tableau',
        text:
          'Add a slack variable to each constraint, then fill in the tableau. ' +
          (state.lp.constraints.some((c) => c.rhs.isNegative())
            ? 'If a right-hand side is negative, multiply that row by -1 (this flips its slack too). '
            : '') +
          'Row 0 comes from x0 - cx = 0. Rows 1 and below are the constraints.',
      };
    case 'slacks':
      return {
        title: 'Phase I setup, step 1: add slack variables',
        text:
          'Write each constraint as an equation. Add +slack to a <= constraint and -slack to a >= constraint. ' +
          'An = constraint gets no slack. Slacks are numbered after the original variables, in constraint order.',
      };
    case 'flip':
      return {
        title: 'Phase I setup, step 2: make the right-hand sides nonnegative',
        text: 'Click every row that should be multiplied by -1, then press Check.',
      };
    case 'artificials':
      return {
        title: 'Phase I setup, step 3: add temporary variables',
        text:
          'Click every row that needs a temporary variable y, then press Check. ' +
          'The rest start with their slack in the basis.',
      };
    case 'phase1-tableau':
      return {
        title: 'Phase I setup, step 4: the Phase I tableau',
        text:
          'Fill in the tableau with the y columns added (y1, y2, ... in row order). ' +
          'The Phase I objective is min x0 = y1 + ... + yk, so row 0 comes from x0 - (y1 + ... + yk) = 0.',
      };
    case 'phase1-row0':
      return {
        title: 'Phase I setup, step 5: fix row 0',
        text:
          'Basic variables need a 0 in row 0. Add each row that contains a y to row 0, and write the new row 0.',
      };
    case 'entering':
      return {
        title: `${phase}Choose the entering variable`,
        text: 'Pick the variable that should enter the basis. If none should, the tableau is optimal.',
      };
    case 'ratios':
      return {
        title: `${phase}Do the ratio test`,
        text: `${t.columns[s.col]} enters. For each constraint row, write RHS ÷ the ${t.columns[s.col]} entry. If that entry is zero or negative, the row has no ratio: click Skip for it.`,
      };
    case 'leaving':
      return {
        title: `${phase}Choose the leaving variable`,
        text: "Pick the row whose basic variable leaves the basis. If no row limits the entering variable, the problem is unbounded.",
      };
    case 'pivot':
      return {
        title: `${phase}Pivot`,
        text: `Pivot on row ${s.row}, column ${t.columns[s.col]}: divide the pivot row by the pivot value, then make every other entry in the ${t.columns[s.col]} column 0.`,
      };
    case 'phase1-end':
      return {
        title: 'End of Phase I',
        text: 'Phase I is optimal. Look at x0 (the RHS of row 0). Is the original problem feasible?',
      };
    case 'phase2-row0':
      return {
        title: 'Phase II setup: bring back the true objective',
        text:
          'The y columns are deleted. Write the new row 0 from x0 - cx = 0, using the original objective ' +
          '(slack variables have cost 0).',
      };
    case 'phase2-fix':
      return {
        title: 'Phase II setup: fix row 0',
        text:
          'Basic variables need a 0 in row 0. Add multiples of the constraint rows to row 0 to clear them, ' +
          'and write the new row 0.',
      };
    case 'done':
      if (s.outcome === 'optimal') {
        return {
          title: 'Optimal!',
          text:
            goalOf(t) === 'max'
              ? 'No row-0 entry is negative, so this basic solution is optimal (x0 is as large as it can be).'
              : 'No row-0 entry is positive, so this basic solution is optimal.',
        };
      }
      if (s.outcome === 'infeasible') {
        return {
          title: 'Infeasible!',
          text: 'Phase I ended with x0 > 0, so no point satisfies all the constraints. There is nothing to optimize.',
        };
      }
      return {
        title: 'Unbounded!',
        text: `No entry in the ${t.columns[s.col!]} column is positive, so ${t.columns[s.col!]} can grow forever and x0 has no ${goalOf(t) === 'max' ? 'maximum' : 'minimum'}.`,
      };
  }
}
