// Typeset variables (x₁) and inequality signs (≤ ≥) in text the app shows. See math.ts.

import { Fragment } from 'react';
import { mathPieces } from './math';

/** One variable, e.g. <Var name="x3" /> shows x₃. Names that aren't variables are shown as they are. */
export function Var({ name }: { name: string }) {
  const m = /^([xy])(\d+)$/.exec(name);
  if (!m) return <>{name}</>;
  return (
    <var className="math-var">
      {m[1]}
      <sub>{m[2]}</sub>
    </var>
  );
}

/** Text with its variables and inequality signs typeset. */
export function MathText({ text }: { text: string }) {
  return (
    <>
      {mathPieces(text).map((p, k) =>
        p.kind === 'text' ? <Fragment key={k}>{p.text}</Fragment> : <Var key={k} name={p.letter + p.index} />,
      )}
    </>
  );
}
