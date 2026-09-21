/**
 * Rng.ts — 可复现伪随机（关卡 seed）
 * 纯逻辑，无 cc 依赖。
 */
export class Rng {
  private _s: number;

  constructor(seed: number | string) {
    this._s = typeof seed === 'string' ? Rng.hashString(seed) : (seed >>> 0);
    if (this._s === 0) this._s = 0x9e3779b9;
  }

  static hashString(s: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** [0,1) */
  next(): number {
    // mulberry32
    this._s = (this._s + 0x6d2b79f5) >>> 0;
    let t = this._s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(minInclusive: number, maxExclusive: number): number {
    if (maxExclusive <= minInclusive) return minInclusive;
    return minInclusive + Math.floor(this.next() * (maxExclusive - minInclusive));
  }

  pick<T>(arr: ReadonlyArray<T>): T {
    return arr[this.int(0, arr.length)];
  }

  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i + 1);
      const t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  chance(p: number): boolean {
    return this.next() < p;
  }
}

export function makeRunSeed(baseSeed: number | string, layer: number): number {
  return Rng.hashString(`${String(baseSeed)}:L${layer}`);
}
