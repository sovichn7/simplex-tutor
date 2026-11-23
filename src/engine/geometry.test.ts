import { describe, it, expect } from 'vitest';
import { frac } from './fraction';
import { makeLP } from './problem';
import {
  chooseView,
  coneContains,
  constraintLines,
  extremePoints,
  feasibleRegion,
  improvingDirection,
  isFeasible,
  isOptimalCorner,
  niceCeil,
  objectiveAt,
  outwardNormals,
  simplexPath,
  type Point,
} from './geometry';
import { initialTableau } from './problem';
import { solve } from './tableau';
import { solveTwoPhase } from './twoPhase';

const pt = (x: number | string, y: number | string): Point => ({ x: frac(x), y: frac(y) });
const show = (ps: Point[]) => ps.map((p) => `(${p.x}, ${p.y})`).sort();

// Textbook Example 5.2
const ex52 = makeLP([25, -40], [
  [[3, 1], '<=', 200],
  [[-2, 5], '<=', 500],
  [[-4, 2], '<=', 100],
]);

describe('Example 5.2 region', () => {
  it('labels each constraint line with its slack (the variable that is 0 on it)', () => {
    expect(constraintLines(ex52).map((l) => l.zeroVariable)).toEqual(['x3', 'x4', 'x5']);
  });

  it('has corners (0, 0), (200/3, 0), (30, 110), (0, 50)', () => {
    expect(show(extremePoints(ex52))).toEqual(show([pt(0, 0), pt('200/3', 0), pt(30, 110), pt(0, 50)]));
  });

  it('the simplex path (0,0) -> (0,50) -> (30,110) visits corners, ending at x0 = -3650', () => {
    const corners = extremePoints(ex52);
    for (const p of [pt(0, 0), pt(0, 50), pt(30, 110)]) {
      expect(corners.some((c) => c.x.equals(p.x) && c.y.equals(p.y))).toBe(true);
    }
    expect(objectiveAt(ex52, pt(30, 110)).toString()).toBe('-3650');
  });

  it('skips crossings outside the region', () => {
    // Rows 2 and 3 cross at (31.25, 112.5), which breaks row 1.
    expect(isFeasible(ex52, pt('31.25', '112.5'))).toBe(false);
  });

  it('chooses a view a bit bigger than the region, and the region is not cut off', () => {
    const view = chooseView(ex52);
    expect(Number(view.xMax.num) / Number(view.xMax.den)).toBeGreaterThan(200 / 3);
    expect(Number(view.yMax.num) / Number(view.yMax.den)).toBeGreaterThan(110);
    const region = feasibleRegion(ex52, view);
    expect(region.cutOff).toBe(false);
    expect(region.polygon).toHaveLength(4);
  });
});

describe('unbounded region', () => {
  // x1 - x2 <= 1: the region goes up forever.
  const lp = makeLP([0, -1], [[[1, -1], '<=', 1]]);

  it('is cut off by the view', () => {
    const region = feasibleRegion(lp, chooseView(lp));
    expect(region.cutOff).toBe(true);
    expect(show(region.vertices)).toEqual(show([pt(0, 0), pt(1, 0)]));
    expect(region.polygon.length).toBeGreaterThanOrEqual(3);
  });
});

describe('equality and >= constraints', () => {
  it('handles a >= constraint and an equality (no slack label)', () => {
    const lp = makeLP([1, 1], [
      [[1, 1], '>=', 2],
      [[1, -1], '=', 0],
    ]);
    expect(constraintLines(lp).map((l) => l.zeroVariable)).toEqual(['x3', null]);
    expect(show(extremePoints(lp))).toEqual(show([pt(1, 1)]));
  });

  it('rejects problems without exactly 2 variables', () => {
    expect(() => constraintLines(makeLP([1, 1, 1], [[[1, 1, 1], '<=', 3]]))).toThrow();
  });
});

describe('niceCeil', () => {
  it.each([
    [0.7, 1],
    [3, 5],
    [76.7, 100],
    [126.5, 200],
    [0.13, 0.2],
  ])('%f -> %f', (v, expected) => {
    expect(niceCeil(v)).toBeCloseTo(expected);
  });

  it('chooseView never builds a non-integer Fraction from small values', () => {
    const lp = makeLP([-1, -1], [[[10, 10], '<=', 1]]);
    expect(() => chooseView(lp)).not.toThrow();
  });
});

describe('simplexPath', () => {
  const path = (ps: { x: unknown; y: unknown; pivot: number; phase: unknown; x0: unknown }[]) =>
    ps.map((p) => `${p.pivot}:${String(p.phase)} (${String(p.x)}, ${String(p.y)}) x0=${String(p.x0)}`);

  it('follows Example 5.2: (0,0) -> (0,50) -> (30,110)', () => {
    const start = initialTableau(ex52);
    const result = solve(start);
    const entries = [{ tableau: start }, ...result.steps.map((s) => ({ tableau: s.after }))];
    expect(path(simplexPath(entries))).toEqual([
      '0:null (0, 0) x0=0',
      '1:null (0, 50) x0=-2000',
      '2:null (30, 110) x0=-3650',
    ]);
  });

  it('two-phase: Phase I starts outside the region, and the Phase II start is not repeated', () => {
    // min 2x1 + x2 with x1 + x2 >= 4, x1 <= 6, x2 <= 6
    const lp = makeLP([2, 1], [
      [[1, 1], '>=', 4],
      [[1, 0], '<=', 6],
      [[0, 1], '<=', 6],
    ]);
    const r = solveTwoPhase(lp);
    if (r.status !== 'optimal') throw new Error(`expected optimal, got ${r.status}`);
    const entries = [
      { tableau: r.phase1Setup.tableau, phase: 1 as const },
      ...r.phase1.steps.map((s) => ({ tableau: s.after, phase: 1 as const })),
      { tableau: r.phase2Setup.tableau, phase: 2 as const },
      ...r.phase2.steps.map((s) => ({ tableau: s.after, phase: 2 as const })),
    ];
    const ps = simplexPath(entries);
    expect(path(ps)).toEqual(['0:1 (0, 0) x0=4', '1:1 (4, 0) x0=0', '2:2 (0, 4) x0=4']);
    expect(isFeasible(lp, ps[0])).toBe(false);
    expect(isFeasible(lp, ps[1])).toBe(true);
  });

  it('an infeasible problem has no corners', () => {
    const lp = makeLP([1, 1], [
      [[1, 1], '>=', 5],
      [[1, 1], '<=', 2],
    ]);
    expect(extremePoints(lp)).toEqual([]);
    expect(feasibleRegion(lp, chooseView(lp)).polygon).toEqual([]);
  });
});

describe('optimality cones', () => {
  const show = (ps: Point[]) => ps.map((p) => `(${p.x}, ${p.y})`);

  it('Example 5.2 at (30, 110): the cone is spanned by the normals of constraints 1 and 3', () => {
    expect(show(outwardNormals(ex52, pt(30, 110)))).toEqual(['(3, 1)', '(-4, 2)']);
  });

  it('the origin is spanned by -e1 and -e2 (x1 >= 0 and x2 >= 0)', () => {
    expect(show(outwardNormals(ex52, pt(0, 0)))).toEqual(['(-1, 0)', '(0, -1)']);
  });

  it('-c = (-25, 40) = 11·(3, 1) + 14.5·(-4, 2), the optimal row-0 entries, so (30, 110) is optimal', () => {
    expect(show([improvingDirection(ex52)])).toEqual(['(-25, 40)']);
    const [g, h] = outwardNormals(ex52, pt(30, 110));
    expect(g.x.mul(frac(11)).add(h.x.mul(frac('14.5'))).toString()).toBe('-25');
    expect(g.y.mul(frac(11)).add(h.y.mul(frac('14.5'))).toString()).toBe('40');
    expect(isOptimalCorner(ex52, pt(30, 110))).toBe(true);
  });

  it('only the optimal corner of Example 5.2 has -c in its cone', () => {
    const optimal = extremePoints(ex52).filter((p) => isOptimalCorner(ex52, p));
    expect(show(optimal)).toEqual(['(30, 110)']);
  });

  it('for max, the improving direction is +c', () => {
    const lp = makeLP([-25, 40], [[[3, 1], '<=', 200], [[-2, 5], '<=', 500], [[-4, 2], '<=', 100]], 'max');
    expect(show([improvingDirection(lp)])).toEqual(['(-25, 40)']);
    expect(isOptimalCorner(lp, pt(30, 110))).toBe(true);
  });

  it('a >= constraint points the other way, and an equality points both ways', () => {
    const lp = makeLP([1, 1], [
      [[1, 1], '>=', 2],
      [[1, -1], '=', 0],
    ]);
    expect(show(outwardNormals(lp, pt(1, 1)))).toEqual(['(-1, -1)', '(1, -1)', '(-1, 1)']);
  });

  it('coneContains: inside, on an edge, and outside', () => {
    const gens = [pt(1, 0), pt(0, 1)];
    expect(coneContains(gens, pt(2, 3))).toBe(true);
    expect(coneContains(gens, pt(0, 5))).toBe(true);
    expect(coneContains(gens, pt(-1, 3))).toBe(false);
    expect(coneContains([pt(1, 0)], pt(-1, 0))).toBe(false);
  });
});
