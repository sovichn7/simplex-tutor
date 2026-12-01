// Geometry of a 2-variable LP, for the graph: constraint lines, the feasible region's corners
// (extreme points), and a view window to draw them in. Exact fractions throughout; the UI
// converts to ordinary numbers only when drawing.
//
// Link to the tableau: constraint i's line is where its slack variable is 0. The axes are x1 = 0 and
// x2 = 0. A corner of the region is where two of these variables are 0 (the nonbasic ones).

import { Fraction } from './fraction';
import { addSlacks, type LinearProgram } from './problem';
import { columnValues, rhsIndex, type Tableau } from './tableau';

export interface Point {
  x: Fraction;
  y: Fraction;
}

/** The line a·x + b·y = c. */
export interface Line {
  a: Fraction;
  b: Fraction;
  c: Fraction;
  /** Which variable is 0 on this line, e.g. "x3" for constraint 1's slack. Null for an equality constraint. */
  zeroVariable: string | null;
  /** 1-based constraint number. */
  constraint: number;
}

export interface View {
  xMax: Fraction;
  yMax: Fraction;
}

export interface Region {
  /** Corners of the feasible region inside the view, in order around the boundary. */
  polygon: Point[];
  /** True corners of the region (extreme points), not counting where the view cuts it off. */
  vertices: Point[];
  /** True if the region continues past the view (the problem's region is unbounded that way). */
  cutOff: boolean;
}

const ZERO = Fraction.ZERO;

function requireTwoVariables(lp: LinearProgram) {
  if (lp.objective.length !== 2) throw new Error('The graph needs a problem with exactly 2 variables');
}

/** One line per constraint, labeled with the variable that is 0 along it (its slack). */
export function constraintLines(lp: LinearProgram): Line[] {
  requireTwoVariables(lp);
  const eq = addSlacks(lp);
  return lp.constraints.map((c, i) => {
    const slack = eq.slackOf[i];
    return {
      a: c.coefficients[0],
      b: c.coefficients[1],
      c: c.rhs,
      zeroVariable: slack === null ? null : eq.variables[slack],
      constraint: i + 1,
    };
  });
}

/** Where two lines cross, or null if they're parallel. */
export function intersect(p: Line, q: Pick<Line, 'a' | 'b' | 'c'>): Point | null {
  const det = p.a.mul(q.b).sub(p.b.mul(q.a));
  if (det.isZero()) return null;
  return {
    x: p.c.mul(q.b).sub(p.b.mul(q.c)).div(det),
    y: p.a.mul(q.c).sub(p.c.mul(q.a)).div(det),
  };
}

export function isFeasible(lp: LinearProgram, p: Point): boolean {
  if (p.x.isNegative() || p.y.isNegative()) return false;
  return lp.constraints.every((c) => {
    const lhs = c.coefficients[0].mul(p.x).add(c.coefficients[1].mul(p.y));
    const cmp = lhs.compare(c.rhs);
    return c.sense === '<=' ? cmp <= 0 : c.sense === '>=' ? cmp >= 0 : cmp === 0;
  });
}

const samePoint = (p: Point, q: Point) => p.x.equals(q.x) && p.y.equals(q.y);

function dedupe(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) if (!out.some((q) => samePoint(p, q))) out.push(p);
  return out;
}

const axisX: Pick<Line, 'a' | 'b' | 'c'> = { a: Fraction.ONE, b: ZERO, c: ZERO }; // x1 = 0
const axisY: Pick<Line, 'a' | 'b' | 'c'> = { a: ZERO, b: Fraction.ONE, c: ZERO }; // x2 = 0

/** Every corner of the feasible region: feasible points where two boundary lines cross. */
export function extremePoints(lp: LinearProgram): Point[] {
  const lines: Pick<Line, 'a' | 'b' | 'c'>[] = [...constraintLines(lp), axisX, axisY];
  const candidates: Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const p = intersect(lines[i] as Line, lines[j]);
      if (p && isFeasible(lp, p)) candidates.push(p);
    }
  }
  return dedupe(candidates);
}

/** Round up to a "nice" number (1, 2, 5, 10, 20, 50, ...) for axis limits. */
export function niceCeil(v: number): number {
  if (v <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}

/**
 * A view window that shows every corner and every extra point (e.g. the simplex path),
 * with some room to spare. Always starts at the origin.
 */
export function chooseView(lp: LinearProgram, extra: Point[] = []): View {
  const pts = [...extremePoints(lp), ...extra];
  const toNum = (f: Fraction) => Number(f.num) / Number(f.den);
  let x = Math.max(0, ...pts.map((p) => toNum(p.x)));
  let y = Math.max(0, ...pts.map((p) => toNum(p.y)));
  // Keep the picture from being a thin sliver when one side is 0.
  if (x === 0) x = Math.max(y / 2, 1);
  if (y === 0) y = Math.max(x / 2, 1);
  return { xMax: niceCeilExact(x * 1.15), yMax: niceCeilExact(y * 1.15) };
}

/**
 * niceCeil as an exact fraction (1, 2, 2.5, 5 times a power of ten). Built exactly rather than by
 * rounding, so even tiny values (like 0.00001) give a positive axis size, never 0.
 */
export function niceCeilExact(v: number): Fraction {
  if (!(v > 0) || !Number.isFinite(v)) return Fraction.ONE;
  const k = Math.floor(Math.log10(v));
  const power = (e: number) =>
    e >= 0 ? Fraction.of(10n ** BigInt(e)) : Fraction.of(1n, 10n ** BigInt(-e));
  for (const [num, den] of [[1, 1], [2, 1], [5, 2], [5, 1], [10, 1]]) {
    const f = Fraction.of(num, den).mul(power(k));
    if (Number(f.num) / Number(f.den) >= v * (1 - 1e-12)) return f;
  }
  return power(k + 1).mul(Fraction.of(10));
}

/** The feasible region, cut to the view window. */
export function feasibleRegion(lp: LinearProgram, view: View): Region {
  const vertices = extremePoints(lp);
  const box = { xMax: view.xMax, yMax: view.yMax };
  const insideBox = (p: Point) => p.x.compare(box.xMax) <= 0 && p.y.compare(box.yMax) <= 0;
  const boxRight: Pick<Line, 'a' | 'b' | 'c'> = { a: Fraction.ONE, b: ZERO, c: box.xMax };
  const boxTop: Pick<Line, 'a' | 'b' | 'c'> = { a: ZERO, b: Fraction.ONE, c: box.yMax };

  const lines: Pick<Line, 'a' | 'b' | 'c'>[] = [...constraintLines(lp), axisX, axisY, boxRight, boxTop];
  const candidates: Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const p = intersect(lines[i] as Line, lines[j]);
      if (p && isFeasible(lp, p) && insideBox(p)) candidates.push(p);
    }
  }
  const corners = dedupe(candidates);
  const onBoxEdge = (p: Point) => p.x.equals(box.xMax) || p.y.equals(box.yMax);
  return { polygon: sortAround(corners), vertices: vertices.filter(insideBox), cutOff: corners.some(onBoxEdge) };
}

/** Order points around their center so they trace the boundary of a convex polygon. */
function sortAround(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const n = (f: Fraction) => Number(f.num) / Number(f.den);
  const cx = points.reduce((s, p) => s + n(p.x), 0) / points.length;
  const cy = points.reduce((s, p) => s + n(p.y), 0) / points.length;
  return [...points].sort((p, q) => Math.atan2(n(p.y) - cy, n(p.x) - cx) - Math.atan2(n(q.y) - cy, n(q.x) - cx));
}

/** Value of the objective c·x at a point. */
export function objectiveAt(lp: LinearProgram, p: Point): Fraction {
  return lp.objective[0].mul(p.x).add(lp.objective[1].mul(p.y));
}

/** A point on the simplex path, read from one finished tableau. */
export interface PathPoint extends Point {
  /** Pivots done so far (0 = the starting tableau). */
  pivot: number;
  /** Two-phase problems: 1 or 2. Regular problems: null. */
  phase: 1 | 2 | null;
  /** The tableau's x0 (row 0's RHS). In Phase I this is y1 + ... + yk, not the true objective. */
  x0: Fraction;
}

/**
 * The path the simplex method takes in the (x1, x2) plane, one point per finished tableau.
 * The Phase II starting tableau is the same point as the end of Phase I, so it's left out.
 */
export function simplexPath(entries: readonly { tableau: Tableau; phase?: 1 | 2 }[]): PathPoint[] {
  const out: PathPoint[] = [];
  let pivot = 0;
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    const phase2Start = e.phase === 2 && prev?.phase === 1;
    if (phase2Start) return;
    if (i > 0) pivot++;
    const values = columnValues(e.tableau);
    out.push({
      x: values[1],
      y: values[2],
      pivot,
      phase: e.phase ?? null,
      x0: e.tableau.rows[0][rhsIndex(e.tableau)],
    });
  });
  return out;
}

// ---------- optimality cones ----------
//
// At a corner p, the cone is spanned by the outward normals of the constraints that are tight at p
// (including x1 >= 0 and x2 >= 0). The corner is optimal exactly when the direction that improves x0
// (-c for min, +c for max) lies in this cone. The multipliers that build that direction from the normals
// are the row-0 entries of the optimal tableau (in absolute value).

const isTight = (a: Fraction, b: Fraction, c: Fraction, p: Point) => a.mul(p.x).add(b.mul(p.y)).equals(c);

/** Outward normals (pointing away from the region) of every constraint that is tight at p. */
export function outwardNormals(lp: LinearProgram, p: Point): Point[] {
  requireTwoVariables(lp);
  const out: Point[] = [];
  for (const c of lp.constraints) {
    const [a, b] = c.coefficients;
    if (!isTight(a, b, c.rhs, p)) continue;
    const n = { x: a, y: b };
    const flipped = { x: a.neg(), y: b.neg() };
    // a·x <= b points out along +a; a·x >= b along -a; an equality both ways.
    if (c.sense === '<=') out.push(n);
    else if (c.sense === '>=') out.push(flipped);
    else out.push(n, flipped);
  }
  if (p.x.isZero()) out.push({ x: Fraction.ONE.neg(), y: ZERO }); // x1 >= 0
  if (p.y.isZero()) out.push({ x: ZERO, y: Fraction.ONE.neg() }); // x2 >= 0
  return out.filter((n) => !(n.x.isZero() && n.y.isZero()));
}

/** Is d a nonnegative combination of the generators? Exact. (In 2D, two generators are always enough.) */
export function coneContains(generators: readonly Point[], d: Point): boolean {
  if (d.x.isZero() && d.y.isZero()) return true;
  for (const g of generators) {
    // d = t·g with t >= 0
    const cross = g.x.mul(d.y).sub(g.y.mul(d.x));
    const dot = g.x.mul(d.x).add(g.y.mul(d.y));
    if (cross.isZero() && dot.isPositive()) return true;
  }
  for (let i = 0; i < generators.length; i++) {
    for (let j = i + 1; j < generators.length; j++) {
      const g = generators[i];
      const h = generators[j];
      const det = g.x.mul(h.y).sub(g.y.mul(h.x));
      if (det.isZero()) continue;
      // d = s·g + t·h (Cramer's rule)
      const s = d.x.mul(h.y).sub(d.y.mul(h.x)).div(det);
      const t = g.x.mul(d.y).sub(g.y.mul(d.x)).div(det);
      if (!s.isNegative() && !t.isNegative()) return true;
    }
  }
  return false;
}

/** The direction that improves x0: -c for a min problem, +c for a max problem. */
export function improvingDirection(lp: LinearProgram): Point {
  requireTwoVariables(lp);
  const [c1, c2] = lp.objective;
  return lp.goal === 'max' ? { x: c1, y: c2 } : { x: c1.neg(), y: c2.neg() };
}

/** Is the corner p optimal? True when the improving direction lies in p's cone. */
export function isOptimalCorner(lp: LinearProgram, p: Point): boolean {
  return coneContains(outwardNormals(lp, p), improvingDirection(lp));
}
