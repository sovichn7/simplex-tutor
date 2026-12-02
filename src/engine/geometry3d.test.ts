import { describe, it, expect } from 'vitest';
import { frac } from './fraction';
import { generateProblem } from './generator';
import { initialTableau, makeLP, type LinearProgram } from './problem';
import { solve } from './tableau';
import { solveTwoPhase } from './twoPhase';
import {
  chooseView3,
  coneContains3,
  constraintPlanes,
  extremePoints3,
  fineCeilExact,
  feasibleRegion3,
  improvingDirection3,
  intersect3,
  isFeasible3,
  isOptimalCorner3,
  objectiveAt3,
  outwardNormals3,
  simplexPath3,
  type Vec3,
} from './geometry3d';

const v = (a: number | string, b: number | string, c: number | string): Vec3 => [frac(a), frac(b), frac(c)];
const show = (ps: readonly Vec3[]) => ps.map((p) => `(${p.join(', ')})`).sort();

// The unit cube: 0 <= x1, x2, x3 <= 1.
const cube = makeLP([-1, -1, -1], [
  [[1, 0, 0], '<=', 1],
  [[0, 1, 0], '<=', 1],
  [[0, 0, 1], '<=', 1],
]);
// The corner tetrahedron: x1 + x2 + x3 <= 1.
const tetra = makeLP([-1, -2, -3], [[[1, 1, 1], '<=', 1]]);

describe('constraint planes', () => {
  it('labels each constraint plane by its slack, then adds the three coordinate planes', () => {
    expect(constraintPlanes(cube).map((p) => p.label)).toEqual(['x4 = 0', 'x5 = 0', 'x6 = 0', 'x1 = 0', 'x2 = 0', 'x3 = 0']);
  });

  it('an equality has no slack, so it is labeled by its row', () => {
    const lp = makeLP([1, 1, 1], [[[1, 1, 1], '=', 1], [[1, 0, 0], '<=', 1]]);
    expect(constraintPlanes(lp).map((p) => p.label).slice(0, 2)).toEqual(['row 1', 'x4 = 0']);
  });

  it('rejects problems without exactly 3 variables', () => {
    expect(() => constraintPlanes(makeLP([1, 1], [[[1, 1], '<=', 1]]))).toThrow();
  });
});

describe('intersect3', () => {
  it('finds where three planes meet, and returns null for parallel planes', () => {
    const [p, q, r] = constraintPlanes(cube);
    expect(show([intersect3(p, q, r)!])).toEqual(['(1, 1, 1)']);
    expect(intersect3(p, p, q)).toBeNull();
  });
});

describe('the unit cube', () => {
  const region = feasibleRegion3(cube, chooseView3(cube));

  it('has 8 corners, 6 faces of 4 corners each, and 12 edges', () => {
    expect(region.corners).toHaveLength(8);
    expect(region.corners.every((c) => c.real)).toBe(true);
    expect(region.faces).toHaveLength(6);
    expect(region.faces.every((f) => f.corners.length === 4)).toBe(true);
    expect(region.edges).toHaveLength(12);
    expect(region.cutOff).toBe(false);
  });

  it('orders each face around its outline (consecutive corners share an edge)', () => {
    const isEdge = (a: number, b: number) => region.edges.some(([i, j]) => (i === a && j === b) || (i === b && j === a));
    for (const f of region.faces) {
      for (let k = 0; k < f.corners.length; k++) {
        expect(isEdge(f.corners[k], f.corners[(k + 1) % f.corners.length])).toBe(true);
      }
    }
  });
});

describe('the tetrahedron x1 + x2 + x3 <= 1', () => {
  it('has 4 corners, 4 triangular faces, and 6 edges', () => {
    const region = feasibleRegion3(tetra, chooseView3(tetra));
    expect(show(region.corners.map((c) => c.point))).toEqual(show([v(0, 0, 0), v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)]));
    expect(region.faces.map((f) => f.corners.length)).toEqual([3, 3, 3, 3]);
    expect(region.edges).toHaveLength(6);
  });

  it('the simplex path visits corners, ending at the best one (x0 = -3 at (0, 0, 1))', () => {
    const r = solve(initialTableau(tetra));
    const path = simplexPath3([{ tableau: initialTableau(tetra) }, ...r.steps.map((s) => ({ tableau: s.after }))]);
    const corners = extremePoints3(tetra);
    for (const p of path) expect(corners.some((c) => show([c])[0] === show([p.point])[0])).toBe(true);
    expect(show([path.at(-1)!.point])).toEqual(['(0, 0, 1)']);
    expect(objectiveAt3(tetra, path.at(-1)!.point).toString()).toBe('-3');
  });
});

describe('special regions', () => {
  it('an unbounded region is cut off by the view box, and the box corners are not real corners', () => {
    const lp = makeLP([0, 0, -1], [[[1, -1, 0], '<=', 1]]); // x2 and x3 can grow forever
    const region = feasibleRegion3(lp, chooseView3(lp));
    expect(region.cutOff).toBe(true);
    expect(show(region.corners.filter((c) => c.real).map((c) => c.point))).toEqual(show([v(0, 0, 0), v(1, 0, 0)]));
    expect(region.faces.length).toBeGreaterThanOrEqual(4);
  });

  it('an equality gives a flat region: the triangle x1 + x2 + x3 = 1 is one face with 3 edges', () => {
    const lp = makeLP([1, 1, 1], [[[1, 1, 1], '=', 1]]);
    const region = feasibleRegion3(lp, chooseView3(lp));
    expect(region.corners).toHaveLength(3);
    expect(region.faces).toHaveLength(1);
    expect(region.faces[0].plane.label).toBe('row 1');
    expect(region.edges).toHaveLength(3);
  });

  it('an infeasible problem has no corners, faces or edges', () => {
    const lp = makeLP([1, 1, 1], [[[1, 1, 1], '>=', 5], [[1, 1, 1], '<=', 2]]);
    const region = feasibleRegion3(lp, chooseView3(lp));
    expect(region).toEqual({ corners: [], faces: [], edges: [], cutOff: false });
  });

  it('isFeasible3 and the improving direction', () => {
    expect(isFeasible3(tetra, v('0.5', '0.25', '0.25'))).toBe(true);
    expect(isFeasible3(tetra, v(1, 1, 0))).toBe(false);
    expect(show([improvingDirection3(tetra)])).toEqual(['(1, 2, 3)']);
    expect(show([improvingDirection3({ ...tetra, goal: 'max' })])).toEqual(['(-1, -2, -3)']);
  });

  it('fineCeilExact rounds up to a fine nice value', () => {
    expect([1.15, 2.3, 0.7, 13, 57].map((x) => String(fineCeilExact(x)))).toEqual(['1.2', '2.5', '0.8', '15', '60']);
  });

  it('the view box is positive even for tiny or flat regions', () => {
    const tiny = makeLP([1, 1, 1], [[[1, 1, 1], '<=', '0.00001']]);
    for (const m of chooseView3(tiny)) expect(m.isPositive()).toBe(true);
  });
});

describe('generated 3-variable problems', () => {
  const corner = (lp: LinearProgram, p: Vec3) => extremePoints3(lp).some((c) => show([c])[0] === show([p])[0]);

  it.each(Array.from({ length: 12 }, (_, i) => i + 1))('seed %i: every path point is a corner, and the view holds the region', (seed) => {
    for (const goal of ['min', 'max'] as const) {
      const p = generateProblem({ variables: 3, goal }, seed);
      const start = initialTableau(p.lp);
      const r = solve(start);
      const path = simplexPath3([{ tableau: start }, ...r.steps.map((s) => ({ tableau: s.after }))]);
      for (const q of path) expect(corner(p.lp, q.point)).toBe(true);
      const region = feasibleRegion3(p.lp, chooseView3(p.lp, path.map((q) => q.point)));
      expect(region.corners.filter((c) => c.real)).toHaveLength(extremePoints3(p.lp).length);
    }
  });

  it.each(Array.from({ length: 8 }, (_, i) => i + 1))('two-phase seed %i: Phase II path points are corners', (seed) => {
    const p = generateProblem({ kind: 'two-phase', variables: 3 }, seed);
    const r = solveTwoPhase(p.lp);
    if (r.status !== 'optimal') throw new Error(r.status);
    const entries = [
      { tableau: r.phase1Setup.tableau, phase: 1 as const },
      ...r.phase1.steps.map((s) => ({ tableau: s.after, phase: 1 as const })),
      { tableau: r.phase2Setup.tableau, phase: 2 as const },
      ...r.phase2.steps.map((s) => ({ tableau: s.after, phase: 2 as const })),
    ];
    const path = simplexPath3(entries);
    for (const q of path) if (q.phase === 2) expect(corner(p.lp, q.point)).toBe(true);
    // Phase I ends at a feasible corner.
    expect(isFeasible3(p.lp, path.filter((q) => q.phase === 1).at(-1)!.point)).toBe(true);
  });
});

describe('optimality cones in 3D', () => {
  it('outward normals at a corner of the cube: its three faces, pointing out', () => {
    expect(show(outwardNormals3(cube, v(1, 1, 0)))).toEqual(show([v(1, 0, 0), v(0, 1, 0), v(0, 0, -1)]));
    expect(outwardNormals3(cube, v('0.5', '0.5', '0.5'))).toEqual([]);
  });

  it('an equality plane gives both normals', () => {
    const lp = makeLP([1, 1, 1], [[[1, 1, 1], '=', 1]]);
    expect(show(outwardNormals3(lp, v(1, 0, 0)))).toEqual(show([v(1, 1, 1), v(-1, -1, -1), v(0, -1, 0), v(0, 0, -1)]));
  });

  it('coneContains3: one generator, a pair, a triple, and outside', () => {
    const gens = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)];
    expect(coneContains3(gens, v(2, 0, 0))).toBe(true);
    expect(coneContains3(gens, v(2, 3, 0))).toBe(true);
    expect(coneContains3(gens, v(1, 2, 3))).toBe(true);
    expect(coneContains3(gens, v(1, -2, 3))).toBe(false);
    expect(coneContains3(gens, v(0, 0, 0))).toBe(true);
    expect(coneContains3([v(1, 0, 0)], v(-1, 0, 0))).toBe(false);
    expect(coneContains3([v(1, 0, 0), v(0, 1, 0)], v(1, 1, 1))).toBe(false); // off their plane
    expect(coneContains3([v(1, 1, 0), v(1, -1, 0)], v(3, 1, 0))).toBe(true); // 2·(1,1,0) + 1·(1,-1,0)
  });

  it('only the optimal corner of the tetrahedron has the improving direction in its cone', () => {
    const optimal = extremePoints3(tetra).filter((p) => isOptimalCorner3(tetra, p));
    expect(show(optimal)).toEqual(['(0, 0, 1)']);
  });

  it.each(Array.from({ length: 10 }, (_, i) => i + 1))(
    'seed %i: a corner is optimal by its cone exactly when it has the best objective value',
    (seed) => {
      for (const goal of ['min', 'max'] as const) {
        for (const kind of ['standard', 'two-phase'] as const) {
          const p = generateProblem({ kind, goal, variables: 3 }, seed);
          const corners = extremePoints3(p.lp);
          const values = corners.map((c) => objectiveAt3(p.lp, c));
          const best = values.reduce((a, b) => ((goal === 'max' ? b.compare(a) > 0 : b.compare(a) < 0) ? b : a));
          corners.forEach((c, k) => expect(isOptimalCorner3(p.lp, c)).toBe(values[k].equals(best)));
        }
      }
    },
  );
});
