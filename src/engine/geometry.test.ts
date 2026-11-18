import { describe, it, expect } from 'vitest';
import { frac } from './fraction';
import { makeLP } from './problem';
import {
  chooseView,
  constraintLines,
  extremePoints,
  feasibleRegion,
  isFeasible,
  niceCeil,
  objectiveAt,
  type Point,
} from './geometry';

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
