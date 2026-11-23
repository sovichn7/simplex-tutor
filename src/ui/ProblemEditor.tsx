// Lets a student type in their own problem (min c·x, with x >= 0), instead of using a generated one.

import { useState, type FormEvent } from 'react';
import {
  checkCustomProblem,
  MAX_CONSTRAINTS,
  MAX_VARIABLES,
  readCustomProblem,
  type CustomInput,
} from '../engine/custom';
import { Fraction } from '../engine/fraction';
import type { LinearProgram, Sense } from '../engine/problem';
import type { Goal } from '../engine/tableau';
import { Var } from './MathText';

interface Props {
  /** What the boxes start with (e.g. the problem on screen). */
  initial: CustomInput;
  onStart: (lp: LinearProgram, kind: 'standard' | 'two-phase') => void;
  onCancel: () => void;
}

const range = (n: number) => Array.from({ length: n }, (_, k) => k);
const resize = (values: string[], n: number) => range(n).map((j) => values[j] ?? '');

export function ProblemEditor({ initial, onStart, onCancel }: Props) {
  const [input, setInput] = useState<CustomInput>(initial);
  const [messages, setMessages] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const n = input.objective.length;
  const m = input.constraints.length;

  function setSize(vars: number, rows: number) {
    setInput((inp) => ({
      ...inp,
      objective: resize(inp.objective, vars),
      constraints: range(rows).map((i) => {
        const c = inp.constraints[i] ?? { coefficients: [], sense: '<=' as Sense, rhs: '' };
        return { ...c, coefficients: resize(c.coefficients, vars) };
      }),
    }));
  }
  const setObjective = (j: number, v: string) =>
    setInput((inp) => ({ ...inp, objective: inp.objective.map((x, k) => (k === j ? v : x)) }));
  const setConstraint = (i: number, change: Partial<CustomInput['constraints'][number]>) =>
    setInput((inp) => ({ ...inp, constraints: inp.constraints.map((c, k) => (k === i ? { ...c, ...change } : c)) }));
  const setCoefficient = (i: number, j: number, v: string) =>
    setConstraint(i, { coefficients: input.constraints[i].coefficients.map((x, k) => (k === j ? v : x)) });

  function start(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    const read = readCustomProblem(input);
    if (!read.ok) {
      setMessages(read.messages);
      return;
    }
    const check = checkCustomProblem(read.lp);
    if (!check.ok) {
      setMessages([check.message]);
      return;
    }
    onStart(read.lp, check.kind);
  }

  // After a Start attempt, outline boxes that aren't numbers.
  const bad = (text: string) => tried && text.trim() !== '' && Fraction.parse(text) === null;
  const box = (key: string, value: string, onChange: (v: string) => void, label: string) => (
    <td key={key} className={bad(value) ? 'cell-error' : undefined}>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
      />
    </td>
  );

  return (
    <section className="card editor" aria-label="Enter your own problem">
      <h2>Your own problem</h2>
      <p className="hint">
        Choose min or max and type the coefficients. Every variable is ≥ 0. Leave a box blank for 0, and type
        fractions as 0.5 or 1/2. The app sets up the tableau steps, and uses the two-phase method if it needs to.
      </p>
      <form onSubmit={start}>
        <div className="editor-size">
          <label>
            Variables{' '}
            <select value={n} onChange={(e) => setSize(Number(e.target.value), m)}>
              {range(MAX_VARIABLES - 1).map((k) => (
                <option key={k} value={k + 2}>
                  {k + 2}
                </option>
              ))}
            </select>
          </label>
          <label>
            Constraints{' '}
            <select value={m} onChange={(e) => setSize(n, Number(e.target.value))}>
              {range(MAX_CONSTRAINTS).map((k) => (
                <option key={k} value={k + 1}>
                  {k + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="tableau-scroll">
          <table className="tableau editor-grid">
            <thead>
              <tr>
                <th className="row-label" />
                {range(n).map((j) => (
                  <th key={j} scope="col">
                    <Var name={`x${j + 1}`} />
                  </th>
                ))}
                <th scope="col" />
                <th scope="col">RHS</th>
              </tr>
            </thead>
            <tbody>
              <tr className="editor-objective">
                <th className="row-label" scope="row">
                  <select
                    value={input.goal ?? 'min'}
                    aria-label="Minimize or maximize"
                    onChange={(e) => setInput((inp) => ({ ...inp, goal: e.target.value as Goal }))}
                  >
                    <option value="min">min</option>
                    <option value="max">max</option>
                  </select>
                </th>
                {input.objective.map((v, j) => box(`c${j}`, v, (t) => setObjective(j, t), `Objective coefficient of x${j + 1}`))}
                <td />
                <td />
              </tr>
              {input.constraints.map((c, i) => (
                <tr key={i}>
                  <th className="row-label" scope="row">
                    {i + 1}
                  </th>
                  {c.coefficients.map((v, j) =>
                    box(`a${j}`, v, (t) => setCoefficient(i, j, t), `Constraint ${i + 1}, coefficient of x${j + 1}`),
                  )}
                  <td>
                    <select
                      value={c.sense}
                      aria-label={`Constraint ${i + 1} sign`}
                      onChange={(e) => setConstraint(i, { sense: e.target.value as Sense })}
                    >
                      <option value="<=">≤</option>
                      <option value=">=">≥</option>
                      <option value="=">=</option>
                    </select>
                  </td>
                  {box('rhs', c.rhs, (t) => setConstraint(i, { rhs: t }), `Constraint ${i + 1}, right-hand side`)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {messages.length > 0 && (
          <div className="feedback error" role="alert">
            {messages.length === 1 ? (
              messages[0]
            ) : (
              <ul>
                {messages.map((msg, k) => (
                  <li key={k}>{msg}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="actions">
          <button type="submit">Start this problem</button>
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
