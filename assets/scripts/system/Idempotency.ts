/**
 * Idempotency.ts — 重复点击 / 重复回调 / 重复结算防护
 */

export class OnceFlag {
  private _done = false;
  tryAcquire(): boolean {
    if (this._done) return false;
    this._done = true;
    return true;
  }
  reset(): void {
    this._done = false;
  }
  get done(): boolean {
    return this._done;
  }
}

/** 按 key 去重的执行器：同一 key 只允许成功执行一次 */
export class OnceMap<T> {
  private _map = new Map<string, T>();

  run(key: string, fn: () => T): { executed: boolean; value: T | null } {
    if (this._map.has(key)) {
      return { executed: false, value: this._map.get(key) as T };
    }
    const v = fn();
    this._map.set(key, v);
    return { executed: true, value: v };
  }

  get(key: string): T | undefined {
    return this._map.get(key);
  }

  has(key: string): boolean {
    return this._map.has(key);
  }

  clear(): void {
    this._map.clear();
  }
}

/** 防抖窗口（秒）：窗口内重复请求直接拒绝 */
export class CooldownGuard {
  private _until = 0;
  constructor(private readonly duration: number) {}
  tryConsume(now: number): boolean {
    if (now < this._until) return false;
    this._until = now + this.duration;
    return true;
  }
  reset(): void {
    this._until = 0;
  }
}
