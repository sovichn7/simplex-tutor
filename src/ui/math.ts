// Math typography for display: variables like x1, y2 become italic x with a subscript (x₁), and
// <= / >= become ≤ / ≥, and a spaced " - " becomes a minus sign. Only for text the app shows; students still type plain text.

// A variable (x0, x12, y3; may follow a coefficient, as in 3x1) or an inequality sign.
const TOKEN = /(?<![A-Za-z])([xy])(\d+)\b|<=|>=/g;

export type MathPiece = { kind: 'text'; text: string } | { kind: 'var'; letter: string; index: string };

/** Split text into plain pieces and variables, with <= and >= already turned into ≤ and ≥. */
export function mathPieces(text: string): MathPiece[] {
  const out: MathPiece[] = [];
  let last = 0;
  const push = (t: string) => {
    if (!t) return;
    const prev = out.at(-1);
    if (prev?.kind === 'text') prev.text += t;
    else out.push({ kind: 'text', text: t });
  };
  for (const m of text.matchAll(TOKEN)) {
    push(text.slice(last, m.index));
    if (m[0] === '<=') push('≤');
    else if (m[0] === '>=') push('≥');
    else out.push({ kind: 'var', letter: m[1], index: m[2] });
    last = m.index + m[0].length;
  }
  push(text.slice(last));
  // A spaced hyphen between terms is a minus sign: "x0 - cx" reads x₀ − cx.
  for (const p of out) if (p.kind === 'text') p.text = p.text.replaceAll(' - ', ' − ');
  return out;
}
