// Turning 3D points into screen points for the 3D graph. Plain numbers (drawing only).
//
// Each axis is scaled to the view box (0..max becomes 0..1), so the box is a unit cube. The cube is centered,
// turned around the vertical x3 axis by `yaw`, then tipped toward the viewer by `pitch`. x3 always points up.

export interface Camera {
  /** Turn around the vertical axis, in radians. */
  yaw: number;
  /** Tip toward the viewer (look from above), in radians. */
  pitch: number;
}

// x1 toward the viewer and to the left, x2 to the right, x3 up: turned off the diagonal so the solid looks 3D.
export const DEFAULT_CAMERA: Camera = { yaw: -1.95, pitch: 0.38 };
export const PITCH_MIN = -0.15;
export const PITCH_MAX = 1.45;

export interface Projected {
  x: number;
  y: number;
  /** Larger is farther from the viewer. */
  depth: number;
}

/** Screen position of a point given in box units (each coordinate 0..1). */
export function project(u: readonly [number, number, number], cam: Camera, center: [number, number], scale: number): Projected {
  const X = u[0] - 0.5;
  const Y = u[1] - 0.5;
  const Z = u[2] - 0.5;
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const x1 = X * cy - Y * sy;
  const y1 = X * sy + Y * cy;
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const depth = y1 * cp - Z * sp;
  const up = y1 * sp + Z * cp;
  return { x: center[0] + scale * x1, y: center[1] - scale * up, depth };
}

/** Screen direction (unit length) of a direction given in box units, starting at a point. */
export function projectDirection(
  from: readonly [number, number, number],
  dir: readonly [number, number, number],
  cam: Camera,
  center: [number, number],
  scale: number,
): [number, number] {
  const a = project(from, cam, center, scale);
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const t = 0.01 / len;
  const b = project([from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t], cam, center, scale);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  return d === 0 ? [0, 0] : [(b.x - a.x) / d, (b.y - a.y) / d];
}

export const clampPitch = (p: number) => Math.min(PITCH_MAX, Math.max(PITCH_MIN, p));

/** The convex hull of screen points, in order around its outline (Andrew's monotone chain). */
export function convexHull2(points: readonly [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const turn = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (pts: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of pts) {
      while (h.length >= 2 && turn(h[h.length - 2], h[h.length - 1], q) <= 1e-9) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half([...p].reverse())];
}
