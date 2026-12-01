/** About 5 evenly spaced "nice" tick values from 0 to max, for the graph's axes. */
export function ticks(max: number): number[] {
  // Guard against an empty axis, which would otherwise loop forever.
  if (!(max > 0) || !Number.isFinite(max)) return [0];
  const raw = max / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  const out: number[] = [];
  for (let k = 0; k <= 20 && k * step <= max + step * 1e-9; k++) out.push(Number((k * step).toPrecision(10)));
  return out;
}
