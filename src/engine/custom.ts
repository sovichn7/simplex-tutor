// Problems that students type in themselves (instead of generated ones).
// readCustomProblem turns what they typed into a LinearProgram, with friendly messages for mistakes.
// checkCustomProblem makes sure the app can walk them through it, and says whether it's regular or two-phase.
// encodeLP / decodeLP put a problem in the page address, so a refresh or a shared link keeps it.

import { Fraction } from './fraction';
import { initialTableau, needsTwoPhase, type Constraint, type LinearProgram, type Sense } from './problem';
import { solve, type Goal } from './tableau';
import { solveTwoPhase } from './twoPhase';

export const MAX_VARIABLES = 5;
export const MAX_CONSTRAINTS = 6;

export interface CustomInput {
  /** Minimize or maximize. Missing means min. */
  goal?: Goal;
  /** One entry per variable: the objective coefficients of c·x. */
  objective: string[];
  constraints: { coefficients: string[]; sense: Sense; rhs: string }[];
}

export type ReadResult = { ok: true; lp: LinearProgram } | { ok: false; messages: string[] };

/** Read what the student typed. A blank box counts as 0, like leaving a term out. */
export function readCustomProblem(input: CustomInput): ReadResult {
  const messages: string[] = [];
  const n = input.objective.length;
  const read = (text: string, where: string): Fraction => {
    if (text.trim() === '') return Fraction.ZERO;
    const v = Fraction.parse(text);
    if (v) return v;
    messages.push(`${where}: "${text.trim()}" isn't a number. Use a form like 3, -0.5, or 2/3.`);
    return Fraction.ZERO;
  };

  if (n < 1 || n > MAX_VARIABLES) messages.push(`Use 1 to ${MAX_VARIABLES} variables.`);
  if (input.constraints.length < 1 || input.constraints.length > MAX_CONSTRAINTS) {
    messages.push(`Use 1 to ${MAX_CONSTRAINTS} constraints.`);
  }

  const objective = input.objective.map((t, j) => read(t, `Objective, x${j + 1}`));
  const constraints: Constraint[] = input.constraints.map((c, i) => {
    const coefficients = c.coefficients.map((t, j) => read(t, `Constraint ${i + 1}, x${j + 1}`));
    const rhs = read(c.rhs, `Constraint ${i + 1}, right-hand side`);
    if (coefficients.length === n && coefficients.every((v) => v.isZero()) && messages.length === 0) {
      messages.push(`Constraint ${i + 1} has no variables in it (every coefficient is 0). Fill it in or remove it.`);
    }
    return { coefficients, sense: c.sense, rhs };
  });
  if (input.constraints.some((c) => c.coefficients.length !== n)) {
    messages.push('Every constraint needs one coefficient per variable.');
  }

  if (messages.length > 0) return { ok: false, messages };
  const lp: LinearProgram = { objective, constraints };
  return { ok: true, lp: input.goal === 'max' ? { ...lp, goal: 'max' } : lp };
}

export type CustomCheck =
  | { ok: true; kind: 'standard' | 'two-phase' }
  | { ok: false; message: string };

/**
 * Can the app walk a student through this problem? Regular problems are ones where the slacks give a
 * starting basis; the rest use the two-phase method. Turned away: problems where simplex doesn't finish
 * (it can loop on some degenerate problems), and two-phase problems where a y is still basic when
 * Phase I ends, which the course method doesn't cover.
 */
export function checkCustomProblem(lp: LinearProgram): CustomCheck {
  if (!needsTwoPhase(lp)) {
    try {
      solve(initialTableau(lp), 50);
    } catch {
      return { ok: false, message: LOOPS };
    }
    return { ok: true, kind: 'standard' };
  }
  let result;
  try {
    result = solveTwoPhase(lp);
  } catch {
    return { ok: false, message: LOOPS };
  }
  if (result.status === 'artificial-in-basis') {
    return {
      ok: false,
      message:
        'When Phase I ends on this problem, a temporary variable y is still in the basis (at 0). ' +
        "The steps in this app don't cover that case. Try changing a number.",
    };
  }
  return { ok: true, kind: 'two-phase' };
}

const LOOPS =
  "The simplex method doesn't finish on this problem: it goes around in a loop. Try changing a number.";

// ---------- in the page address ----------

const SENSES: Sense[] = ['<=', '>=', '='];

/**
 * A short text form of a problem, e.g. "25,-40;3,1<=200;-2,5<=500". The objective comes first,
 * with "max:" in front for a max problem.
 */
export function encodeLP(lp: LinearProgram): string {
  const list = (vs: readonly Fraction[]) => vs.map((v) => v.toString()).join(',');
  const goal = lp.goal === 'max' ? 'max:' : '';
  return [goal + list(lp.objective), ...lp.constraints.map((c) => `${list(c.coefficients)}${c.sense}${c.rhs}`)].join(';');
}

/** Read the text form back. Returns null if it isn't a valid problem. */
export function decodeLP(text: string): LinearProgram | null {
  const max = text.startsWith('max:');
  const parts = (max ? text.slice(4) : text).split(';');
  if (parts.length < 2) return null;
  const numbers = (s: string): Fraction[] | null => {
    const vs = s.split(',').map((t) => Fraction.parse(t));
    return vs.every((v) => v !== null) ? (vs as Fraction[]) : null;
  };
  const objective = numbers(parts[0]);
  if (!objective || objective.length > MAX_VARIABLES) return null;
  const constraints: Constraint[] = [];
  for (const part of parts.slice(1)) {
    const m = /^(.*?)(<=|>=|=)(.*)$/.exec(part);
    if (!m || !SENSES.includes(m[2] as Sense)) return null;
    const coefficients = numbers(m[1]);
    const rhs = Fraction.parse(m[3]);
    if (!coefficients || coefficients.length !== objective.length || !rhs) return null;
    if (coefficients.every((v) => v.isZero())) return null; // the editor turns these away too
    constraints.push({ coefficients, sense: m[2] as Sense, rhs });
  }
  if (constraints.length > MAX_CONSTRAINTS) return null;
  return max ? { objective, constraints, goal: 'max' } : { objective, constraints };
}

/** The problem as editor boxes, e.g. to start the editor from the problem on screen. */
export function toCustomInput(lp: LinearProgram): CustomInput {
  const show = (v: Fraction) => v.toString();
  return {
    goal: lp.goal ?? 'min',
    objective: lp.objective.map(show),
    constraints: lp.constraints.map((c) => ({
      coefficients: c.coefficients.map(show),
      sense: c.sense,
      rhs: show(c.rhs),
    })),
  };
}
