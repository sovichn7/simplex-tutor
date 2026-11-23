// The problem typeset like the textbook: "min" (or "max") and "s.t.", with each variable's terms
// lined up in a column, ≤ / ≥ / = signs in a column, and right-hand sides right-aligned.

import type { Fraction } from '../engine/fraction';
import type { LinearProgram } from '../engine/problem';
import { Var } from './MathText';

const MINUS = '−';

/** The cells for one row of terms: an operator cell and a term cell per variable. */
function termCells(coefficients: readonly Fraction[], rowKey: string) {
  let started = false;
  return coefficients.flatMap((c, j) => {
    if (c.isZero()) return [<span key={`${rowKey}o${j}`} />, <span key={`${rowKey}t${j}`} />];
    const negative = c.isNegative();
    // Between terms the sign is an operator (x₁ − 3x₂); on the first term it belongs to the term (−6x₁).
    const op = started ? (negative ? MINUS : '+') : '';
    const lead = !started && negative ? MINUS : '';
    started = true;
    const abs = negative ? c.neg() : c;
    const text = abs.toString();
    const coef = lead + (text === '1' ? '' : text.includes('/') ? `(${text})` : text);
    return [
      <span key={`${rowKey}o${j}`} className="lp-op">
        {op}
      </span>,
      <span key={`${rowKey}t${j}`} className="lp-term">
        {coef}
        <Var name={`x${j + 1}`} />
      </span>,
    ];
  });
}

const SIGN = { '<=': '≤', '>=': '≥', '=': '=' } as const;
const number = (f: Fraction) => (f.isNegative() ? MINUS + f.neg().toString() : f.toString());

export function ProblemView({ lp }: { lp: LinearProgram }) {
  const n = lp.objective.length;
  const allZero = lp.objective.every((c) => c.isZero());
  return (
    <div className="lp" style={{ gridTemplateColumns: `auto repeat(${n}, auto auto) auto auto` }}>
      <span className="lp-label">{lp.goal === 'max' ? 'max' : 'min'}</span>
      {allZero ? (
        <span className="lp-term" style={{ gridColumn: `span ${2 * n}` }}>
          0
        </span>
      ) : (
        termCells(lp.objective, 'obj')
      )}
      <span />
      <span />

      {lp.constraints.map((c, i) => (
        <div className="lp-row" key={i}>
          <span className="lp-label">{i === 0 ? 's.t.' : ''}</span>
          {termCells(c.coefficients, `c${i}`)}
          <span className="lp-sign">{SIGN[c.sense]}</span>
          <span className="lp-rhs">{number(c.rhs)}</span>
        </div>
      ))}

      <span className="lp-label" />
      <span className="lp-nonneg" style={{ gridColumn: `span ${2 * n + 2}` }}>
        {lp.objective.map((_, j) => (
          <span key={j}>
            {j > 0 && ', '}
            <Var name={`x${j + 1}`} />
          </span>
        ))}{' '}
        ≥ 0
      </span>
    </div>
  );
}
