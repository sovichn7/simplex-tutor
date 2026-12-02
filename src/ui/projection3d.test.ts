import { describe, it, expect } from 'vitest';
import { clampPitch, convexHull2, project, projectDirection, PITCH_MAX, PITCH_MIN } from './projection3d';

const C: [number, number] = [200, 150];

describe('project', () => {
  it('looking straight on (no turn, no tip): x1 goes right, x3 goes up, x2 goes into the screen', () => {
    const cam = { yaw: 0, pitch: 0 };
    const o = project([0, 0, 0], cam, C, 100);
    const x1 = project([1, 0, 0], cam, C, 100);
    const x3 = project([0, 0, 1], cam, C, 100);
    const x2 = project([0, 1, 0], cam, C, 100);
    expect(x1.x - o.x).toBeCloseTo(100);
    expect(x3.y - o.y).toBeCloseTo(-100); // up on screen
    expect(x2.x).toBeCloseTo(o.x);
    expect(x2.depth).toBeGreaterThan(o.depth); // farther away
  });

  it('the center of the box lands on the center of the picture', () => {
    const p = project([0.5, 0.5, 0.5], { yaw: 1.2, pitch: 0.7 }, C, 100);
    expect(p.x).toBeCloseTo(200);
    expect(p.y).toBeCloseTo(150);
  });

  it('tipping toward the viewer makes the top of the box nearer', () => {
    const cam = { yaw: 0, pitch: 0.5 };
    expect(project([0.5, 0.5, 1], cam, C, 100).depth).toBeLessThan(project([0.5, 0.5, 0], cam, C, 100).depth);
  });
});

describe('projectDirection', () => {
  it('gives a unit screen direction', () => {
    const [dx, dy] = projectDirection([0, 0, 0], [0, 0, 5], { yaw: 0, pitch: 0 }, C, 100);
    expect(dx).toBeCloseTo(0);
    expect(dy).toBeCloseTo(-1);
  });
});

describe('clampPitch', () => {
  it('keeps the tip in range', () => {
    expect(clampPitch(10)).toBe(PITCH_MAX);
    expect(clampPitch(-10)).toBe(PITCH_MIN);
    expect(clampPitch(0.3)).toBe(0.3);
  });
});

describe('convexHull2', () => {
  it('keeps the outline and drops inside points', () => {
    const hull = convexHull2([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2], [1, 0]]);
    expect(hull).toHaveLength(4);
    expect(hull).not.toContainEqual([1, 1]);
  });

  it('handles two points and a single point', () => {
    expect(convexHull2([[0, 0], [1, 1]])).toHaveLength(2);
    expect(convexHull2([[3, 4]])).toEqual([[3, 4]]);
  });
});
