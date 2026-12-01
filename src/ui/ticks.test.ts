import { describe, it, expect } from 'vitest';
import { ticks } from './ticks';

describe('ticks', () => {
  it('gives nice steps', () => {
    expect(ticks(5)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(ticks(200)).toEqual([0, 50, 100, 150, 200]);
  });

  it('works for tiny axes', () => {
    expect(ticks(0.00002)).toEqual([0, 0.000005, 0.00001, 0.000015, 0.00002]);
  });

  it('never loops forever on an empty axis', () => {
    expect(ticks(0)).toEqual([0]);
    expect(ticks(Number.NaN)).toEqual([0]);
  });
});
