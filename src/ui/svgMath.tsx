// Math typography inside SVG text: the subscript is a smaller tspan shifted down, and the next piece
// shifts back up.

import type { ReactNode } from 'react';
import { mathPieces } from './math';

export function svgMath(text: string): ReactNode {
  const out: ReactNode[] = [];
  let lowered = false; // true right after a subscript, so the next piece moves back up
  mathPieces(text).forEach((p, k) => {
    const up = lowered ? '-0.3em' : undefined;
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
        <tspan key={`${k}i`} fontSize="0.72em" dy="0.3em">
          {p.index}
        </tspan>,
      );
      lowered = true;
    }
  });
  return out;
}
