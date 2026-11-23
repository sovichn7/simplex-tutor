# Simplex Tutor

A web app for practicing the simplex method step by step, made for a linear optimization class.
Students get a generated practice problem and work through it one step at a time, with feedback
after every step:

1. Build the initial tableau (adding slack variables)
2. Choose the entering variable
3. Do the ratio test
4. Choose the leaving variable
5. Pivot, and repeat until the tableau is optimal (or the problem is unbounded)

Two-phase problems (`>=`, `=`, and negative right-hand sides) are also supported, following the
textbook's Phase I setup: slacks, flipping rows, temporary variables `y`, the Phase I objective,
and the switch to Phase II.

Wrong answers get specific feedback (which row and column, sign mistakes, Bland's rule ties, and so on)
without giving the answer away. A "Show answer" button appears after a wrong attempt.

## Using it

Open the site and pick a problem type, min or max, and size. Max problems are solved directly: the entering
variable is the most negative row-0 entry. Each problem has a number (shown at the top right and in the
page address as `?seed=...`), so an instructor can give the whole class the same problem by sharing the link.

**Make your own** opens an editor where students type in any min or max problem (up to 5 variables and
6 constraints). The app decides whether it needs the two-phase method, and turns away the rare problem it
can't walk through (simplex loops, or a `y` stays basic after Phase I). The problem is saved in the page
address as `?p=...`, so it survives a refresh and can be shared the same way.

Nothing is stored and nothing is sent anywhere: the app runs entirely in the browser.

Just want to use it? See [HANDOFF.md](HANDOFF.md).

## Running it on your computer

You need [Node.js](https://nodejs.org/) 20.19 or newer.

```bash
npm install
npm run dev
```

Then open the address it prints (usually http://localhost:5173).

## Hosting it

The app is a static website: no server, database, or accounts. Build it once and put the files on
any web host.

```bash
npm run build
```

This creates a `dist` folder. Copy everything in `dist` to any web server, including a subfolder on a
university server; it uses relative paths, so it works from any address.

**One file:** `npm run build:single` creates `ready-to-use/Simplex Tutor.html`, the whole app in one
file. It opens by double-clicking and works offline. This is the file to give the instructor.

**Netlify** (free): connect this GitHub repository at netlify.com. The settings are already in
`netlify.toml`, and the site rebuilds automatically on every push. Vercel and GitHub Pages also work.

## Checking changes

```bash
npm test        # unit tests for the math engine and the step-by-step flow
npm run build   # type-checks and builds
npm run lint
```

## How the code is organized

- `src/engine/` is the math, in plain TypeScript with no UI code, and every part has tests:
  - `fraction.ts`: exact fractions, so student answers like `2/3` and `0.5` are checked exactly
  - `tableau.ts`: entering/leaving variable choice (Bland's rule for ties), ratio test, pivot
  - `problem.ts`: the LP format and adding slack variables
  - `twoPhase.ts`: the two-phase method
  - `generator.ts`: random practice problems that are "nice" to work by hand
  - `checker.ts`: checks student answers and writes the feedback
  - `tutor.ts`: the order of steps for one problem
- `src/ui/` is the React screens.
- `CLAUDE.md` records the textbook conventions the app follows (tableau layout, sign conventions,
  pivot order, two-phase setup) and the textbook examples used as tests.

## Textbook conventions

The app follows the course textbook's tableau format: minimization, an `x0` column, the objective row
on top as `x0 - cx = 0`, and the entering variable chosen as the largest positive row-0 entry.
See `CLAUDE.md` for the full list.
