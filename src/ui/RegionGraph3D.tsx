// The feasible region of a 3-variable problem as a solid you can turn, with the corners the simplex method
// has visited. Each face lies on a constraint plane, labeled by the variable that is 0 on it (its slack),
// so students can match corners to tableaus: at a corner, the three variables on its faces are nonbasic.
// Drawn in plain SVG (no 3D library), so the one-file app stays small and works offline.

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Fraction } from '../engine/fraction';
import {
  chooseView3,
  feasibleRegion3,
  improvingDirection3,
  isFeasible3,
  objectiveAt3,
  outwardNormals3,
  type PathPoint3,
  type Vec3,
} from '../engine/geometry3d';
import type { LinearProgram } from '../engine/problem';
import { MathText, Var } from './MathText';
import { clampPitch, convexHull2, DEFAULT_CAMERA, project, projectDirection, type Camera } from './projection3d';
import { svgMath } from './svgMath';

interface Props {
  lp: LinearProgram;
  /** Points visited so far, in order (the first is the starting point). */
  path: PathPoint3[];
  /** True for two-phase problems. */
  twoPhase?: boolean;
  /** Two-phase problems: the phase the student is in (Phase II can start with no pivots). */
  phase?: 1 | 2;
  /** The current tableau's x0, shown for Phase II before its first pivot. */
  x0?: Fraction;
}

// The picture is sized to what the drawing can reach from any angle: the axis labels stay within 0.86 box
// units of the center sideways and 1.0 up or down, so the frame hugs that and the graph fills its card.
const SCALE = 168;
const W = 344;
const H = 370;
const CENTER: [number, number] = [W / 2, H / 2 + 2];
const STEP = Math.PI / 12; // 15° per button press or arrow key
const CONE_R = 0.15; // length of each cone's edges, in box units (about 25 pixels)

const num = (f: Fraction) => Number(f.num) / Number(f.den);
/** Numbers as shown, with a true minus sign. */
const fmt = (f: Fraction) => f.toString().replace(/^-/, '−');
const pt = (p: Vec3) => `(${p.map(fmt).join(', ')})`;

export function RegionGraph3D({ lp, path, twoPhase = false, phase, x0 }: Props) {
  const [cam, setCam] = useState<Camera>(DEFAULT_CAMERA);
  const drag = useRef<{ x: number; y: number; mouse: boolean } | null>(null);

  const box = chooseView3(lp, path.map((p) => p.point));
  const M = box.map(num);
  const region = feasibleRegion3(lp, box);
  const unit = (p: Vec3): [number, number, number] => [num(p[0]) / M[0], num(p[1]) / M[1], num(p[2]) / M[2]];
  const P = (u: readonly [number, number, number]) => project(u, cam, CENTER, SCALE);
  const at = (p: Vec3) => P(unit(p));

  const current = path.at(-1);
  const inPhase1 = twoPhase ? (phase ?? current?.phase ?? 1) === 1 : false;
  const infeasible = region.corners.length === 0;
  const corners = region.corners.map((c) => ({ ...c, s: at(c.point) }));

  // Faces, far ones first so nearer ones are drawn on top.
  const faces = region.faces
    .map((f) => {
      const pts = f.corners.map((i) => corners[i].s);
      const depth = pts.reduce((s, p) => s + p.depth, 0) / pts.length;
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      return { f, pts, depth, cx, cy };
    })
    .sort((a, b) => b.depth - a.depth);

  // The improving direction (−c for min, +c for max), drawn from the current corner. In box units a
  // gradient direction scales by each axis' size, the same way the 2D graph draws it.
  let arrow: [number, number, number, number] | null = null;
  if (current && !inPhase1) {
    const d = improvingDirection3(lp).map(num);
    const dir: [number, number, number] = [d[0] * M[0], d[1] * M[1], d[2] * M[2]];
    if (dir.some((v) => v !== 0)) {
      const u = unit(current.point);
      const s = P(u);
      const [dx, dy] = projectDirection(u, dir, cam, CENTER, SCALE);
      arrow = [s.x, s.y, s.x + dx * 46, s.y + dy * 46];
    }
  }

  // Normal cones: at each corner, the outward normals of its tight planes, each drawn CONE_R long. A normal
  // scales by the axis sizes like the improving direction does, so the arrow lies in the drawn cone exactly
  // when it lies in the true one. The cone is drawn as the outline of the apex and the normals' tips.
  const sameAs = (p: Vec3, q: Vec3) => p.every((v, i) => v.equals(q[i]));
  const cones = corners
    .filter((c) => c.real)
    .flatMap((c) => {
      const u = unit(c.point);
      const apex = P(u);
      const tips = outwardNormals3(lp, c.point).flatMap((n) => {
        const d = [num(n[0]) * M[0], num(n[1]) * M[1], num(n[2]) * M[2]];
        const len = Math.hypot(d[0], d[1], d[2]);
        if (len === 0) return [];
        const t = P([u[0] + (d[0] / len) * CONE_R, u[1] + (d[1] / len) * CONE_R, u[2] + (d[2] / len) * CONE_R]);
        return [[t.x, t.y] as [number, number]];
      });
      if (tips.length === 0) return [];
      const outline = convexHull2([[apex.x, apex.y], ...tips]);
      const isCurrent = current !== undefined && sameAs(current.point, c.point);
      return [{ apex, tips, outline, isCurrent }];
    });

  // The view box's 12 edges, faint, to help the eye judge depth.
  const cubeEdges: [number[], number[]][] = [];
  for (const a of [0, 1]) for (const b of [0, 1]) {
    cubeEdges.push([[0, a, b], [1, a, b]], [[a, 0, b], [a, 1, b]], [[a, b, 0], [a, b, 1]]);
  }

  const describeCorner = (p: Vec3) => `(x1, x2, x3) = ${pt(p)}, x0 = ${fmt(objectiveAt3(lp, p))}`;
  const describeStep = (p: PathPoint3) => {
    const when = p.pivot === 0 ? 'Start' : `After pivot ${p.pivot}`;
    if (p.phase !== 1) return `${when}: (x1, x2, x3) = ${pt(p.point)}, x0 = ${fmt(p.x0)}`;
    const inside = isFeasible3(lp, p.point) ? 'inside the region' : 'outside the region';
    return `Phase I, ${when.toLowerCase()}: (x1, x2, x3) = ${pt(p.point)}, ${inside}. Phase I x0 = ${fmt(p.x0)}`;
  };
  const phase1 = path.filter((p) => p.phase === 1);
  const phase2 = path.filter((p) => p.phase === 2);

  // ---------- turning the view ----------
  const turn = (dYaw: number, dPitch: number) => setCam((c) => ({ yaw: c.yaw + dYaw, pitch: clampPitch(c.pitch + dPitch) }));
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, mouse: e.pointerType !== 'touch' };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    // On a touch screen, up-and-down swipes scroll the page, so only sideways drags turn the view.
    turn(dx * 0.01, d.mouse ? dy * 0.01 : 0);
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const keys: Record<string, [number, number]> = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, STEP],
      ArrowDown: [0, -STEP],
    };
    const k = keys[e.key];
    if (!k) return;
    e.preventDefault();
    turn(k[0], k[1]);
  };

  const label = (p: PathPoint3) => (p.pivot === 0 ? 'start' : String(p.pivot));

  // Place each point's label beside it without covering another label or point: try the four diagonals,
  // then straight right or left, and keep each label nearest its own point. The newest point goes first.
  type Box = [number, number, number, number];
  const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const spots = path.map((p) => at(p.point));
  const taken: Box[] = [];
  const pointLabels: ({ x: number; y: number; anchor: 'start' | 'end' } | null)[] = path.map(() => null);
  const order = path.map((_, k) => k).reverse();
  for (const k of order) {
    const repeat = path.slice(0, k).some((q) => pt(q.point) === pt(path[k].point));
    if (repeat) continue; // the same spot as an earlier point: one label is enough
    const { x, y } = spots[k];
    const text = label(path[k]);
    const w = text.length * 7;
    let chosen: { x: number; y: number; anchor: 'start' | 'end' } | null = null;
    for (const [dx, dy] of [[1, -1], [1, 1], [-1, -1], [-1, 1], [1, 0], [-1, 0]]) {
      const lx = x + dx * 9;
      const ly = dy === 0 ? y + 4 : y + dy * 9 + (dy > 0 ? 8 : 0);
      const box: Box = dx > 0 ? [lx, ly - 10, lx + w, ly + 2] : [lx - w, ly - 10, lx, ly + 2];
      const cxl = (box[0] + box[2]) / 2;
      const cyl = (box[1] + box[3]) / 2;
      const own = Math.hypot(cxl - x, cyl - y);
      const nearestOwn = spots.every((q, j) => j === k || (q.x === x && q.y === y) || Math.hypot(cxl - q.x, cyl - q.y) > own);
      const clear = !taken.some((b) => overlaps(box, b)) && !spots.some((q, j) => j !== k && overlaps(box, [q.x - 6, q.y - 6, q.x + 6, q.y + 6]));
      const label = { x: lx, y: ly, anchor: dx > 0 ? ('start' as const) : ('end' as const) };
      chosen ??= label;
      if (clear && nearestOwn) {
        chosen = label;
        taken.push(box);
        break;
      }
    }
    pointLabels[k] = chosen;
  }

  // Constraint face labels sit at each face's center, unless that would cover a point or a point's label
  // (or another face label). The face is still there to hover over and read about in the caption.
  const faceLabels = faces
    .filter(({ f }) => f.plane.kind === 'constraint')
    .flatMap(({ f, cx, cy }) => {
      const w = f.plane.label.length * 6.5;
      const box: Box = [cx - w / 2, cy - 8, cx + w / 2, cy + 6];
      const blocked =
        taken.some((b) => overlaps(box, b)) || spots.some((q) => overlaps(box, [q.x - 7, q.y - 7, q.x + 7, q.y + 7]));
      if (blocked) return [];
      taken.push(box);
      return [{ text: f.plane.label, x: cx, y: cy + 4 }];
    });

  return (
    <figure className="region-graph region-graph-3d">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        tabIndex={0}
        aria-label={`Feasible region in 3D with ${corners.filter((c) => c.real).length} corners${
          path.length ? `; simplex path ${path.map((p) => pt(p.point)).join(' to ')}` : ''
        }. Use the arrow keys to turn it.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <defs>
          <marker id="rg3-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="rg-path-head" />
          </marker>
          <marker id="rg3-arrow-p1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="rg-path-head-p1" />
          </marker>
          <marker id="rg3-obj-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="rg-obj-head" />
          </marker>
          <marker id="rg3-axis-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="rg3-axis-head" />
          </marker>
        </defs>

        {/* the view box, faint */}
        {cubeEdges.map(([a, b], k) => {
          const p = P(a as [number, number, number]);
          const q = P(b as [number, number, number]);
          return <line key={`box${k}`} className="rg3-box" x1={p.x} y1={p.y} x2={q.x} y2={q.y} />;
        })}

        {/* axes from the origin, with each one's largest value */}
        {[0, 1, 2].map((k) => {
          const o = P([0, 0, 0]);
          const end: [number, number, number] = [k === 0 ? 1.12 : 0, k === 1 ? 1.12 : 0, k === 2 ? 1.12 : 0];
          const e = P(end);
          const lab = P([k === 0 ? 1.2 : 0, k === 1 ? 1.2 : 0, k === 2 ? 1.2 : 0]);
          const tick = P([k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]);
          return (
            <g key={`axis${k}`}>
              <line className="rg3-axis" x1={o.x} y1={o.y} x2={e.x} y2={e.y} markerEnd="url(#rg3-axis-arrow)" />
              <circle className="rg3-tick" cx={tick.x} cy={tick.y} r={2} />
              <text className="rg-tick" x={tick.x + 5} y={tick.y - 5}>
                {fmt(box[k])}
              </text>
              <text className="rg-axis-label" x={lab.x} y={lab.y + 5} textAnchor="middle">
                {svgMath(`x${k + 1}`)}
              </text>
            </g>
          );
        })}

        {/* faces of the region (see-through), far to near */}
        {faces.map(({ f, pts }, k) => (
          <polygon
            key={`face${k}`}
            className={f.plane.kind === 'box' ? 'rg3-face rg3-face-cut' : 'rg3-face'}
            points={pts.map((p) => `${p.x},${p.y}`).join(' ')}
          />
        ))}

        {/* edges; the ones made only by the view box are dashed */}
        {region.edges.map(([i, j], k) => {
          const a = corners[i];
          const b = corners[j];
          const cut = !a.real && !b.real;
          return (
            <line key={`edge${k}`} className={cut ? 'rg3-edge rg3-edge-cut' : 'rg3-edge'} x1={a.s.x} y1={a.s.y} x2={b.s.x} y2={b.s.y} />
          );
        })}

        {/* constraint face labels, at each face's center */}
        {faceLabels.map((l, k) => (
          <text key={`fl${k}`} className="rg-line-label rg3-face-label" x={l.x} y={l.y} textAnchor="middle">
            {svgMath(l.text)}
          </text>
        ))}

        {/* normal cones: a corner is optimal when the improving arrow points into its cone */}
        {cones.map((c, k) => (
          <g key={`cone${k}`} className={c.isCurrent ? 'rg-cone rg-cone-current' : 'rg-cone'}>
            {c.outline.length >= 3 && <polygon points={c.outline.map((p) => p.join(',')).join(' ')} />}
            {c.tips.map((t, j) => (
              <line key={j} className="rg3-cone-ray" x1={c.apex.x} y1={c.apex.y} x2={t[0]} y2={t[1]} />
            ))}
          </g>
        ))}

        {/* corners of the region */}
        {corners
          .filter((c) => c.real)
          .map((c, k) => (
            <circle key={`v${k}`} className="rg-vertex" cx={c.s.x} cy={c.s.y} r={4}>
              <title>{describeCorner(c.point)}</title>
            </circle>
          ))}

        {/* improving direction */}
        {arrow && (
          <line className="rg-obj-arrow" x1={arrow[0]} y1={arrow[1]} x2={arrow[2]} y2={arrow[3]} markerEnd="url(#rg3-obj-arrow)" />
        )}

        {/* simplex path */}
        {path.slice(1).map((p, k) => {
          const a = at(path[k].point);
          const b = at(p.point);
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          const short = len < 22;
          const shrink = short ? 0 : 8 / len;
          const p1 = p.phase === 1;
          return (
            <line
              key={`seg${k}`}
              className={p1 ? 'rg-path rg-path-p1' : 'rg-path'}
              x1={a.x}
              y1={a.y}
              x2={b.x - (b.x - a.x) * shrink}
              y2={b.y - (b.y - a.y) * shrink}
              markerEnd={short ? undefined : p1 ? 'url(#rg3-arrow-p1)' : 'url(#rg3-arrow)'}
            />
          );
        })}
        {path.map((p, k) => {
          const s = at(p.point);
          const isCurrent = k === path.length - 1;
          const outside = p.phase === 1 && !isFeasible3(lp, p.point);
          const cls = isCurrent ? 'rg-current' : outside ? 'rg-outside' : p.phase === 1 ? 'rg-visited-p1' : 'rg-visited';
          const lab = pointLabels[k];
          return (
            <g key={`p${k}`}>
              <circle className={cls} cx={s.x} cy={s.y} r={isCurrent ? 6.5 : 5}>
                <title>{describeStep(p)}</title>
              </circle>
              {lab && (
                <text className="rg-point-label" x={lab.x} y={lab.y} textAnchor={lab.anchor}>
                  {label(p)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="rg3-controls" role="group" aria-label="Turn the 3D graph">
        <button type="button" className="secondary" onClick={() => turn(-STEP, 0)} aria-label="Turn left">
          ⟲
        </button>
        <button type="button" className="secondary" onClick={() => turn(STEP, 0)} aria-label="Turn right">
          ⟳
        </button>
        <button type="button" className="secondary" onClick={() => turn(0, STEP)} aria-label="Look more from above">
          ▲
        </button>
        <button type="button" className="secondary" onClick={() => turn(0, -STEP)} aria-label="Look more from the side">
          ▼
        </button>
        <button type="button" className="secondary" onClick={() => setCam(DEFAULT_CAMERA)}>
          Reset view
        </button>
        <span className="rg3-hint">Drag the graph to turn it.</span>
      </div>

      <figcaption>
        {infeasible ? (
          <span>
            No point satisfies every constraint, so there is no feasible region.
            {path.length > 0 && ' Phase I will end with x0 > 0.'}
          </span>
        ) : path.length === 0 ? (
          <span>
            The shaded solid is the feasible region. Its corners are the extreme points, which are exactly the
            basic feasible solutions (BFS). Each face lies on a constraint plane, labeled by the variable that is 0
            there. Your path is drawn here {twoPhase ? 'once you finish the Phase I tableau.' : 'as you go.'}
          </span>
        ) : twoPhase ? (
          <>
            <span>
              Phase I: {phase1.map((p) => pt(p.point)).join(' → ')}
              {inPhase1 && current && (
                <>
                  {' '}
                  · Phase I <Var name="x0" /> = {fmt(current.x0)}
                </>
              )}
            </span>
            {!inPhase1 && current && (phase2.length > 0 || x0) && (
              <span>
                Phase II: {[phase1[phase1.length - 1], ...phase2].map((p) => pt(p.point)).join(' → ')} ·{' '}
                <Var name="x0" /> = {fmt(phase2.length > 0 || !x0 ? current.x0 : x0)}
              </span>
            )}
          </>
        ) : (
          <span>
            Path: {path.map((p) => pt(p.point)).join(' → ')}
            {current && (
              <>
                {' '}
                · <Var name="x0" /> = {fmt(objectiveAt3(lp, current.point))}
              </>
            )}
          </span>
        )}
        {path.length > 0 && !infeasible && (
          <span>
            Each face lies on a constraint plane, labeled by the variable that is 0 there. At a BFS, the variables
            of the faces that meet there are the nonbasic ones.
          </span>
        )}
        {twoPhase && inPhase1 && !infeasible && path.length > 0 && (
          <span>
            In Phase I the path can leave the region: the temporary variables <var className="math-var">y</var> make
            up the difference. Once Phase I <Var name="x0" /> = 0, every <var className="math-var">y</var> is 0 and
            the point is feasible.
          </span>
        )}
        {cones.length > 0 && (
          <span>
            The small cone at each extreme point is its normal cone: all nonnegative combinations of the outward
            normals of the constraint planes that are active (tight) there. A BFS is optimal exactly when the
            improving direction, {lp.goal === 'max' ? '' : '−'}
            <var className="math-var">c</var> for a {lp.goal === 'max' ? 'max' : 'min'} problem, lies in its
            normal cone. The arrow at the current BFS shows that direction.
          </span>
        )}
        {region.cutOff && <span>The region goes on past the edge of the box (the dashed edges).</span>}
        <span className="rg-key">
          <span className="rg-key-item">
            <span className="rg-swatch rg-swatch-current" aria-hidden="true" /> {inPhase1 ? 'current point' : 'current BFS'}
          </span>
          {cones.length > 0 && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-cone" aria-hidden="true" /> normal cone
            </span>
          )}
          {twoPhase && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-p1" aria-hidden="true" /> Phase I path
            </span>
          )}
          {twoPhase && path.some((p) => p.phase === 1 && !isFeasible3(lp, p.point)) && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-outside" aria-hidden="true" /> outside the region
            </span>
          )}
          {arrow && (
            <span className="rg-key-item">
              <span className="rg-swatch rg-swatch-obj" aria-hidden="true" /> improving direction{' '}
              {lp.goal === 'max' ? '' : '−'}
              <var className="math-var">c</var> (<Var name="x0" /> {lp.goal === 'max' ? 'increases' : 'decreases'})
            </span>
          )}
        </span>
        <span className="rg3-note">
          <MathText text="Tip: hover over a corner to see its coordinates and x0." />
        </span>
      </figcaption>
    </figure>
  );
}
