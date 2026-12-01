// The feasible region of a 2-variable problem, with the corners the simplex method has visited so far.
// Each constraint line is labeled with the slack variable that is 0 along it, so students can match
// corners to tableaus: at a corner, the two variables on its lines are the nonbasic ones.
// For two-phase problems, the Phase I part of the path is dashed: the temporary variables y let it
// pass through points outside the region, until x0 = y1 + ... + yk reaches 0.

import type { Fraction } from '../engine/fraction';
import {
  chooseView,
  constraintLines,
  feasibleRegion,
  improvingDirection,
  isFeasible,
  objectiveAt,
  outwardNormals,
  type PathPoint,
  type Point,
} from '../engine/geometry';
import type { LinearProgram } from '../engine/problem';
import { MathText, Var } from './MathText';
import { svgMath } from './svgMath';
import { ticks } from './ticks';

interface Props {
  lp: LinearProgram;
  /** Points visited so far, in order (the first is the starting point). */
  path: PathPoint[];
  /** True for two-phase problems: explains the Phase I part of the path. */
  twoPhase?: boolean;
  /**
   * Two-phase problems: the phase the student is in. Phase II can start at the last Phase I point and
   * end there with no pivots, so the path alone can't tell that Phase II has started.
   */
  phase?: 1 | 2;
  /** The current tableau's x0 (row 0's RHS), shown for Phase II before its first pivot. */
  x0?: Fraction;
}

// Drawing area (SVG units). The SVG scales to its container.
const W = 440;
const H = 340;
const M = { left: 46, right: 18, top: 16, bottom: 40 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

const num = (f: Fraction) => Number(f.num) / Number(f.den);
/** Numbers as shown on the graph, with a true minus sign (−3). */
const fmt = (f: Fraction) => f.toString().replace(/^-/, '−');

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

/**
 * An SVG path for the cone spanned by unit directions `dirs` (screen units), drawn as a wedge of radius r
 * at `apex`. The cone is everything except the largest gap between the directions; if no gap is wider
 * than a half-turn, it's the whole plane.
 */
function conePath(apex: readonly [number, number], dirs: [number, number][], r: number): string | null {
  const angles = dirs.filter(([x, y]) => x !== 0 || y !== 0).map(([x, y]) => Math.atan2(y, x));
  if (angles.length === 0) return null;
  angles.sort((a, b) => a - b);
  const [ax, ay] = apex;
  const at = (t: number) => `${(ax + r * Math.cos(t)).toFixed(2)} ${(ay + r * Math.sin(t)).toFixed(2)}`;
  // Find the largest gap between neighboring directions (going around the circle).
  let gapEnd = 0;
  let gap = -1;
  for (let i = 0; i < angles.length; i++) {
    const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI;
    if (next - angles[i] > gap) {
      gap = next - angles[i];
      gapEnd = (i + 1) % angles.length;
    }
  }
  const span = 2 * Math.PI - gap;
  if (gap < Math.PI - 1e-9) {
    // The directions surround the corner: the cone is the whole plane.
    return `M ${ax - r} ${ay} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
  }
  const start = angles[gapEnd];
  if (span < 1e-9) return `M ${ax} ${ay} L ${at(start)}`; // a single ray
  const large = span > Math.PI ? 1 : 0;
  return `M ${ax} ${ay} L ${at(start)} A ${r} ${r} 0 ${large} 1 ${at(start + span)} Z`;
}

export function RegionGraph({ lp, path, twoPhase = false, phase, x0 }: Props) {
  const view = chooseView(lp, path);
  const xMax = num(view.xMax);
  const yMax = num(view.yMax);
  const sx = (x: number) => M.left + (x / xMax) * PW;
  const sy = (y: number) => M.top + PH - (y / yMax) * PH;
  const sp = (p: Point) => [sx(num(p.x)), sy(num(p.y))] as const;
  // A normal or objective direction on screen. Directions like these transform so they stay at right
  // angles to their lines even when the two axes have different scales.
  const screenDir = (d: Point): [number, number] => {
    const v: [number, number] = [num(d.x) * (xMax / PW), -num(d.y) * (yMax / PH)];
    const len = Math.hypot(v[0], v[1]);
    return len === 0 ? [0, 0] : [v[0] / len, v[1] / len];
  };

  const region = feasibleRegion(lp, view);
  const lines = constraintLines(lp);
  // Constraints whose line is outside the window never touch the region shown, so say so.
  const offGraph = lines
    .filter((l) => !clipLine(num(l.a), num(l.b), num(l.c), xMax, yMax))
    .map((l) => (l.zeroVariable ? `${l.zeroVariable} = 0` : `row ${l.constraint}`));
  const current = path.at(-1);
  const inPhase1 = twoPhase ? (phase ?? current?.phase ?? 1) === 1 : false;
  const infeasible = region.vertices.length === 0 && region.polygon.length === 0;
  const xTicks = ticks(xMax);
  const yTicks = ticks(yMax);

  // An arrow from the current corner toward better x0: lower for min (direction -c), higher for max (+c).
  let objective: { arrow: [number, number, number, number] | null } | null = null;
  // In Phase I the true objective isn't what's being minimized, so don't draw it yet.
  if (current && !inPhase1) {
    // The direction that improves x0 (-c for min, +c for max), drawn like the cone normals so the
    // student can see whether it points into the current corner's cone.
    const [dx, dy] = screenDir(improvingDirection(lp));
    const [px, py] = sp(current);
    const arrow: [number, number, number, number] | null =
      dx === 0 && dy === 0 ? null : [px, py, px + dx * 46, py + dy * 46];
    objective = { arrow };
  }

  // Point labels: try the four diagonals, then straight right or left. Skip any spot that covers
  // another point or label, and stay inside the plot so labels never land on the axis numbers.
  // The current point's label goes on the side away from the objective arrow.
  type Box = [number, number, number, number]; // left, top, right, bottom
  const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const arrowDir = objective?.arrow
    ? [objective.arrow[2] - objective.arrow[0], objective.arrow[3] - objective.arrow[1]]
    : [1, -1];
  const diagonals = [
    [1, -1],
    [1, 1],
    [-1, -1],
    [-1, 1],
  ];
  const awayFromArrow = [...diagonals].sort(
    (a, b) => a[0] * arrowDir[0] + a[1] * arrowDir[1] - (b[0] * arrowDir[0] + b[1] * arrowDir[1]),
  );
  const circles: Box[] = path.map((p) => {
    const [x, y] = sp(p);
    return [x - 7, y - 7, x + 7, y + 7];
  });
  const taken: Box[] = [];
  const placeLabel = (k: number, text: string): { x: number; y: number; anchor: 'start' | 'end' } => {
    const [x, y] = sp(path[k]);
    const w = text.length * 7;
    const order = [...(k === path.length - 1 && objective?.arrow ? awayFromArrow : diagonals), [1, 0], [-1, 0]];
    let fallback: { x: number; y: number; anchor: 'start' | 'end' } | null = null;
    for (const [dx, dy] of order) {
      const lx = x + dx * 10;
      const ly = dy === 0 ? y + 4 : y + dy * 10 + (dy > 0 ? 8 : 0);
      const box: Box = dx > 0 ? [lx, ly - 10, lx + w, ly + 2] : [lx - w, ly - 10, lx, ly + 2];
      const inPlot = box[0] >= M.left + 2 && box[2] <= M.left + PW - 2 && box[1] >= M.top && box[3] <= M.top + PH + 8;
      if (!inPlot) continue;
      const label = { x: lx, y: ly, anchor: dx > 0 ? ('start' as const) : ('end' as const) };
      fallback ??= label;
      // A label must also sit closer to its own point than to any other, so it's clear which it names.
      const cx = (box[0] + box[2]) / 2;
      const cy = (box[1] + box[3]) / 2;
      const own = Math.hypot(cx - x, cy - y);
      const nearest = path.every((q, j) => {
        if (j === k) return true;
        const [qx, qy] = sp(q);
        return (qx === x && qy === y) || Math.hypot(cx - qx, cy - qy) > own;
      });
      const clear =
        nearest && !taken.some((b) => overlaps(box, b)) && !circles.some((c, j) => j !== k && overlaps(box, c));
      if (clear) {
        taken.push(box);
        return label;
      }
    }
    return fallback ?? { x: x + 10, y: y - 10, anchor: 'start' };
  };
  // The current point's label is placed first, since it matters most; then the rest in path order.
  const pointLabels: { text: string; x: number; y: number; anchor: 'start' | 'end' }[] = new Array(path.length);
  const labelText = (k: number) => (path[k].pivot === 0 ? 'start' : String(path[k].pivot));
  const placing = path.map((_, k) => k);
  if (placing.length) placing.unshift(placing.pop()!);
  for (const k of placing) pointLabels[k] = { text: labelText(k), ...placeLabel(k, labelText(k)) };
  taken.push(...circles);
  // Line labels also stay off the corners and their cones.
  const CONE_R = 24;
  for (const v of region.vertices) {
    const [x, y] = sp(v);
    taken.push([x - CONE_R, y - CONE_R, x + CONE_R, y + CONE_R]);
  }
  /**
   * Where to put a constraint line's label: beside the middle of its visible part, on the side where the
   * line falls away (up and right of a line going down, up and left of a line going up), so the line never
   * runs through the text. If that spot is taken, slide along the line, then try a little higher or below.
   */
  type LineLabel = { x: number; y: number; anchor: 'start' | 'middle' | 'end' };
  // Every visible constraint line on screen, so a label can stay off all of them.
  const screenSegments = lines
    .map((l) => clipLine(num(l.a), num(l.b), num(l.c), xMax, yMax))
    .filter((seg): seg is [number, number][] => seg !== null)
    .map((seg) => seg.map(([a, b]) => [sx(a), sy(b)] as const));
  const touchesLine = (box: Box) =>
    screenSegments.some(([[x1, y1], [x2, y2]]) => {
      for (let k = 0; k <= 60; k++) {
        const x = x1 + ((x2 - x1) * k) / 60;
        const y = y1 + ((y2 - y1) * k) / 60;
        if (x > box[0] - 2 && x < box[2] + 2 && y > box[1] - 2 && y < box[3] + 2) return true;
      }
      return false;
    });
  const lineLabelAt = (seg: [number, number][], text: string): LineLabel => {
    const w = text.length * 7.2;
    const dx = sx(seg[1][0]) - sx(seg[0][0]);
    const dy = sy(seg[1][1]) - sy(seg[0][1]);
    const flat = Math.abs(dy) < Math.abs(dx) * 0.08;
    const steep = Math.abs(dx) < Math.abs(dy) * 0.08;
    // Screen y grows downward, so dx * dy > 0 means the line goes down to the right.
    const anchor: LineLabel['anchor'] = flat ? 'middle' : steep || dx * dy > 0 ? 'start' : 'end';
    const offsetX = anchor === 'start' ? 6 : anchor === 'end' ? -6 : 0;
    const offsetY = steep ? 4 : -7;
    let best: LineLabel | null = null;
    for (const lift of [0, -14, 18]) {
      for (const t of [0.5, 0.35, 0.65, 0.2, 0.8, 0.12, 0.88]) {
        const px = sx(seg[0][0] + (seg[1][0] - seg[0][0]) * t) + offsetX;
        const py = sy(seg[0][1] + (seg[1][1] - seg[0][1]) * t) + offsetY + lift;
        const left = anchor === 'start' ? px : anchor === 'end' ? px - w : px - w / 2;
        // Keep the whole label inside the plot.
        const shift = Math.max(0, M.left + 4 - left) - Math.max(0, left + w - (M.left + PW - 4));
        const x = px + shift;
        const y = Math.min(Math.max(py, M.top + 14), M.top + PH - 6);
        const label = { x, y, anchor };
        best ??= label;
        const box: Box = [left + shift, y - 13, left + shift + w, y + 4];
        if (!taken.some((b) => overlaps(box, b)) && !touchesLine(box)) {
          taken.push(box);
          return label;
        }
      }
    }
    return best!;
  };

  const describe = (p: Point) => `(x1, x2) = (${fmt(p.x)}, ${fmt(p.y)}), x0 = ${fmt(objectiveAt(lp, p))}`;
  const describeStep = (p: PathPoint) => {
    const when = p.pivot === 0 ? 'Start' : `After pivot ${p.pivot}`;
    const where = `(x1, x2) = (${fmt(p.x)}, ${fmt(p.y)})`;
    if (p.phase !== 1) return `${when}: ${where}, x0 = ${fmt(p.x0)}`;
    const inside = isFeasible(lp, p) ? 'inside the region' : 'outside the region';
    return `Phase I, ${when.toLowerCase()}: ${where}, ${inside}. Phase I x0 = ${fmt(p.x0)}`;
  };
  const pt = (p: Point) => `(${fmt(p.x)}, ${fmt(p.y)})`;
  const phase1 = path.filter((p) => p.phase === 1);
  const phase2 = path.filter((p) => p.phase === 2);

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
          <marker id="rg-arrow-p1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="rg-path-head-p1" />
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
        {/* With an equality constraint, the region can be just a segment of a line. */}
        {region.polygon.length === 2 && (
          <polyline className="rg-region-line" points={region.polygon.map((p) => sp(p).join(',')).join(' ')} />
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
        </g>
        {lines.map((l) => {
          const seg = clipLine(num(l.a), num(l.b), num(l.c), xMax, yMax);
          if (!seg) return null;
          const text = l.zeroVariable ? `${l.zeroVariable} = 0` : `row ${l.constraint}`;
          const { x, y, anchor } = lineLabelAt(seg, text);
          return (
            <text key={`lbl${l.constraint}`} className="rg-line-label" x={x} y={y} textAnchor={anchor}>
              {svgMath(text)}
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
          {svgMath('x1')}
        </text>
        <text className="rg-axis-label" x={12} y={M.top + 10} textAnchor="start">
          {svgMath('x2')}
        </text>

        {/* optimality cones: a corner is optimal when the arrow points into its cone. Not clipped to the
            plot, since a corner on an axis has a cone that points out past the axis. */}
        <g>
          {region.vertices.map((p, k) => {
            const d = conePath(sp(p), outwardNormals(lp, p).map(screenDir), CONE_R);
            if (!d) return null;
            const isCurrent = current !== undefined && current.x.equals(p.x) && current.y.equals(p.y);
            return <path key={`cone${k}`} className={isCurrent ? 'rg-cone rg-cone-current' : 'rg-cone'} d={d} />;
          })}
        </g>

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
          const p1 = p.phase === 1;
          const [x1, y1] = sp(path[k]);
          const [x2, y2] = sp(p);
          // Stop the arrow short of the point so the head stays visible. Very short steps get no head,
          // since it would cover the points.
          const len = Math.hypot(x2 - x1, y2 - y1);
          const short = len < 26;
          const shrink = short ? 0 : 9 / len;
          return (
            <line
              key={`seg${k}`}
              className={p1 ? 'rg-path rg-path-p1' : 'rg-path'}
              x1={x1}
              y1={y1}
              x2={x2 - (x2 - x1) * shrink}
              y2={y2 - (y2 - y1) * shrink}
              markerEnd={short ? undefined : p1 ? 'url(#rg-arrow-p1)' : 'url(#rg-arrow)'}
            />
          );
        })}
        {path.map((p, k) => {
          const [x, y] = sp(p);
          const isCurrent = k === path.length - 1;
          const { text, ...label } = pointLabels[k];
          const outside = p.phase === 1 && !isFeasible(lp, p);
          const cls = isCurrent ? 'rg-current' : outside ? 'rg-outside' : p.phase === 1 ? 'rg-visited-p1' : 'rg-visited';
          return (
            <g key={`p${k}`}>
              <circle className={cls} cx={x} cy={y} r={isCurrent ? 7 : 5.5}>
                <title>{describeStep(p)}</title>
              </circle>
              <text className="rg-point-label" x={label.x} y={label.y} textAnchor={label.anchor}>
                {text}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        {infeasible ? (
          <span>
            No point satisfies every constraint, so there is no feasible region.
            {path.length > 0 && ' Phase I will end with x0 > 0.'}
          </span>
        ) : path.length === 0 ? (
          <span>
            The shaded area is the feasible region. Its corners are the extreme points, which are exactly the
            basic feasible solutions (BFS). Each pivot moves to an adjacent BFS. Your path is drawn here{' '}
            {twoPhase ? 'once you finish the Phase I tableau.' : 'as you go.'}
          </span>
        ) : twoPhase ? (
          <>
            <span>
              Phase I: {phase1.map(pt).join(' → ')}
              {inPhase1 && current && (
                <>
                  {' '}
                  · Phase I <Var name="x0" /> = {fmt(current.x0)}
                </>
              )}
            </span>
            {!inPhase1 && current && (phase2.length > 0 || x0) && (
              <span>
                Phase II: {[phase1[phase1.length - 1], ...phase2].map(pt).join(' → ')} · <Var name="x0" /> ={' '}
                {fmt(phase2.length > 0 || !x0 ? current.x0 : x0)}
              </span>
            )}
          </>
        ) : (
          <span>
            Path: {path.map(pt).join(' → ')}
            {current && (
              <>
                {' '}
                · <Var name="x0" /> = {fmt(objectiveAt(lp, current))}
              </>
            )}
          </span>
        )}
        {twoPhase && inPhase1 && !infeasible && (
          <span>
            In Phase I the path can leave the region: the temporary variables <var className="math-var">y</var> make
            up the difference. Once Phase I <Var name="x0" /> = 0, every <var className="math-var">y</var> is 0 and the
            point is feasible.
          </span>
        )}
        {region.vertices.length > 0 && (
          <span>
            The wedge at each extreme point is its normal cone: all nonnegative combinations of the outward
            normals of the constraints that are active (tight) there. A BFS is optimal exactly when the improving
            direction, {lp.goal === 'max' ? '' : '−'}
            <var className="math-var">c</var> for a {lp.goal === 'max' ? 'max' : 'min'} problem, lies in
            its normal cone. The arrow at the current BFS shows that direction.
          </span>
        )}
        {region.cutOff && <span> The region continues past the edge of the graph.</span>}
        {offGraph.length > 0 && (
          <span>
            <MathText text={offGraph.join(' and ')} /> {offGraph.length === 1 ? 'is' : 'are'} off the graph:{' '}
            {offGraph.length === 1 ? "that constraint doesn't" : "those constraints don't"} limit this region.
          </span>
        )}
        <span className="rg-key">
          <span className="rg-key-item">
            <span className="rg-swatch rg-swatch-current" aria-hidden="true" /> {inPhase1 ? 'current point' : 'current BFS'}
          </span>
          {region.vertices.length > 0 && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-cone" aria-hidden="true" /> normal cone
            </span>
          )}
          {twoPhase && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-p1" aria-hidden="true" /> Phase I path
            </span>
          )}
          {twoPhase && path.some((p) => p.phase === 1 && !isFeasible(lp, p)) && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-outside" aria-hidden="true" /> outside the region
            </span>
          )}
          {objective?.arrow && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-obj" aria-hidden="true" /> improving direction {lp.goal === 'max' ? '' : '−'}
              <var className="math-var">c</var> (<Var name="x0" /> {lp.goal === 'max' ? 'increases' : 'decreases'})
            </span>
          )}
        </span>
      </figcaption>
    </figure>
  );
}
