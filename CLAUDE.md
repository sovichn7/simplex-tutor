# Simplex Tutor

A browser app for a linear optimization class. It helps students practice the simplex algorithm.
The app generates practice problems and has students work through them step by step:
fill in the tableau, choose the entering variable, choose the leaving variable, and pivot.
Later: a 2D graph that shows the algorithm moving from one extreme point to the next.

## Tech
- React + TypeScript, built with Vite.
- Tests use Vitest. Test files sit next to the code they test and are named `*.test.ts`.
- Commands: `npm run dev` (start the app), `npm test` (run the tests), `npm run build`.

## Structure
- `src/engine/`: the math engine (fractions, tableau, pivoting, problem generator, answer checking).
  Pure TypeScript functions with no React code, so it can be tested on its own and reused by the 2D graph later.
- `src/ui/`: React components for the student-facing screens.

## Rules
- Use exact fractions for all math, never floating point. Student answers such as `2/3` must compare exactly.
- Every engine function gets unit tests. Run `npm test` after changes and make sure the tests pass.
- Keep changes small: one feature at a time.
- Student-facing text should be clear and encouraging. Wrong answers get specific feedback (which cell or row is wrong) without giving the answer away right away.

## Course conventions (TODO: fill in from the textbook)
- Max or min problems:
- Where the objective row goes (top or bottom), and its sign convention:
- Pivot rule for choosing the entering variable (e.g. most negative coefficient), and how ties are broken:
- Problem scope (e.g. only `Ax <= b` with `b >= 0`, or also two-phase / Big-M):
