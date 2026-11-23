import { describe, it, expect } from 'vitest';
import { mathPieces } from './math';

describe('mathPieces', () => {
  it('finds variables and turns <= and >= into ≤ and ≥', () => {
    expect(mathPieces('3x1 + x12 <= 200')).toEqual([
      { kind: 'text', text: '3' },
      { kind: 'var', letter: 'x', index: '1' },
      { kind: 'text', text: ' + ' },
      { kind: 'var', letter: 'x', index: '12' },
      { kind: 'text', text: ' ≤ 200' },
    ]);
    expect(mathPieces('y2 >= 0')).toEqual([
      { kind: 'var', letter: 'y', index: '2' },
      { kind: 'text', text: ' ≥ 0' },
    ]);
  });

  it('turns a spaced hyphen into a minus sign', () => {
    expect(mathPieces('x0 - cx = 0').at(-1)).toEqual({ kind: 'text', text: ' − cx = 0' });
    expect(mathPieces('-0.5 and row-0')).toEqual([{ kind: 'text', text: '-0.5 and row-0' }]);
  });

  it('leaves other words alone', () => {
    expect(mathPieces('Row 0: max x0, box2')).toEqual([
      { kind: 'text', text: 'Row 0: max ' },
      { kind: 'var', letter: 'x', index: '0' },
      { kind: 'text', text: ', box2' },
    ]);
  });
});
