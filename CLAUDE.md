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
- Every engine function gets unit tests. After changes, run `npm test` and `npm run build` and make sure both pass
  (Vitest doesn't type-check; the build does).
- Keep changes small: one feature at a time.
- Never point out mistakes in the textbook (it's the professor's) in the app, README, HANDOFF, tests, or comments.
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

### Max problems (solved directly, not converted to min)
- Row 0 is still `x0 - cx = 0` (entries `1, -c1, ..., -cn | 0`), and x0 is the value being maximized.
- **Entering:** the most negative row-0 entry (ties: lowest index). **Optimal** when no row-0 entry is negative.
- Ratio test, leaving variable, and pivot order are the same as for min.
- Two-phase: Phase I is always `min y1 + ... + yk`. Phase II uses the max rules.
- The generator makes a max problem from a min one by flipping c (`max -cx`), which keeps the same pivots.

### Ties (Bland's rule)
- **Entering:** if several columns tie for the largest positive row-0 entry, pick the lowest-index variable.
- **Leaving:** if several rows tie for the minimum ratio, pick the row whose basic variable has the lowest index.

### Problem setup
- Students start from the LP written with inequalities (`<=` etc.) and add the slack variables themselves.
  Slack variables are numbered after the original variables (e.g. `x1, x2` original, `x3, x4, x5` slacks).
  Filling in that first tableau is a step the app checks.

### Two-phase method (from the textbook, Section 5.4, Examples 5.3–5.6)
The app covers problems with `>=`, `=`, or negative-RHS constraints, where the slack variables
don't give a starting basis. The textbook calls the artificial variables "temporary variables".

**Phase I setup**, in this order (each step is one the student does and the app checks):
1. Add a slack variable to every inequality constraint: `+x_s` for `<=`, `-x_s` for `>=`.
   The book calls both kinds "slack". Equality constraints get no slack.
   Slacks are numbered after the original variables, in constraint order.
2. Multiply every constraint with a negative RHS by -1 (this also flips its slack's sign), so `b >= 0`.
3. Add a temporary variable `y_j` (coefficient +1) to each constraint whose slack now has coefficient -1,
   and to each constraint with no slack. Number them `y1, y2, ...` in constraint order.
4. The Phase I objective is `min x0 = y1 + ... + yk`. The true objective is ignored for now.
   Row 0 is `1, 0, ..., 0, -1, ..., -1 | 0` (-1 under each `y` column).
5. The starting basis is all the `y_j` plus the slacks with coefficient +1.
   Before pivoting, add each row that contains a `y` to row 0, so the basic variables' row-0 entries become 0.

- **Column order:** `x0, x1..xn (original), slacks, y1..yk, RHS`.
- **Phase I pivots** follow the same rules as regular simplex (largest positive row-0 entry, Bland's rule for ties).
- **End of Phase I:** if the optimal `x0` is positive, the problem is **infeasible**. If it is 0,
  continue to Phase II.

**Phase II setup** (Example 5.6):
1. Delete the `y` columns.
2. Replace row 0 with the true objective: `x0 - c·x = 0`, i.e. `1, -c1, ..., -cn | 0`.
3. Do row operations so every basic variable's row-0 entry is 0, then continue with regular simplex.

- **Problem generator:** avoid problems where a `y` is still basic (at value 0) when Phase I ends.
  The textbook doesn't cover that case.

### Two-phase reference examples (use as engine tests)
**Example 5.4** constraints: `3x1 + 4x2 = 100`, `5x1 - 6x2 + 7x3 >= 200`, `8x1 + 9x2 - 10x3 <= 300`,
`-11x1 + 12x2 + 13x3 <= -400`, `14x1 + 15x2 - 16x3 >= -500`, `-17x1 - 18x2 + 19x3 = -600`.

**Row 4:** multiplying by -1 flips every sign in the row, so row 4 is `11x1 - 12x2 - 13x3 - x6 + y3 = 400`.
Our tests use these values; keep them. Tableau after step 5
(columns `x0 x1 x2 x3 x4 x5 x6 x7 y1 y2 y3 y4 | RHS`):
```
1   36   4  -25  -1  0  -1  0   0  0  0  0 | 1300
0    3   4    0   0  0   0  0   1  0  0  0 |  100
0    5  -6    7  -1  0   0  0   0  1  0  0 |  200
0    8   9  -10   0  1   0  0   0  0  0  0 |  300
0   11 -12  -13   0  0  -1  0   0  0  1  0 |  400
0  -14 -15   16   0  0   0  1   0  0  0  0 |  500
0   17  18  -19   0  0   0  0   0  0  0  1 |  600
```

**Example 5.6** (Phase II start), `c = (4, -2, 1, 2, 0)`. After deleting the `y` columns and replacing row 0
(columns `x0 x1 x2 x3 x4 x5 | RHS`):
```
1  -4    2   -1   -2  0 |    0
0   0  -18   -4    1  0 |    0
0   1    8    1    0  0 | 11/2
0   0    2   1/2   0  1 |    0
```
Add 4 × row 2 and 2 × row 1 to row 0. Result (already optimal for a min problem):
```
1   0   -2   -5    0  0 |   22
0   0  -18   -4    1  0 |    0
0   1    8    1    0  0 | 11/2
0   0    2   1/2   0  1 |    0
```
