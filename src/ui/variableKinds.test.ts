import { describe, it, expect } from 'vitest';
import { variableKind } from './variableKinds';

describe('variableKind', () => {
  it('labels x0, original variables, slacks, and y variables', () => {
    // 2 original variables: x1, x2. Slacks start at x3.
    expect(['x0', 'x1', 'x2', 'x3', 'x5', 'y1', 'y2'].map((n) => variableKind(n, 2))).toEqual([
      'objective',
      'original',
      'original',
      'slack',
      'slack',
      'temporary',
      'temporary',
    ]);
  });

  it('handles two-digit variable names', () => {
    expect(variableKind('x10', 3)).toBe('slack');
    expect(variableKind('x3', 3)).toBe('original');
  });
});
