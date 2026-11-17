// The practice screen: a generated problem, worked step by step with feedback.

import { useState, type FormEvent } from 'react';
import { generateProblem } from '../engine/generator';
import { formatLP, type LinearProgram } from '../engine/problem';
import { basicSolution, columnValues, ratios, rhsIndex } from '../engine/tableau';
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
} from '../engine/tutor';
import { TableauGrid, type Status } from './TableauGrid';

interface Settings {
  variables: number;
  constraints: number;
}

interface Problem {
  seed: number;
  lp: LinearProgram;
}

type Feedback = { tone: 'error' | 'success' | 'info'; messages: string[] } | null;

// ---------- problem creation and the URL (so a problem can be shared: ?seed=123&v=2&c=3) ----------

function readUrl(): { settings: Settings; seed?: number } {
  const params = new URLSearchParams(window.location.search);
  const num = (key: string, allowed: number[], fallback: number) => {
    const v = Number(params.get(key));
    return allowed.includes(v) ? v : fallback;
  };
  const seed = Number(params.get('seed'));
  return {
    settings: { variables: num('v', [2, 3], 2), constraints: num('c', [2, 3, 4], 3) },
    seed: Number.isInteger(seed) && seed > 0 ? seed : undefined,
  };
}

function makeProblem(settings: Settings, seed?: number): Problem {
  const p = generateProblem(
    {
      variables: settings.variables,
      constraints: settings.constraints,
      minPivots: settings.constraints === 2 ? 1 : 2,
    },
    seed,
  );
  const url = new URL(window.location.href);
  url.searchParams.set('seed', String(p.seed));
  url.searchParams.set('v', String(settings.variables));
  url.searchParams.set('c', String(settings.constraints));
  window.history.replaceState(null, '', url);
  return { seed: p.seed, lp: p.lp };
}

// ---------- helpers ----------

const emptyGrid = (rows: number, cols: number) => Array.from({ length: rows }, () => Array<string>(cols).fill(''));

function freshInputs(state: TutorState) {
  const rows = state.tableau.rows.length;
  const cols = state.tableau.columns.length + 1;
  return { grid: emptyGrid(rows, cols), ratios: Array<string>(rows - 1).fill('') };
}

// ---------- the page ----------

export function PracticePage() {
  const [initial] = useState(() => {
    const { settings, seed } = readUrl();
    const problem = makeProblem(settings, seed);
    return { settings, problem, tutor: startTutor(problem.lp) };
  });
  const [settings, setSettings] = useState<Settings>(initial.settings);
  const [problem, setProblem] = useState<Problem>(initial.problem);
  const [tutor, setTutor] = useState<TutorState>(initial.tutor);
  const [grid, setGrid] = useState<string[][]>(() => freshInputs(initial.tutor).grid);
  const [gridStatus, setGridStatus] = useState<Status[][] | undefined>();
  const [ratioInputs, setRatioInputs] = useState<string[]>(() => freshInputs(initial.tutor).ratios);
  const [ratioStatus, setRatioStatus] = useState<Status[] | undefined>();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);
  const [canReveal, setCanReveal] = useState(false);

  /** Move to a new tutor state and clear the per-step inputs. */
  function goTo(next: TutorState, successMessage: string | null) {
    const inputs = freshInputs(next);
    setTutor(next);
    setGrid(inputs.grid);
    setRatioInputs(inputs.ratios);
    setGridStatus(undefined);
    setRatioStatus(undefined);
    setFeedback(null);
    setCanReveal(false);
    setLastSuccess(successMessage);
  }

  function newProblem(nextSettings: Settings = settings) {
    const p = makeProblem(nextSettings);
    setSettings(nextSettings);
    setProblem(p);
    goTo(startTutor(p.lp), null);
  }

  function wrong(messages: string[]) {
    setFeedback({ tone: 'error', messages });
    setLastSuccess(null);
    setCanReveal(true);
  }

  // --- submissions ---

  function checkGrid(e: FormEvent) {
    e.preventDefault();
    const r = tutor.step.kind === 'setup' ? submitSetup(tutor, grid) : submitPivot(tutor, grid);
    if (r.check.correct) {
      goTo(r.next, tutor.step.kind === 'setup' ? 'Correct! That is the initial tableau.' : 'Correct pivot!');
    } else {
      setGridStatus(r.check.cells.map((row) => row.map((c) => c.status)));
      wrong(r.check.messages);
    }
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

  function reveal() {
    const a = answerFor(tutor);
    const t = tutor.tableau;
    const filled = 'The answer is filled in. Look it over, then press Check.';
    switch (a.kind) {
      case 'grid':
        setGrid(a.entries);
        setGridStatus(undefined);
        setFeedback({ tone: 'info', messages: [filled] });
        break;
      case 'ratios':
        setRatioInputs(a.entries);
        setRatioStatus(undefined);
        setFeedback({ tone: 'info', messages: [filled] });
        break;
      case 'entering':
        setFeedback({
          tone: 'info',
          messages: [
            a.choice === 'optimal'
              ? 'Answer: the tableau is optimal.'
              : `Answer: ${t.columns[a.choice]} enters. Click it to continue.`,
          ],
        });
        break;
      case 'leaving':
        setFeedback({
          tone: 'info',
          messages: [
            a.choice === 'unbounded' ? 'Answer: the problem is unbounded.' : `Answer: row ${a.choice}. Click it to continue.`,
          ],
        });
        break;
    }
  }

  // --- rendering ---

  const step = tutor.step;
  const t = tutor.tableau;
  const info = instructions(tutor);
  const current = tableauAsText(t);
  const editGrid = (i: number, j: number, value: string) => {
    setGrid((g) => g.map((row, a) => (a === i ? row.map((v, b) => (b === j ? value : v)) : row)));
    setGridStatus((s) => s?.map((row, a) => (a === i ? row.map((v, b) => (b === j ? null : v)) : row)));
  };

  const revealButton = canReveal && (
    <button type="button" className="secondary" onClick={reveal}>
      Show answer
    </button>
  );

  return (
    <main className="page">
      <header className="page-header">
        <h1>Simplex Tutor</h1>
        <p className="subtitle">Practice the simplex method one step at a time.</p>
      </header>

      <section className="card controls" aria-label="Problem settings">
        <label>
          Variables{' '}
          <select
            value={settings.variables}
            onChange={(e) => newProblem({ ...settings, variables: Number(e.target.value) })}
          >
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </label>
        <label>
          Constraints{' '}
          <select
            value={settings.constraints}
            onChange={(e) => newProblem({ ...settings, constraints: Number(e.target.value) })}
          >
            <option value={2}>2</option>
            <option value={3}>3</option>
            <option value={4}>4</option>
          </select>
        </label>
        <button type="button" onClick={() => newProblem()}>
          New problem
        </button>
        <span className="problem-id">Problem #{problem.seed}</span>
      </section>

      <section className="card problem" aria-label="The problem">
        <h2>Problem</h2>
        <div className="lp">
          {formatLP(problem.lp).map((line, k) => (
            <div key={k} className={k === 0 ? 'lp-objective' : ''}>
              {k === 0 ? line : line}
            </div>
          ))}
          <div>
            {problem.lp.objective.map((_, j) => `x${j + 1}`).join(', ')} {'>='} 0
          </div>
        </div>
      </section>

      <section className="card work" aria-live="polite">
        <div className="step-head">
          <span className="step-tag">{step.kind === 'done' ? 'Finished' : `Pivots so far: ${tutor.pivots}`}</span>
          <h2>{info.title}</h2>
          <p>{info.text}</p>
        </div>

        {lastSuccess && <div className="feedback success">{lastSuccess}</div>}

        {(step.kind === 'setup' || step.kind === 'pivot') && (
          <form onSubmit={checkGrid}>
            {step.kind === 'pivot' && (
              <TableauGrid
                columns={t.columns}
                values={current}
                highlightCol={step.col}
                highlightRow={step.row}
                caption="Current tableau (pivot entry outlined)"
              />
            )}
            <TableauGrid
              columns={t.columns}
              values={grid}
              editable
              onChange={editGrid}
              statuses={gridStatus}
              caption={step.kind === 'setup' ? 'Initial tableau' : 'New tableau after the pivot'}
            />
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
        )}

        {step.kind === 'entering' && (
          <>
            <TableauGrid columns={t.columns} values={current} onPickColumn={pickEntering} />
            <div className="actions">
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
            <div className="actions">
              <button type="button" className="secondary" onClick={() => pickLeaving('unbounded')}>
                It's unbounded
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
              feedback.messages[0]
            ) : (
              <ul>
                {feedback.messages.map((m, k) => (
                  <li key={k}>{m}</li>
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
            <details key={k} open={k === tutor.history.length - 1 && step.kind === 'done' ? false : undefined}>
              <summary>{h.label}</summary>
              <TableauGrid columns={h.tableau.columns} values={tableauAsText(h.tableau)} />
            </details>
          ))}
        </section>
      )}
    </main>
  );
}

function Solution({ tutor }: { tutor: TutorState }) {
  const t = tutor.tableau;
  const xb = basicSolution(t);
  const values = columnValues(t);
  const n = tutor.lp.objective.length;
  return (
    <div className="solution">
      <p>
        <strong>Basic solution:</strong> x<sub>B</sub> = ({xb.map((v) => v.name).join(', ')}) = (
        {xb.map((v) => v.value.toString()).join(', ')})
      </p>
      <p>
        <strong>Optimal point:</strong>{' '}
        {values
          .slice(1, n + 1)
          .map((v, j) => `x${j + 1} = ${v}`)
          .join(', ')}
      </p>
      <p>
        <strong>Minimum value:</strong> x0 = {t.rows[0][rhsIndex(t)].toString()}
      </p>
    </div>
  );
}
