/** Gerador pseudoaleatório determinístico (xorshift32), com estado inteiro de 32 bits. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    const s = seed >>> 0;
    this.state = s === 0 ? 0x9e3779b9 : s;
  }

  nextU32(): number {
    let x = this.state;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.state = x;
    return x;
  }

  /** Inteiro entre min e max, inclusive. */
  nextInt(min: number, max: number): number {
    const span = max - min + 1;
    return min + (this.nextU32() % span);
  }

  nextFloat(): number {
    return this.nextU32() / 4294967296;
  }
}
