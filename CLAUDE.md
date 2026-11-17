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

## Course conventions (from the textbook, Example 5.2)
Match these exactly. Students are graded against the textbook's format.

- **Minimization.** Problems are `min cx` subject to `Ax = b`, `x >= 0`, with slack variables already in the constraints.
- **Objective variable `x0`.** Add `x0 = cx`, so the objective row says `x0 - cx = 0`.
  The tableau has an `x0` column, and `x0` is always basic.
- **Layout.** Columns are `x0, x1, ..., xn, RHS`. Row 0 (the objective row) is on **top**,
  with entries `1, -c1, ..., -cn, 0`. Constraint rows are rows 1..m.
  Rows keep their positions after pivots; they are not reordered.
- **Objective value.** The RHS of row 0 is the current value of `x0`. For example, -2000 after the first pivot.
- **Reduced costs.** The reduced cost of `xj` is the negative of its row-0 entry.
  A positive row-0 entry means a negative (favorable) reduced cost.
- **Entering variable.** Pick the column with the largest positive row-0 entry (most negative reduced cost).
- **Optimal** when every row-0 entry, other than in the `x0` and RHS columns, is <= 0 (all reduced costs nonnegative).
- **Leaving variable (ratio test).** `theta = min RHS_i / a_ij` over rows with `a_ij > 0`. If no entry is positive, the problem is unbounded.
- **Pivot order.** (1) Divide the pivot row by the pivot value. (2) Eliminate in row 0.
  (3) Eliminate in the other constraint rows, top to bottom.
- **Basic solution.** Written as `x_B = (x0, ...)`, with the basic variables in the order their identity-matrix
  columns' 1s appear going down the rows (e.g. `x_B = (x0, x3, x4, x2) = (-2000, 150, 250, 50)`).
- **Number display.** The book shows decimals (0.5, -0.1). Store all numbers as exact fractions.
  Students may type either `0.5` or `1/2`, and both count as correct.

### Reference example (Example 5.2): use it as the first engine test
`min 25x1 - 40x2` subject to `3x1 + x2 + x3 = 200`, `-2x1 + 5x2 + x4 = 500`, `-4x1 + 2x2 + x5 = 100`.

Initial tableau (columns `x0 x1 x2 x3 x4 x5 | RHS`):
```
1  -25  40  0  0  0 |    0
0    3   1  1  0  0 |  200
0   -2   5  0  1  0 |  500
0   -4   2  0  0  1 |  100
```
Pivot 1: `x2` enters, `x5` leaves (row 3, theta = 50). Result:
```
1   55   0  0  0  -20  | -2000
0    5   0  1  0  -0.5 |   150
0    8   0  0  1  -2.5 |   250
0   -2   1  0  0   0.5 |    50
```
Pivot 2: `x1` enters, `x3` leaves (row 1, theta = 30). Result (optimal):
```
1    0   0  -11   0  -14.5 | -3650
0    1   0  0.2   0  -0.1  |    30
0    0   0  -1.6  1  -1.7  |    10
0    0   1  0.4   0   0.3  |   110
```

### Ties (Bland's rule)
- **Entering:** if several columns tie for the largest positive row-0 entry, pick the lowest-index variable.
- **Leaving:** if several rows tie for the minimum ratio, pick the row whose basic variable has the lowest index.

### Problem setup
- Students start from the LP written with inequalities (`<=` etc.) and add the slack variables themselves.
  Slack variables are numbered after the original variables (e.g. `x1, x2` original, `x3, x4, x5` slacks).
  Filling in that first tableau is a step the app checks.

### Two-phase method
- The app also covers two-phase problems: constraints with `>=`, `=`, or a negative RHS,
  where the slack variables don't give a starting basis. Students add surplus and artificial variables,
  solve Phase 1 to drive the artificials to zero, then continue with Phase 2.
- If Phase 1 ends with a positive objective value, the problem is infeasible.
- TODO: get the textbook's two-phase example. We need its conventions for naming the artificial variables,
  the layout of the Phase 1 objective row, and how the switch to Phase 2 is shown.
