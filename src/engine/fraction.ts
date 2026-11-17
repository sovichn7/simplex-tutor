// Exact rational numbers. All simplex math uses these so answers like 2/3 compare exactly.
// Numerator and denominator are bigints, so values never lose precision or overflow.

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) {
    [a, b] = [b, a % b];
  }
  return a;
}

export class Fraction {
  /** Always in lowest terms. The denominator is always positive. */
  readonly num: bigint;
  readonly den: bigint;

  private constructor(num: bigint, den: bigint) {
    if (den === 0n) throw new Error('Fraction denominator cannot be zero');
    if (den < 0n) {
      num = -num;
      den = -den;
    }
    const g = gcd(num, den);
    this.num = g === 0n ? 0n : num / g;
    this.den = g === 0n ? 1n : den / g;
  }

  static readonly ZERO = new Fraction(0n, 1n);
  static readonly ONE = new Fraction(1n, 1n);

  /** Make a fraction from integers, e.g. Fraction.of(2, 3). Non-integer numbers are rejected. */
  static of(num: number | bigint, den: number | bigint = 1): Fraction {
    return new Fraction(toBigInt(num), toBigInt(den));
  }

  /**
   * Read what a student typed: "3", "-2", "0.5", "-1.6", ".25", "1/2", "-3/4".
   * Returns null if the text isn't a valid number.
   */
  static parse(text: string): Fraction | null {
    const s = text.trim().replace(/\s+/g, '');
    const ratio = /^([+-]?\d+)\/([+-]?\d+)$/.exec(s);
    if (ratio) {
      const den = BigInt(ratio[2]);
      return den === 0n ? null : new Fraction(BigInt(ratio[1]), den);
    }
    const decimal = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(s);
    if (decimal) {
      const [, sign, whole, frac = ''] = decimal;
      if (whole === '' && frac === '') return null;
      const digits = BigInt((whole || '0') + frac);
      const value = new Fraction(digits, 10n ** BigInt(frac.length));
      return sign === '-' ? value.neg() : value;
    }
    return null;
  }

  add(o: Fraction): Fraction {
    return new Fraction(this.num * o.den + o.num * this.den, this.den * o.den);
  }
  sub(o: Fraction): Fraction {
    return new Fraction(this.num * o.den - o.num * this.den, this.den * o.den);
  }
  mul(o: Fraction): Fraction {
    return new Fraction(this.num * o.num, this.den * o.den);
  }
  div(o: Fraction): Fraction {
    if (o.num === 0n) throw new Error('Division by zero');
    return new Fraction(this.num * o.den, this.den * o.num);
  }
  neg(): Fraction {
    return new Fraction(-this.num, this.den);
  }

  /** Negative if this < o, zero if equal, positive if this > o. */
  compare(o: Fraction): number {
    const diff = this.num * o.den - o.num * this.den;
    return diff < 0n ? -1 : diff > 0n ? 1 : 0;
  }
  equals(o: Fraction): boolean {
    return this.num === o.num && this.den === o.den;
  }
  isZero(): boolean {
    return this.num === 0n;
  }
  isPositive(): boolean {
    return this.num > 0n;
  }
  isNegative(): boolean {
    return this.num < 0n;
  }

  /**
   * Display like the textbook: whole numbers as "3", terminating decimals as "-0.5",
   * and anything else as a fraction "2/3".
   */
  toString(): string {
    if (this.den === 1n) return this.num.toString();
    // Terminating decimal only if the denominator divides a power of 10.
    let k = 0;
    let pow = 1n;
    while (pow % this.den !== 0n && k < 12) {
      k++;
      pow *= 10n;
    }
    if (pow % this.den !== 0n) return `${this.num}/${this.den}`;
    const abs = this.num < 0n ? -this.num : this.num;
    const scaled = (abs * pow) / this.den;
    const whole = scaled / pow;
    const frac = (scaled % pow).toString().padStart(k, '0');
    return `${this.num < 0n ? '-' : ''}${whole}.${frac}`;
  }
}

function toBigInt(n: number | bigint): bigint {
  if (typeof n === 'bigint') return n;
  if (!Number.isInteger(n)) {
    throw new Error(`Fraction.of needs integers, got ${n}. Use Fraction.parse for decimals.`);
  }
  return BigInt(n);
}

/** Shorthand for tests and examples: frac(3), frac('-0.5'), frac('11/2'). */
export function frac(value: number | string): Fraction {
  if (typeof value === 'number') return Fraction.of(value);
  const f = Fraction.parse(value);
  if (!f) throw new Error(`Not a number: "${value}"`);
  return f;
}
