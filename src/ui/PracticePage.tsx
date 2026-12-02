// The practice screen: a generated problem, worked step by step with feedback.
// Handles both regular problems and two-phase problems.

import { useState, type FormEvent, type ReactNode } from 'react';
import { generateProblem, type ProblemKind } from '../engine/generator';
import type { LinearProgram } from '../engine/problem';
import { basicSolution, columnValues, ratios, rhsIndex, type Goal, type Tableau } from '../engine/tableau';
import {
  answerFor,
  equalityAsTableau,
  gridTarget,
  instructions,
  isGridStep,
  startTutor,
  startTwoPhaseTutor,
  submitEntering,
  submitGrid,
  submitLeaving,
  submitPhase1End,
  submitRatios,
  submitRows,
  tableauAsText,
  type TutorState,
} from '../engine/tutor';
import { simplexPath } from '../engine/geometry';
import { simplexPath3 } from '../engine/geometry3d';
import { checkCustomProblem, decodeLP, encodeLP, toCustomInput } from '../engine/custom';
import { ProblemEditor } from './ProblemEditor';
import { ProblemView } from './ProblemView';
import { Confetti } from './Confetti';
import { MathText, Var } from './MathText';
import { isSkipValue } from './ratio';
import { RegionGraph } from './RegionGraph';
import { RegionGraph3D } from './RegionGraph3D';
import { TableauGrid, type Status } from './TableauGrid';
import { OriginalVariablesContext } from './variableKinds';

interface Settings {
  kind: ProblemKind;
  goal: Goal;
  variables: number;
  constraints: number;
}

interface Problem {
  /** Null for a problem the student typed in. */
  seed: number | null;
  lp: LinearProgram;
  kind: ProblemKind;
}

type Feedback = { tone: 'error' | 'success' | 'info'; messages: string[] } | null;

// ---------- problem creation and the URL (so a problem can be shared: ?seed=123&k=t&v=2&c=3) ----------
// A problem the student typed in goes in the URL itself: ?p=25,-40;3,1<=200;...

function readUrl(): { settings: Settings; seed?: number; custom?: Problem } {
  const params = new URLSearchParams(window.location.search);
  const num = (key: string, allowed: number[], fallback: number) => {
    const v = Number(params.get(key));
    return allowed.includes(v) ? v : fallback;
  };
  const seed = Number(params.get('seed'));
  const lp = decodeLP(params.get('p') ?? '');
  const check = lp && checkCustomProblem(lp);
  const custom = lp && check?.ok ? { seed: null, lp, kind: check.kind } : undefined;
  return {
    custom,
    settings: {
      kind: params.get('k') === 't' ? 'two-phase' : 'standard',
      goal: params.get('g') === 'max' ? 'max' : 'min',
      variables: num('v', [2, 3], 3),
      constraints: num('c', [2, 3, 4], 3),
    },
    seed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
  };
}

function makeProblem(settings: Settings, seed?: number): Problem {
  const p = generateProblem(
    {
      kind: settings.kind,
      goal: settings.goal,
      variables: settings.variables,
      constraints: settings.constraints,
      minPivots: settings.kind === 'standard' && settings.constraints === 2 ? 1 : 2,
    },
    seed,
  );
  const url = new URL(window.location.href);
  url.searchParams.delete('p');
  url.searchParams.set('seed', String(p.seed));
  url.searchParams.set('k', settings.kind === 'two-phase' ? 't' : 's');
  url.searchParams.set('g', settings.goal);
  url.searchParams.set('v', String(settings.variables));
  url.searchParams.set('c', String(settings.constraints));
  window.history.replaceState(null, '', url);
  return { seed: p.seed, lp: p.lp, kind: p.kind };
}

/** Put a typed-in problem in the URL, so a refresh or a shared link keeps it. */
function saveCustomInUrl(lp: LinearProgram) {
  const url = new URL(window.location.href);
  for (const key of ['seed', 'k', 'g', 'v', 'c']) url.searchParams.delete(key);
  url.searchParams.set('p', encodeLP(lp));
  window.history.replaceState(null, '', url);
}

// Problem sizes the generator can make.
const VARIABLE_CHOICES = [2, 3];
const CONSTRAINT_CHOICES = [2, 3, 4];
const closest = (v: number, choices: number[]) => Math.min(Math.max(v, choices[0]), choices[choices.length - 1]);

/**
 * The settings bar should describe the problem on screen, so a typed-in problem's type, goal, and size
 * are copied into it. Its size may be one the generator can't make (like 1 constraint); "New problem"
 * then uses the closest size it can.
 */
function settingsLike(problem: Problem): Settings {
  return {
    kind: problem.kind,
    goal: problem.lp.goal === 'max' ? 'max' : 'min',
    variables: problem.lp.objective.length,
    constraints: problem.lp.constraints.length,
  };
}

/** The dropdown choices, plus the current size if the generator can't make it (shown, but not pickable). */
function sizeOptions(choices: number[], current: number) {
  return [
    ...choices.map((v) => (
      <option key={v} value={v}>
        {v}
      </option>
    )),
    ...(choices.includes(current)
      ? []
      : [
          <option key={current} value={current} disabled>
            {current}
          </option>,
        ]),
  ];
}

const startFor = (problem: Problem) =>
  problem.kind === 'two-phase' ? startTwoPhaseTutor(problem.lp) : startTutor(problem.lp);

// ---------- helpers ----------

const emptyGrid = (rows: number, cols: number) => Array.from({ length: rows }, () => Array<string>(cols).fill(''));
const range = (from: number, count: number) => Array.from({ length: count }, (_, k) => from + k);

function freshInputs(state: TutorState) {
  let grid: string[][] = [];
  if (isGridStep(state.step)) {
    const { expected } = gridTarget(state);
    grid = emptyGrid(expected.rows.length, expected.columns.length + 1);
  }
  return { grid, ratios: Array<string>(state.tableau.rows.length - 1).fill('') };
}

const constraintRows = (t: Tableau): Tableau => ({ columns: t.columns, rows: t.rows.slice(1) });

// ---------- the page ----------

export function PracticePage() {
  const [initial] = useState(() => {
    const { settings, seed, custom } = readUrl();
    const problem = custom ?? makeProblem(settings, seed);
    return { settings: custom ? settingsLike(custom) : settings, problem, tutor: startFor(problem) };
  });
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [problem, setProblem] = useState<Problem>(initial.problem);
  const [tutor, setTutor] = useState<TutorState>(initial.tutor);
  const [grid, setGrid] = useState<string[][]>(() => freshInputs(initial.tutor).grid);
  const [gridStatus, setGridStatus] = useState<Status[][] | undefined>();
  const [ratioInputs, setRatioInputs] = useState<string[]>(() => freshInputs(initial.tutor).ratios);
  const [ratioStatus, setRatioStatus] = useState<Status[] | undefined>();
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);
  const [canReveal, setCanReveal] = useState(false);
  const [editing, setEditing] = useState(false);
  /** Goes up by one each time the student finishes a problem, to set off a new confetti burst. */
  const [celebrations, setCelebrations] = useState(0);

  /** Move to a new tutor state and clear the per-step inputs. */
  function goTo(next: TutorState, successMessage: string | null) {
    const inputs = freshInputs(next);
    if (next.step.kind === 'done' && tutor.step.kind !== 'done') setCelebrations((c) => c + 1);
    setTutor(next);
    setGrid(inputs.grid);
    setRatioInputs(inputs.ratios);
    setGridStatus(undefined);
    setRatioStatus(undefined);
    setSelectedRows([]);
    setFeedback(null);
    setCanReveal(false);
    setLastSuccess(successMessage);
  }

  function newProblem(requested: Settings = settings) {
    const nextSettings: Settings = {
      ...requested,
      variables: closest(requested.variables, VARIABLE_CHOICES),
      constraints: closest(requested.constraints, CONSTRAINT_CHOICES),
    };
    const p = makeProblem(nextSettings);
    setSettings(nextSettings);
    setProblem(p);
    setEditing(false);
    goTo(startFor(p), null);
  }

  function startCustom(lp: LinearProgram, kind: ProblemKind) {
    const p: Problem = { seed: null, lp, kind };
    saveCustomInUrl(lp);
    setProblem(p);
    setSettings(settingsLike(p));
    setEditing(false);
    goTo(startFor(p), null);
  }

  function wrong(messages: string[]) {
    setFeedback({ tone: 'error', messages });
    setLastSuccess(null);
    setCanReveal(true);
  }

  // --- submissions ---

  function checkGrid(e: FormEvent) {
    e.preventDefault();
    const r = submitGrid(tutor, grid);
    if (r.check.correct) {
      goTo(r.next, tutor.step.kind === 'pivot' ? 'Correct pivot!' : 'Correct!');
    } else {
      setGridStatus(r.check.cells.map((row) => row.map((c) => c.status)));
      wrong(r.check.messages);
    }
  }

  function checkRows() {
    const r = submitRows(tutor, selectedRows);
    if (r.check.correct) goTo(r.next, r.check.messages[0]);
    else wrong(r.check.messages);
  }

  function pickEntering(choice: number | 'optimal') {
    const r = submitEntering(tutor, choice);
    if (r.check.correct) goTo(r.next, r.check.message);
    else wrong([r.check.message]);
  }

  function checkRatioInputs(e: FormEvent) {
    e.preventDefault();
    const r = submitRatios(tutor, ratioInputs);
    if (r.check.correct) goTo(r.next, 'Correct ratios!');
    else {
      setRatioStatus(r.check.rows.map((row) => row.status));
      wrong(r.check.messages);
    }
  }

  function pickLeaving(choice: number | 'unbounded') {
    const r = submitLeaving(tutor, choice);
    if (r.check.correct) goTo(r.next, r.check.message);
    else wrong([r.check.message]);
  }

  function pickPhase1End(choice: 'feasible' | 'infeasible') {
    const r = submitPhase1End(tutor, choice);
    if (r.check.correct) goTo(r.next, r.check.message);
    else wrong([r.check.message]);
  }

  function reveal() {
    const a = answerFor(tutor);
    const t = tutor.tableau;
    const info = (message: string) => setFeedback({ tone: 'info', messages: [message] });
    switch (a.kind) {
      case 'grid':
        setGrid(a.entries);
        setGridStatus(undefined);
        info('The answer is filled in. Look it over, then press Check.');
        break;
      case 'ratios':
        setRatioInputs(a.entries);
        setRatioStatus(undefined);
        info('The answer is filled in. Look it over, then press Check.');
        break;
      case 'rows':
        setSelectedRows(a.rows);
        info(
          a.rows.length === 0
            ? 'Answer: no rows. Clear your selection and press Check.'
            : 'The answer is selected. Look it over, then press Check.',
        );
        break;
      case 'entering':
        info(
          a.choice === 'optimal'
            ? 'Answer: the tableau is optimal.'
            : `Answer: ${t.columns[a.choice]} enters. Click it to continue.`,
        );
        break;
      case 'leaving':
        info(
          a.choice === 'unbounded' ? 'Answer: the problem is unbounded.' : `Answer: row ${a.choice}. Click it to continue.`,
        );
        break;
      case 'phase1-end':
        info(`Answer: the problem is ${a.choice}.`);
        break;
    }
  }

  // --- rendering helpers ---

  const step = tutor.step;
  const t = tutor.tableau;
  const tp = tutor.twoPhase;
  const info = instructions(tutor);
  const current = tableauAsText(t);
  const m = problem.lp.constraints.length;

  const editGrid = (i: number, j: number, value: string) => {
    setGrid((g) => g.map((row, a) => (a === i ? row.map((v, b) => (b === j ? value : v)) : row)));
    setGridStatus((s) => s?.map((row, a) => (a === i ? row.map((v, b) => (b === j ? null : v)) : row)));
  };
  const toggleRow = (i: number) =>
    setSelectedRows((rows) => (rows.includes(i) ? rows.filter((r) => r !== i) : [...rows, i].sort((a, b) => a - b)));

  const revealButton = canReveal && (
    <button type="button" className="secondary" onClick={reveal}>
      Show answer
    </button>
  );

  /** The editable grid for any grid step, plus whatever read-only context that step needs above it. */
  function gridStep(): ReactNode {
    if (!isGridStep(step)) return null;
    const { expected, firstRow } = gridTarget(tutor);
    const editable = (caption: string) => (
      <TableauGrid
        columns={expected.columns}
        values={grid}
        editable
        onChange={editGrid}
        statuses={gridStatus}
        rowNumbers={range(firstRow, grid.length)}
        objectiveRow={firstRow === 0 && grid.length > 1}
        caption={caption}
      />
    );
    let context: ReactNode = null;
    let caption = 'Your answer';
    switch (step.kind) {
      case 'setup':
        caption = 'Initial tableau';
        break;
      case 'slacks':
        caption = 'Constraints as equations (one row per constraint)';
        break;
      case 'phase1-tableau':
        caption = 'Phase I tableau';
        break;
      case 'phase1-row0':
        context = (
          <TableauGrid
            columns={tp!.setup.beforeRow0Fix.columns}
            values={tableauAsText(tp!.setup.beforeRow0Fix)}
            selectedRows={tp!.setup.artificialRows.map((r) => r + 1)}
            caption="Phase I tableau (rows with a y are highlighted)"
          />
        );
        caption = 'New row 0';
        break;
      case 'pivot':
        context = (
          <TableauGrid
            columns={t.columns}
            values={current}
            highlightCol={step.col}
            highlightRow={step.row}
            caption="Current tableau (pivot entry outlined)"
          />
        );
        caption = 'New tableau after the pivot';
        break;
      case 'phase2-row0':
        context = (
          <TableauGrid
            columns={tp!.phase2!.beforeRow0Fix.columns}
            values={tableauAsText(constraintRows(tp!.phase2!.beforeRow0Fix))}
            rowNumbers={range(1, m)}
            objectiveRow={false}
            caption="Constraint rows, with the y columns deleted"
          />
        );
        caption = 'New row 0 (true objective)';
        break;
      case 'phase2-fix':
        context = (
          <TableauGrid
            columns={tp!.phase2!.beforeRow0Fix.columns}
            values={tableauAsText(tp!.phase2!.beforeRow0Fix)}
            caption="Phase II tableau before fixing row 0"
          />
        );
        caption = 'New row 0';
        break;
    }
    return (
      <form onSubmit={checkGrid}>
        {context}
        {editable(caption)}
        <div className="actions">
          <button type="submit">Check</button>
          {step.kind === 'pivot' && (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setGrid(tableauAsText(t));
                setGridStatus(undefined);
              }}
            >
              Copy current tableau
            </button>
          )}
          {revealButton}
        </div>
      </form>
    );
  }

  function rowsStep(): ReactNode {
    if (step.kind !== 'flip' && step.kind !== 'artificials') return null;
    const eq = step.kind === 'flip' ? tp!.setup.withSlacks : tp!.setup.nonnegative;
    const shown = equalityAsTableau(eq);
    return (
      <>
        <TableauGrid
          columns={shown.columns}
          values={tableauAsText(shown)}
          rowNumbers={range(1, m)}
          objectiveRow={false}
          onPickRow={toggleRow}
          selectedRows={selectedRows}
          caption={step.kind === 'flip' ? 'Constraints with slacks' : 'Constraints with nonnegative right-hand sides'}
        />
        <p className="hint">
          Selected: {selectedRows.length === 0 ? 'none' : selectedRows.map((r) => `row ${r + 1}`).join(', ')}
        </p>
        <div className="actions">
          <button type="button" onClick={checkRows}>
            Check
          </button>
          {revealButton}
        </div>
      </>
    );
  }

  // --- the page ---

  const kindLabel = problem.kind === 'two-phase' ? 'Two-phase' : 'Regular';

  // The graph: 2D for 2 variables, 3D for 3 variables. The path is the point of each finished tableau.
  const showGraph = problem.lp.objective.length === 2;
  const show3D = problem.lp.objective.length === 3;
  const graphPath = showGraph ? simplexPath(tutor.history) : [];

  return (
    <OriginalVariablesContext.Provider value={problem.lp.objective.length}>
    <main className="page">
      {celebrations > 0 && <Confetti key={celebrations} />}
      <header className="page-header">
        <svg className="brand-mark" viewBox="0 0 40 40" aria-hidden="true">
          <polygon className="brand-region" points="5,35 5,19 15,7 31,5 37,21 29,35" />
          <polyline className="brand-path" points="5,35 5,19 15,7 31,5" />
          <circle className="brand-dot" cx="5" cy="35" r="2.6" />
          <circle className="brand-dot" cx="5" cy="19" r="2.6" />
          <circle className="brand-dot" cx="15" cy="7" r="2.6" />
          <circle className="brand-dot brand-current" cx="31" cy="5" r="3.4" />
        </svg>
        <div>
          <h1>Simplex Tutor</h1>
          <p className="subtitle">Practice the simplex method one step at a time.</p>
        </div>
      </header>

      <section className="card controls" aria-label="Problem settings">
        <label className="field">
          <span className="field-label">Type</span>
          <select
            value={settings.kind}
            onChange={(e) => newProblem({ ...settings, kind: e.target.value as ProblemKind })}
          >
            <option value="standard">Regular</option>
            <option value="two-phase">Two-phase</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Goal</span>
          <select
            value={settings.goal}
            onChange={(e) => newProblem({ ...settings, goal: e.target.value as Goal })}
          >
            <option value="min">Min</option>
            <option value="max">Max</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Variables</span>
          <select
            value={settings.variables}
            onChange={(e) => newProblem({ ...settings, variables: Number(e.target.value) })}
          >
            {sizeOptions(VARIABLE_CHOICES, settings.variables)}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Constraints</span>
          <select
            value={settings.constraints}
            onChange={(e) => newProblem({ ...settings, constraints: Number(e.target.value) })}
          >
            {sizeOptions(CONSTRAINT_CHOICES, settings.constraints)}
          </select>
        </label>
        <div className="controls-actions">
          <button type="button" onClick={() => newProblem()}>
            New problem
          </button>
          <button type="button" className="secondary" onClick={() => setEditing(true)} disabled={editing}>
            Make your own
          </button>
        </div>
        <span className="problem-id">
          {problem.seed === null ? `${kindLabel} · your own problem` : `${kindLabel} #${problem.seed}`}
        </span>
      </section>

      {editing ? (
        <ProblemEditor initial={toCustomInput(problem.lp)} onStart={startCustom} onCancel={() => setEditing(false)} />
      ) : (
      <>

      <div className="top-row">
        <section className="card problem" aria-label="The problem">
          <h2>Problem</h2>
          <ProblemView lp={problem.lp} />
        </section>
        <section className="card graph" aria-label="Graph of the feasible region">
          <h2>Graph</h2>
          {showGraph ? (
            <RegionGraph
              lp={problem.lp}
              path={graphPath}
              twoPhase={!!tp}
              phase={tp?.phase}
              x0={t.rows[0][rhsIndex(t)]}
            />
          ) : show3D ? (
            <RegionGraph3D
              lp={problem.lp}
              path={simplexPath3(tutor.history)}
              twoPhase={!!tp}
              phase={tp?.phase}
              x0={t.rows[0][rhsIndex(t)]}
            />
          ) : (
            <div className="graph-note">
              <p>
                Only problems with 2 or 3 variables are plotted. This one has {problem.lp.objective.length}, so its
                feasible region can't be drawn.
              </p>
              <p>
                To see a graph, choose <strong>Variables: 2</strong> or <strong>3</strong> and press{' '}
                <strong>New problem</strong>, or make your own problem with 2 or 3 variables.
              </p>
            </div>
          )}
        </section>
      </div>

      <section className="card work" aria-live="polite">
        <div className="step-head">
          <span className="step-tag">
            {step.kind === 'done'
              ? 'Finished'
              : tp
                ? `Phase ${tp.phase === 2 || step.kind === 'phase2-row0' || step.kind === 'phase2-fix' ? 'II' : 'I'} · pivots so far: ${tutor.pivots}`
                : `Pivots so far: ${tutor.pivots}`}
          </span>
          <h2>
            <MathText text={info.title} />
          </h2>
          <p>
            <MathText text={info.text} />
          </p>
        </div>

        {lastSuccess && (
          <div className="feedback success">
            <MathText text={lastSuccess} />
          </div>
        )}

        {gridStep()}
        {rowsStep()}

        {step.kind === 'entering' && (
          <>
            <p className="choice-hint">
              <span className="arrow" aria-hidden="true">↓</span>
              Click a variable name in the top row of the table to make it enter.
            </p>
            <TableauGrid columns={t.columns} values={current} onPickColumn={pickEntering} />
            <div className="or-choice">
              <span className="or">Or, if no variable should enter:</span>
              <button type="button" className="secondary" onClick={() => pickEntering('optimal')}>
                It's optimal
              </button>
              {revealButton}
            </div>
          </>
        )}

        {step.kind === 'ratios' && (
          <form onSubmit={checkRatioInputs}>
            <TableauGrid
              columns={t.columns}
              values={current}
              highlightCol={step.col}
              extraColumn={{
                header: 'Ratio',
                values: ratioInputs,
                statuses: ratioStatus,
                onChange: (k, v) => {
                  setRatioInputs((r) => r.map((x, a) => (a === k ? v : x)));
                  setRatioStatus((s) => s?.map((x, a) => (a === k ? null : x)));
                },
                onToggleSkip: (k) => {
                  setRatioInputs((r) => r.map((x, a) => (a === k ? (isSkipValue(x) ? '' : '-') : x)));
                  setRatioStatus((s) => s?.map((x, a) => (a === k ? null : x)));
                },
              }}
            />
            <div className="actions">
              <button type="submit">Check</button>
              {revealButton}
            </div>
          </form>
        )}

        {step.kind === 'leaving' && (
          <>
            <p className="choice-hint">
              <span className="arrow" aria-hidden="true">←</span>
              Click a Row button on the left to choose the leaving row.
            </p>
            <TableauGrid
              columns={t.columns}
              values={current}
              highlightCol={step.col}
              onPickRow={pickLeaving}
              extraColumn={{
                header: 'Ratio',
                values: ratios(t, step.col).map((r) => (r.ratio === null ? '-' : r.ratio.toString())),
              }}
            />
            <div className="or-choice">
              <span className="or">
                Or, if no row limits <Var name={t.columns[step.col]} />:
              </span>
              <button type="button" className="secondary" onClick={() => pickLeaving('unbounded')}>
                It's unbounded
              </button>
              {revealButton}
            </div>
          </>
        )}

        {step.kind === 'phase1-end' && (
          <>
            <TableauGrid columns={t.columns} values={current} caption="Optimal Phase I tableau" />
            <div className="actions">
              <button type="button" onClick={() => pickPhase1End('feasible')}>
                Feasible: go to Phase II
              </button>
              <button type="button" className="secondary" onClick={() => pickPhase1End('infeasible')}>
                Infeasible
              </button>
              {revealButton}
            </div>
          </>
        )}

        {step.kind === 'done' && (
          <>
            <TableauGrid columns={t.columns} values={current} highlightCol={step.col} caption="Final tableau" />
            {step.outcome === 'optimal' && <Solution tutor={tutor} />}
            <div className="actions">
              <button type="button" onClick={() => newProblem()}>
                Try another problem
              </button>
            </div>
          </>
        )}

        {feedback && (
          <div className={`feedback ${feedback.tone}`} role={feedback.tone === 'error' ? 'alert' : undefined}>
            {feedback.messages.length === 1 ? (
              <MathText text={feedback.messages[0]} />
            ) : (
              <ul>
                {feedback.messages.map((msg, k) => (
                  <li key={k}>
                    <MathText text={msg} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {tutor.history.length > 0 && (
        <section className="card history" aria-label="Your work so far">
          <h2>Your work so far</h2>
          {tutor.history.map((h, k) => (
            <details key={k}>
              <summary>
                <span>
                  <MathText text={h.label} />
                </span>
              </summary>
              <TableauGrid columns={h.tableau.columns} values={tableauAsText(h.tableau)} />
            </details>
          ))}
        </section>
      )}
      </>
      )}
    </main>
    </OriginalVariablesContext.Provider>
  );
}

/** Shown numbers use a true minus sign (−22.5). */
const showNumber = (v: string) => v.replace(/^-/, '−');

function Solution({ tutor }: { tutor: TutorState }) {
  const t = tutor.tableau;
  const xb = basicSolution(t);
  const values = columnValues(t);
  const n = tutor.lp.objective.length;
  return (
    <div className="solution">
      <p>
        <strong>Basic solution:</strong> <var className="math-var">x</var>
        <sub>B</sub> = (<MathText text={xb.map((v) => v.name).join(', ')} />) = (
        {xb.map((v) => showNumber(v.value.toString())).join(', ')})
      </p>
      <p>
        <strong>Optimal point:</strong>{' '}
        <MathText
          text={values
            .slice(1, n + 1)
            .map((v, j) => `x${j + 1} = ${showNumber(v.toString())}`)
            .join(', ')}
        />
      </p>
      <p>
        <strong>{tutor.lp.goal === 'max' ? 'Maximum' : 'Minimum'} value:</strong> <Var name="x0" /> = {showNumber(t.rows[0][rhsIndex(t)].toString())}
      </p>
    </div>
  );
}
