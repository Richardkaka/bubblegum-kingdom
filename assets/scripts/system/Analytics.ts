/**
 * Analytics.ts — 关键行为记录（本地结构化；无真实用户时不伪造指标）
 */

export type AnalyticsEventType =
  | 'run_start'
  | 'run_end'
  | 'player_death'
  | 'run_clear'
  | 'revive_used'
  | 'coin_earned'
  | 'coin_spent'
  | 'meta_upgraded'
  | 'skill_chosen'
  | 'layer_enter'
  | 'layer_clear'
  | 'platform_reward'
  | 'platform_fail';

export interface AnalyticsEvent {
  type: AnalyticsEventType;
  /** 去重 ID：type + context key */
  dedupeId: string;
  at: number;
  runId: string;
  payload: Record<string, string | number | boolean>;
}

export class Analytics {
  private _events: AnalyticsEvent[] = [];
  private _seen = new Set<string>();

  list(): AnalyticsEvent[] {
    return [...this._events];
  }

  clear(): void {
    this._events = [];
    this._seen.clear();
  }

  /**
   * @returns true 若为首次记录
   */
  track(type: AnalyticsEventType, runId: string, payload: Record<string, string | number | boolean>, dedupeKey: string): boolean {
    const dedupeId = `${runId}:${type}:${dedupeKey}`;
    if (this._seen.has(dedupeId)) return false;
    this._seen.add(dedupeId);
    this._events.push({
      type,
      dedupeId,
      at: Date.now(),
      runId,
      payload,
    });
    return true;
  }

  count(type: AnalyticsEventType): number {
    return this._events.filter((e) => e.type === type).length;
  }
}

/** 后续指标只能由事件推导，禁止声称已达标 */
export function deriveFunnel(a: Analytics) {
  const starts = a.count('run_start');
  const ends = a.count('run_end');
  const clears = a.count('run_clear');
  const deaths = a.count('player_death');
  return {
    starts,
    ends,
    clears,
    deaths,
    clearRate: starts > 0 ? clears / starts : null,
    note: starts === 0 ? '无真实样本，禁止写达标' : '由本地事件推导，非上线指标',
  };
}
