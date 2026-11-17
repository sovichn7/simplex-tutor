import { describe, it, expect } from 'vitest';
import { Fraction, frac } from './fraction';

describe('Fraction', () => {
  it('reduces to lowest terms with a positive denominator', () => {
    const f = Fraction.of(6, -8);
    expect(f.num).toBe(-3n);
    expect(f.den).toBe(4n);
  });

  it('does exact arithmetic', () => {
    expect(frac('1/3').add(frac('1/6')).equals(frac('1/2'))).toBe(true);
    expect(frac('1/3').sub(frac('1/2')).equals(frac('-1/6'))).toBe(true);
    expect(frac('2/3').mul(frac('9/4')).equals(frac('3/2'))).toBe(true);
    expect(frac(150).div(frac(5)).equals(frac(30))).toBe(true);
    // 0.1 + 0.2 is exactly 0.3 (it isn't with floating point)
    expect(frac('0.1').add(frac('0.2')).equals(frac('0.3'))).toBe(true);
  });

  it('rejects division by zero and zero denominators', () => {
    expect(() => frac(1).div(Fraction.ZERO)).toThrow();
    expect(() => Fraction.of(1, 0)).toThrow();
  });

  it('rejects non-integer numbers in Fraction.of', () => {
    expect(() => Fraction.of(0.5)).toThrow();
  });

  it('compares values', () => {
    expect(frac('150/5').compare(frac('250/8'))).toBe(-1);
    expect(frac('1/2').compare(frac('0.5'))).toBe(0);
    expect(frac(-1).isNegative()).toBe(true);
    expect(frac(0).isZero()).toBe(true);
  });

  describe('parse (what students type)', () => {
    it.each([
      ['3', 3n, 1n],
      ['-2', -2n, 1n],
      ['+4', 4n, 1n],
      ['0.5', 1n, 2n],
      ['-1.6', -8n, 5n],
      ['.25', 1n, 4n],
      ['5.', 5n, 1n],
      ['1/2', 1n, 2n],
      ['-3/4', -3n, 4n],
      ['3/-4', -3n, 4n],
      [' 11 / 2 ', 11n, 2n],
      ['4/2', 2n, 1n],
    ])('parses "%s"', (text, num, den) => {
      const f = Fraction.parse(text);
      expect(f?.num).toBe(num);
      expect(f?.den).toBe(den);
    });

    it.each(['', '.', '-', 'abc', '1/0', '1/2/3', '1.5/2', '1e3', '--1'])(
      'rejects "%s"',
      (text) => {
        expect(Fraction.parse(text)).toBeNull();
      },
    );

    it('treats 0.5 and 1/2 as the same answer', () => {
      expect(Fraction.parse('0.5')!.equals(Fraction.parse('1/2')!)).toBe(true);
    });
  });

  describe('toString (textbook-style display)', () => {
    it.each([
      ['3', '3'],
      ['-2000', '-2000'],
      ['1/2', '0.5'],
      ['-1/10', '-0.1'],
      ['-29/2', '-14.5'],
      ['-8/5', '-1.6'],
      ['1/3', '1/3'],
      ['-2/3', '-2/3'],
      ['0', '0'],
    ])('%s displays as %s', (input, shown) => {
      expect(frac(input).toString()).toBe(shown);
    });
  });
});
