// Geometry of a 3-variable LP, for the 3D graph: the feasible region's corners (extreme points), its faces
// and edges, and a view box to draw them in. Exact fractions throughout; the UI converts to ordinary numbers
// only when drawing.
//
// Link to the tableau, as in 2D: constraint i's plane is where its slack variable is 0, and the coordinate
// planes are x1 = 0, x2 = 0, x3 = 0. A corner is where three of these variables are 0 (the nonbasic ones).
//
// An unbounded region is cut off by the view box (0 <= xi <= max_i). Faces and corners that come only from
// the box are marked, so the drawing can show where the region continues.

import { Fraction } from './fraction';
import { addSlacks, type LinearProgram, type Sense } from './problem';
import { columnValues, rhsIndex, type Tableau } from './tableau';

export type Vec3 = readonly [Fraction, Fraction, Fraction];

/** The plane a·x (sense) c. */
export interface Plane {
  a: Vec3;
  c: Fraction;
  sense: Sense;
  /** What the plane is: a constraint (labeled by its slack, e.g. "x4 = 0"), an axis plane, or the view box. */
  kind: 'constraint' | 'axis' | 'box';
  /** Shown on the face, e.g. "x4 = 0" (a constraint's slack), "x1 = 0" (an axis plane), or "row 2" (an equality). */
  label: string;
}

export interface Corner {
  point: Vec3;
  /** A true corner (extreme point) of the region, not one made by the view box cutting it off. */
  real: boolean;
}

export interface Face {
  /** Indices into Region3.corners, in order around the face. */
  corners: number[];
  plane: Plane;
}

export interface Region3 {
  corners: Corner[];
  faces: Face[];
  /** Pairs of corner indices joined by an edge of the region. */
  edges: [number, number][];
  /** True if the region continues past the view box. */
  cutOff: boolean;
}

const ZERO = Fraction.ZERO;
const ONE = Fraction.ONE;

function requireThreeVariables(lp: LinearProgram) {
  if (lp.objective.length !== 3) throw new Error('The 3D graph needs a problem with exactly 3 variables');
}

const dot = (a: Vec3, b: Vec3) => a[0].mul(b[0]).add(a[1].mul(b[1])).add(a[2].mul(b[2]));
const samePoint = (p: Vec3, q: Vec3) => p[0].equals(q[0]) && p[1].equals(q[1]) && p[2].equals(q[2]);

/** The constraint planes (labeled by slack) and the three coordinate planes xi >= 0. */
export function constraintPlanes(lp: LinearProgram): Plane[] {
  requireThreeVariables(lp);
  const eq = addSlacks(lp);
  const planes: Plane[] = lp.constraints.map((c, i) => {
    const slack = eq.slackOf[i];
    return {
      a: [c.coefficients[0], c.coefficients[1], c.coefficients[2]],
      c: c.rhs,
      sense: c.sense,
      kind: 'constraint',
      label: slack === null ? `row ${i + 1}` : `${eq.variables[slack]} = 0`,
    };
  });
  const unit = (k: number): Vec3 => [k === 0 ? ONE : ZERO, k === 1 ? ONE : ZERO, k === 2 ? ONE : ZERO];
  for (let k = 0; k < 3; k++) planes.push({ a: unit(k), c: ZERO, sense: '>=', kind: 'axis', label: `x${k + 1} = 0` });
  return planes;
}

/** The view box's three far planes, xi <= max_i. */
function boxPlanes(box: Vec3): Plane[] {
  return [0, 1, 2].map((k) => ({
    a: [k === 0 ? ONE : ZERO, k === 1 ? ONE : ZERO, k === 2 ? ONE : ZERO] as Vec3,
    c: box[k],
    sense: '<=' as const,
    kind: 'box' as const,
    label: `x${k + 1} = ${box[k]}`,
  }));
}

function satisfies(p: Plane, x: Vec3): boolean {
  const cmp = dot(p.a, x).compare(p.c);
  return p.sense === '<=' ? cmp <= 0 : p.sense === '>=' ? cmp >= 0 : cmp === 0;
}
const isTight = (p: Plane, x: Vec3) => dot(p.a, x).equals(p.c);

/** Where three planes meet, or null if they don't meet in a single point (Cramer's rule). */
export function intersect3(p: Plane, q: Plane, r: Plane): Vec3 | null {
  const det3 = (m: Fraction[][]) =>
    m[0][0].mul(m[1][1].mul(m[2][2]).sub(m[1][2].mul(m[2][1])))
      .sub(m[0][1].mul(m[1][0].mul(m[2][2]).sub(m[1][2].mul(m[2][0]))))
      .add(m[0][2].mul(m[1][0].mul(m[2][1]).sub(m[1][1].mul(m[2][0]))));
  const A = [p, q, r].map((pl) => [...pl.a]);
  const b = [p.c, q.c, r.c];
  const d = det3(A);
  if (d.isZero()) return null;
  const col = (k: number) => A.map((row, i) => row.map((v, j) => (j === k ? b[i] : v)));
  return [det3(col(0)).div(d), det3(col(1)).div(d), det3(col(2)).div(d)];
}

/** The rank (0 to 3) of a set of plane normals. Exact Gaussian elimination. */
function rank(normals: Vec3[]): number {
  const m = normals.map((n) => [...n]);
  let r = 0;
  for (let col = 0; col < 3 && r < m.length; col++) {
    const p = m.findIndex((row, i) => i >= r && !row[col].isZero());
    if (p < 0) continue;
    [m[r], m[p]] = [m[p], m[r]];
    for (let i = 0; i < m.length; i++) {
      if (i === r || m[i][col].isZero()) continue;
      const f = m[i][col].div(m[r][col]);
      m[i] = m[i].map((v, j) => v.sub(f.mul(m[r][j])));
    }
    r++;
  }
  return r;
}

export function isFeasible3(lp: LinearProgram, x: Vec3): boolean {
  return constraintPlanes(lp).every((p) => satisfies(p, x));
}

/** Every corner of the feasible region (its extreme points), with no view box. */
export function extremePoints3(lp: LinearProgram): Vec3[] {
  const planes = constraintPlanes(lp);
  return cornersOf(planes, planes);
}

/** Points where three of `candidates` meet and that satisfy every plane in `all`. Deduplicated. */
function cornersOf(candidates: Plane[], all: Plane[]): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < candidates.length; i++)
    for (let j = i + 1; j < candidates.length; j++)
      for (let k = j + 1; k < candidates.length; k++) {
        const x = intersect3(candidates[i], candidates[j], candidates[k]);
        if (x && all.every((p) => satisfies(p, x)) && !out.some((q) => samePoint(q, x))) out.push(x);
      }
  return out;
}

const toNum = (f: Fraction) => Number(f.num) / Number(f.den);

/**
 * A view box (0 to max in each direction) that holds every corner and every extra point (e.g. the simplex
 * path), with some room to spare.
 */
export function chooseView3(lp: LinearProgram, extra: readonly Vec3[] = []): Vec3 {
  const pts = [...extremePoints3(lp), ...extra];
  const m = [0, 1, 2].map((k) => Math.max(0, ...pts.map((p) => toNum(p[k]))));
  const biggest = Math.max(...m, 1);
  // Keep the picture from being flat when a direction is 0 everywhere.
  const sized = m.map((v) => (v === 0 ? Math.max(biggest / 2, 1) : v));
  return [fineCeilExact(sized[0] * 1.15), fineCeilExact(sized[1] * 1.15), fineCeilExact(sized[2] * 1.15)];
}

/**
 * Round up to a fine "nice" value (1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8 times a power of ten), exactly.
 * Finer than the 2D graph's steps, so the region fills more of the 3D box.
 */
export function fineCeilExact(v: number): Fraction {
  if (!(v > 0) || !Number.isFinite(v)) return ONE;
  const k = Math.floor(Math.log10(v));
  const power = (e: number) => (e >= 0 ? Fraction.of(10n ** BigInt(e)) : Fraction.of(1n, 10n ** BigInt(-e)));
  const steps: [number, number][] = [[1, 1], [6, 5], [3, 2], [2, 1], [5, 2], [3, 1], [4, 1], [5, 1], [6, 1], [8, 1], [10, 1]];
  for (const [num, den] of steps) {
    const f = Fraction.of(num, den).mul(power(k));
    if (Number(f.num) / Number(f.den) >= v * (1 - 1e-12)) return f;
  }
  return power(k + 1);
}

/** The feasible region inside the view box: its corners, faces (in order around each face), and edges. */
export function feasibleRegion3(lp: LinearProgram, box: Vec3): Region3 {
  const real = constraintPlanes(lp);
  const all = [...real, ...boxPlanes(box)];
  const points = cornersOf(all, all);
  const tightAt = points.map((x) => all.filter((p) => isTight(p, x)));
  const corners: Corner[] = points.map((x, i) => ({
    point: x,
    real: rank(tightAt[i].filter((p) => p.kind !== 'box').map((p) => p.a)) === 3,
  }));

  // Faces: a plane holding at least 3 corners that don't all lie on one line.
  const faces: Face[] = [];
  for (const plane of all) {
    const on = points.map((_, i) => i).filter((i) => tightAt[i].includes(plane));
    if (on.length < 3 || !spansPlane(on.map((i) => points[i]))) continue;
    const key = [...on].sort((a, b) => a - b).join(',');
    if (faces.some((f) => [...f.corners].sort((a, b) => a - b).join(',') === key)) continue; // same face twice
    faces.push({ corners: orderAround(on, points, plane.a), plane });
  }

  // Edges: two corners whose shared tight planes have rank 2 (they lie on a common line of the boundary).
  const edges: [number, number][] = [];
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) {
      const shared = tightAt[i].filter((p) => tightAt[j].includes(p));
      if (rank(shared.map((p) => p.a)) >= 2) edges.push([i, j]);
    }

  // The view box sits beyond every real corner, so a corner made by the box means the region goes on past it.
  const cutOff = corners.some((c) => !c.real);
  return { corners, faces, edges, cutOff };
}

function spansPlane(pts: Vec3[]): boolean {
  const [p0] = pts;
  const d = pts.slice(1).map((p) => [p[0].sub(p0[0]), p[1].sub(p0[1]), p[2].sub(p0[2])] as Vec3);
  return rank(d) >= 2;
}

/** Order a face's corners around its center, so they trace the face's outline. */
function orderAround(idx: number[], points: Vec3[], normal: Vec3): number[] {
  const P = idx.map((i) => points[i].map(toNum));
  const c = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length);
  const n = normal.map(toNum);
  // Two directions in the plane: u (any direction not along n), and w = n × u.
  const helper = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const u = cross(n, helper);
  const w = cross(n, u);
  const angle = (p: number[]) => {
    const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    return Math.atan2(d[0] * w[0] + d[1] * w[1] + d[2] * w[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2]);
  };
  return idx.map((i, k) => ({ i, a: angle(P[k]) })).sort((x, y) => x.a - y.a).map((x) => x.i);
}

/** Value of the objective c·x at a point. */
export function objectiveAt3(lp: LinearProgram, x: Vec3): Fraction {
  return dot([lp.objective[0], lp.objective[1], lp.objective[2]], x);
}

/** The direction that improves x0: -c for a min problem, +c for a max problem. */
export function improvingDirection3(lp: LinearProgram): Vec3 {
  const [c1, c2, c3] = lp.objective;
  return lp.goal === 'max' ? [c1, c2, c3] : [c1.neg(), c2.neg(), c3.neg()];
}

// ---------- optimality cones (as in 2D) ----------
//
// At a corner p, the normal cone is spanned by the outward normals of the planes that are tight at p
// (including the coordinate planes). The corner is optimal exactly when the improving direction lies in it.

/** Outward normals (pointing away from the region) of every constraint and coordinate plane tight at p. */
export function outwardNormals3(lp: LinearProgram, p: Vec3): Vec3[] {
  const out: Vec3[] = [];
  for (const pl of constraintPlanes(lp)) {
    if (!isTight(pl, p)) continue;
    const flipped: Vec3 = [pl.a[0].neg(), pl.a[1].neg(), pl.a[2].neg()];
    // a·x <= c points out along +a; a·x >= c along -a; an equality both ways.
    if (pl.sense === '<=') out.push(pl.a);
    else if (pl.sense === '>=') out.push(flipped);
    else out.push(pl.a, flipped);
  }
  return out.filter((n) => !n.every((v) => v.isZero()));
}

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1].mul(b[2]).sub(a[2].mul(b[1])),
  a[2].mul(b[0]).sub(a[0].mul(b[2])),
  a[0].mul(b[1]).sub(a[1].mul(b[0])),
];
const isZeroVec = (v: Vec3) => v.every((x) => x.isZero());

/**
 * Is d a nonnegative combination of the generators? Exact. If it is, it is one of at most three
 * independent generators (Carathéodory), so checking single generators, pairs and triples is enough.
 */
export function coneContains3(generators: readonly Vec3[], d: Vec3): boolean {
  if (isZeroVec(d)) return true;
  const g = generators;
  for (const a of g) if (isZeroVec(cross(a, d)) && dot(a, d).isPositive()) return true;
  for (let i = 0; i < g.length; i++) {
    for (let j = i + 1; j < g.length; j++) {
      const n = cross(g[i], g[j]);
      if (isZeroVec(n) || !dot(n, d).isZero()) continue; // dependent pair, or d not in their plane
      // d = s·g_i + t·g_j: cross both sides with g_j and with g_i, then compare with n = g_i × g_j.
      const nn = dot(n, n);
      const s = dot(cross(d, g[j]), n).div(nn);
      const t = dot(cross(g[i], d), n).div(nn);
      if (!s.isNegative() && !t.isNegative()) return true;
    }
  }
  for (let i = 0; i < g.length; i++) {
    for (let j = i + 1; j < g.length; j++) {
      for (let k = j + 1; k < g.length; k++) {
        const det = dot(g[i], cross(g[j], g[k]));
        if (det.isZero()) continue;
        // d = r·g_i + s·g_j + t·g_k (Cramer's rule, written with triple products)
        const r = dot(d, cross(g[j], g[k])).div(det);
        const s = dot(g[i], cross(d, g[k])).div(det);
        const t = dot(g[i], cross(g[j], d)).div(det);
        if (!r.isNegative() && !s.isNegative() && !t.isNegative()) return true;
      }
    }
  }
  return false;
}

/** Is the corner p optimal? True when the improving direction lies in p's normal cone. */
export function isOptimalCorner3(lp: LinearProgram, p: Vec3): boolean {
  return coneContains3(outwardNormals3(lp, p), improvingDirection3(lp));
}

/** A point on the simplex path in 3D, read from one finished tableau. Same rules as the 2D simplexPath. */
export interface PathPoint3 {
  point: Vec3;
  /** Pivots done so far (0 = the starting tableau). */
  pivot: number;
  /** Two-phase problems: 1 or 2. Regular problems: null. */
  phase: 1 | 2 | null;
  /** The tableau's x0 (row 0's RHS). In Phase I this is y1 + ... + yk. */
  x0: Fraction;
}

/** The path in (x1, x2, x3) space, one point per finished tableau. The Phase II start repeats the end of Phase I, so it's left out. */
export function simplexPath3(entries: readonly { tableau: Tableau; phase?: 1 | 2 }[]): PathPoint3[] {
  const out: PathPoint3[] = [];
  let pivot = 0;
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    if (e.phase === 2 && prev?.phase === 1) return;
    if (i > 0) pivot++;
    const v = columnValues(e.tableau);
    out.push({ point: [v[1], v[2], v[3]], pivot, phase: e.phase ?? null, x0: e.tableau.rows[0][rhsIndex(e.tableau)] });
  });
  return out;
}
