// The feasible region of a 2-variable problem, with the corners the simplex method has visited so far.
// Each constraint line is labeled with the slack variable that is 0 along it, so students can match
// corners to tableaus: at a corner, the two variables on its lines are the nonbasic ones.

import type { Fraction } from '../engine/fraction';
import {
  chooseView,
  constraintLines,
  feasibleRegion,
  objectiveAt,
  type Point,
} from '../engine/geometry';
import type { LinearProgram } from '../engine/problem';

interface Props {
  lp: LinearProgram;
  /** Corners visited so far, in order (the first is the starting point). */
  path: Point[];
}

// Drawing area (SVG units). The SVG scales to its container.
const W = 440;
const H = 340;
const M = { left: 46, right: 18, top: 16, bottom: 40 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

const num = (f: Fraction) => Number(f.num) / Number(f.den);
const fmt = (f: Fraction) => f.toString();

/** About 5 evenly spaced "nice" ticks from 0 to max. */
function ticks(max: number): number[] {
  const raw = max / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 1e-9; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** The part of the line a·x + b·y = c inside [0, xMax] × [0, yMax], or null if it misses. */
function clipLine(a: number, b: number, c: number, xMax: number, yMax: number): [number, number][] | null {
  const pts: [number, number][] = [];
  const add = (x: number, y: number) => {
    const eps = 1e-9;
    if (x < -eps || x > xMax + eps || y < -eps || y > yMax + eps) return;
    if (!pts.some(([px, py]) => Math.abs(px - x) < 1e-7 && Math.abs(py - y) < 1e-7)) pts.push([x, y]);
  };
  if (b !== 0) {
    add(0, c / b);
    add(xMax, (c - a * xMax) / b);
  }
  if (a !== 0) {
    add(c / a, 0);
    add((c - b * yMax) / a, yMax);
  }
  return pts.length >= 2 ? [pts[0], pts[1]] : null;
}

export function RegionGraph({ lp, path }: Props) {
  const view = chooseView(lp, path);
  const xMax = num(view.xMax);
  const yMax = num(view.yMax);
  const sx = (x: number) => M.left + (x / xMax) * PW;
  const sy = (y: number) => M.top + PH - (y / yMax) * PH;
  const sp = (p: Point) => [sx(num(p.x)), sy(num(p.y))] as const;

  const region = feasibleRegion(lp, view);
  const lines = constraintLines(lp);
  // Constraints whose line is outside the window never touch the region shown, so say so.
  const offGraph = lines
    .filter((l) => !clipLine(num(l.a), num(l.b), num(l.c), xMax, yMax))
    .map((l) => (l.zeroVariable ? `${l.zeroVariable} = 0` : `row ${l.constraint}`));
  const current = path.at(-1);
  const xTicks = ticks(xMax);
  const yTicks = ticks(yMax);

  // Objective line through the current corner, and an arrow toward lower x0 (direction -c).
  let objective: { line: [number, number][] | null; arrow: [number, number, number, number] | null } | null = null;
  if (current) {
    const [c1, c2] = lp.objective.map(num);
    const value = num(objectiveAt(lp, current));
    const line = c1 === 0 && c2 === 0 ? null : clipLine(c1, c2, value, xMax, yMax);
    // Direction of decrease in screen units, scaled to a fixed length.
    const dx = -c1 * (PW / xMax);
    const dy = c2 * (PH / yMax); // screen y points down
    const len = Math.hypot(dx, dy);
    const [px, py] = sp(current);
    const arrow: [number, number, number, number] | null =
      len === 0 ? null : [px, py, px + (dx / len) * 46, py + (dy / len) * 46];
    objective = { line, arrow };
  }

  // Place a point's label in one of the four diagonal directions: away from the objective arrow if
  // possible, and always inside the plot so it never lands on the axis numbers.
  const arrowDir = objective?.arrow
    ? [objective.arrow[2] - objective.arrow[0], objective.arrow[3] - objective.arrow[1]]
    : [1, -1];
  const directions = [
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ].sort((a, b) => a[0] * arrowDir[0] + a[1] * arrowDir[1] - (b[0] * arrowDir[0] + b[1] * arrowDir[1]));
  const placeLabel = (x: number, y: number, text: string): { x: number; y: number; anchor: 'start' | 'end' } => {
    const w = text.length * 7;
    for (const [dx, dy] of directions) {
      const lx = x + dx * 10;
      const ly = y + dy * 10 + (dy > 0 ? 8 : 0);
      const fits =
        (dx > 0 ? lx + w <= M.left + PW - 2 : lx - w >= M.left + 4) && ly >= M.top + 10 && ly <= M.top + PH - 4;
      if (fits) return { x: lx, y: ly, anchor: dx > 0 ? 'start' : 'end' };
    }
    return { x: x + 10, y: y - 10, anchor: 'start' };
  };

  const describe = (p: Point) => `(x1, x2) = (${fmt(p.x)}, ${fmt(p.y)}), x0 = ${fmt(objectiveAt(lp, p))}`;

  return (
    <figure className="region-graph">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Feasible region with ${region.vertices.length} corners${
          path.length ? `; simplex path ${path.map((p) => `(${fmt(p.x)}, ${fmt(p.y)})`).join(' to ')}` : ''
        }`}
      >
        <defs>
          <marker id="rg-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="rg-path-head" />
          </marker>
          <marker id="rg-obj-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="rg-obj-head" />
          </marker>
          <clipPath id="rg-plot">
            <rect x={M.left} y={M.top} width={PW} height={PH} />
          </clipPath>
        </defs>

        {/* grid */}
        {xTicks.map((t) => (
          <line key={`gx${t}`} className="rg-grid" x1={sx(t)} x2={sx(t)} y1={M.top} y2={M.top + PH} />
        ))}
        {yTicks.map((t) => (
          <line key={`gy${t}`} className="rg-grid" x1={M.left} x2={M.left + PW} y1={sy(t)} y2={sy(t)} />
        ))}

        {/* feasible region */}
        {region.polygon.length >= 3 && (
          <polygon className="rg-region" points={region.polygon.map((p) => sp(p).join(',')).join(' ')} />
        )}

        {/* constraint lines, labeled by the variable that is 0 on them */}
        <g clipPath="url(#rg-plot)">
          {lines.map((l) => {
            const seg = clipLine(num(l.a), num(l.b), num(l.c), xMax, yMax);
            if (!seg) return null;
            return (
              <line
                key={l.constraint}
                className={l.zeroVariable ? 'rg-constraint' : 'rg-constraint rg-equality'}
                x1={sx(seg[0][0])}
                y1={sy(seg[0][1])}
                x2={sx(seg[1][0])}
                y2={sy(seg[1][1])}
              />
            );
          })}
          {objective?.line && (
            <line
              className="rg-objective"
              x1={sx(objective.line[0][0])}
              y1={sy(objective.line[0][1])}
              x2={sx(objective.line[1][0])}
              y2={sy(objective.line[1][1])}
            />
          )}
        </g>
        {lines.map((l) => {
          const seg = clipLine(num(l.a), num(l.b), num(l.c), xMax, yMax);
          if (!seg) return null;
          // Label the middle of the visible part, away from the corners (where the point labels go).
          const mid = [(seg[0][0] + seg[1][0]) / 2, (seg[0][1] + seg[1][1]) / 2];
          const x = Math.min(Math.max(sx(mid[0]), M.left + 28), M.left + PW - 28);
          const y = Math.min(Math.max(sy(mid[1]), M.top + 14), M.top + PH - 8);
          return (
            <text key={`lbl${l.constraint}`} className="rg-line-label" x={x} y={y} textAnchor="middle" dy="-6">
              {l.zeroVariable ? `${l.zeroVariable} = 0` : `row ${l.constraint}`}
            </text>
          );
        })}

        {/* axes (x2 = 0 along the bottom, x1 = 0 up the left side) */}
        <line className="rg-axis" x1={M.left} x2={M.left + PW} y1={M.top + PH} y2={M.top + PH} />
        <line className="rg-axis" x1={M.left} x2={M.left} y1={M.top} y2={M.top + PH} />
        {xTicks.map((t) => (
          <text key={`tx${t}`} className="rg-tick" x={sx(t)} y={M.top + PH + 16} textAnchor="middle">
            {t}
          </text>
        ))}
        {yTicks.map((t) => (
          <text key={`ty${t}`} className="rg-tick" x={M.left - 6} y={sy(t) + 4} textAnchor="end">
            {t}
          </text>
        ))}
        <text className="rg-axis-label" x={M.left + PW} y={H - 4} textAnchor="end">
          x1
        </text>
        <text className="rg-axis-label" x={12} y={M.top + 10} textAnchor="start">
          x2
        </text>

        {/* corners of the region */}
        {region.vertices.map((p, k) => {
          const [x, y] = sp(p);
          return (
            <circle key={`v${k}`} className="rg-vertex" cx={x} cy={y} r={4.5}>
              <title>{describe(p)}</title>
            </circle>
          );
        })}

        {/* objective direction */}
        {objective?.arrow && (
          <line
            className="rg-obj-arrow"
            x1={objective.arrow[0]}
            y1={objective.arrow[1]}
            x2={objective.arrow[2]}
            y2={objective.arrow[3]}
            markerEnd="url(#rg-obj-arrow)"
          />
        )}

        {/* simplex path */}
        {path.slice(1).map((p, k) => {
          const [x1, y1] = sp(path[k]);
          const [x2, y2] = sp(p);
          // Stop the arrow short of the point so the head stays visible.
          const len = Math.hypot(x2 - x1, y2 - y1);
          const shrink = len > 16 ? 9 / len : 0;
          return (
            <line
              key={`seg${k}`}
              className="rg-path"
              x1={x1}
              y1={y1}
              x2={x2 - (x2 - x1) * shrink}
              y2={y2 - (y2 - y1) * shrink}
              markerEnd="url(#rg-arrow)"
            />
          );
        })}
        {path.map((p, k) => {
          const [x, y] = sp(p);
          const isCurrent = k === path.length - 1;
          const text = k === 0 ? 'start' : String(k);
          const label = placeLabel(x, y, text);
          return (
            <g key={`p${k}`}>
              <circle className={isCurrent ? 'rg-current' : 'rg-visited'} cx={x} cy={y} r={isCurrent ? 7 : 5.5}>
                <title>
                  {k === 0 ? 'Start' : `After pivot ${k}`}: {describe(p)}
                </title>
              </circle>
              <text className="rg-point-label" x={label.x} y={label.y} textAnchor={label.anchor}>
                {text}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        {path.length === 0 ? (
          <span>The shaded area is the feasible region. Corners appear here as you pivot.</span>
        ) : (
          <span>
            Path: {path.map((p) => `(${fmt(p.x)}, ${fmt(p.y)})`).join(' → ')}
            {current && <> · x0 = {fmt(objectiveAt(lp, current))}</>}
          </span>
        )}
        {region.cutOff && <span> The region continues past the edge of the graph.</span>}
        {offGraph.length > 0 && (
          <span>
            {offGraph.join(' and ')} {offGraph.length === 1 ? 'is' : 'are'} off the graph: those constraints
            don't limit this region.
          </span>
        )}
        <span className="rg-key">
          <span className="rg-key-item">
            <span className="rg-swatch rg-swatch-current" aria-hidden="true" /> current corner
          </span>
          <span className="rg-key-item">
            <span className="rg-swatch rg-swatch-obj" aria-hidden="true" /> x0 decreases this way
          </span>
        </span>
      </figcaption>
    </figure>
  );
}
