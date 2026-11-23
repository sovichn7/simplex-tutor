// Math typography inside SVG text: the subscript is a smaller tspan shifted down, and the next piece
// shifts back up.

import type { ReactNode } from 'react';
import { mathPieces } from './math';

// A tspan's dy in "em" uses that tspan's own font size. The subscript is smaller, so it moves down
// SUB_SIZE × SUB_SHIFT of the label's size, and the next (full-size) piece must move up exactly that much.
const SUB_SIZE = 0.72;
const SUB_SHIFT = 0.42;
const DOWN = `${SUB_SHIFT}em`;
const UP = `${-(SUB_SIZE * SUB_SHIFT).toFixed(4)}em`;

export function svgMath(text: string): ReactNode {
  const out: ReactNode[] = [];
  let lowered = false; // true right after a subscript, so the next piece moves back up
  mathPieces(text).forEach((p, k) => {
    const up = lowered ? UP : undefined;
    if (p.kind === 'text') {
      out.push(
        <tspan key={k} dy={up}>
          {p.text}
        </tspan>,
      );
      lowered = false;
    } else {
      out.push(
        <tspan key={`${k}v`} className="svg-var" dy={up}>
          {p.letter}
        </tspan>,
        <tspan key={`${k}i`} fontSize={`${SUB_SIZE}em`} dy={DOWN}>
          {p.index}
        </tspan>,
      );
      lowered = true;
    }
  });
  return out;
}
