/**
 * AudioManager.ts — BGM/SFX 播放规则（防叠、静音持久、失败不阻断）
 * 实际声音资源由 UI/场景层注入 player；本层管策略与状态。
 */

export interface AudioPlayerLike {
  play(id: string, opts?: { loop?: boolean; volume?: number }): Promise<void> | void;
  stop(id: string): void;
  stopAll(): void;
  setBgmVolume?(volume: number): void;
  pauseBgm?(): void;
  resumeBgm?(): void;
  bgmState?(): { clip: string | null; playing: boolean; volume: number };
  diagnostics?(): unknown;
}

export interface AudioSettings {
  bgmMuted: boolean;
  sfxMuted: boolean;
}

export interface AudioEventId {
  id: string;
  kind: 'bgm' | 'sfx';
  /** 防叠最小间隔秒；0=允许较密但仍建议 */
  minIntervalSec: number;
}

/** 默认音频事件表（占位 id，资源台账见 dev-docs/v1.0/07） */
export const AUDIO_EVENTS: Record<string, AudioEventId> = {
  bgm_battle: { id: 'bgm_battle', kind: 'bgm', minIntervalSec: 0 },
  bgm_menu: { id: 'bgm_menu', kind: 'bgm', minIntervalSec: 0 },
  sfx_bomb_place: { id: 'sfx_bomb_place', kind: 'sfx', minIntervalSec: 0.08 },
  sfx_explosion: { id: 'sfx_explosion', kind: 'sfx', minIntervalSec: 0.08 },
  sfx_player_hurt: { id: 'sfx_player_hurt', kind: 'sfx', minIntervalSec: 0.2 },
  sfx_enemy_die: { id: 'sfx_enemy_die', kind: 'sfx', minIntervalSec: 0.05 },
  sfx_coin: { id: 'sfx_coin', kind: 'sfx', minIntervalSec: 0.05 },
  sfx_skill_pick: { id: 'sfx_skill_pick', kind: 'sfx', minIntervalSec: 0.1 },
  sfx_ui_click: { id: 'sfx_ui_click', kind: 'sfx', minIntervalSec: 0.05 },
  sfx_level_clear: { id: 'sfx_level_clear', kind: 'sfx', minIntervalSec: 0.3 },
  sfx_death: { id: 'sfx_death', kind: 'sfx', minIntervalSec: 0.3 },
  sfx_victory: { id: 'sfx_victory', kind: 'sfx', minIntervalSec: 0.3 },
};

export type BgmMode = 'normal' | 'duck' | 'shop';

/** 相位×音量策略（music-design.md §1 v1.1）：normal 0.35 / duck(技能面板) 0.12 / shop(结算+商店垫乐) 0.25 */
export const BGM_MODE_VOLUME: Record<BgmMode, number> = { normal: 0.35, duck: 0.12, shop: 0.25 };

export class AudioManager {
  private _settings: AudioSettings = { bgmMuted: false, sfxMuted: false };
  private _lastPlay = new Map<string, number>();
  private _currentBgm: string | null = null;
  private _bgmMode: BgmMode = 'normal';
  private _failed = new Set<string>();
  private _triggerLog: Array<{ id: string; at: number; skipped: boolean; reason?: string }> = [];

  constructor(private player: AudioPlayerLike) {}

  get settings(): AudioSettings {
    return { ...this._settings };
  }

  get triggerLog(): Array<{ id: string; at: number; skipped: boolean; reason?: string }> {
    return [...this._triggerLog];
  }

  get diagnostics(): unknown {
    return this.player.diagnostics?.() ?? { adapter: 'unknown' };
  }

  loadSettings(s: AudioSettings): void {
    this._settings = { ...s };
  }

  setBgmMuted(m: boolean): void {
    this._settings.bgmMuted = m;
    if (m && this._currentBgm) {
      try {
        this.player.stop(this._currentBgm);
      } catch {
        /* ignore */
      }
    } else if (!m && this._currentBgm) {
      // 用户主动解除静音时恢复当前曲目；首次启动仍由用户手势触发。
      void this.play(this._currentBgm, performance.now() / 1000);
    }
  }

  setSfxMuted(m: boolean): void {
    this._settings.sfxMuted = m;
  }

  private log(id: string, skipped: boolean, reason?: string): void {
    this._triggerLog.push({ id, at: Date.now(), skipped, reason });
    if (this._triggerLog.length > 200) this._triggerLog.shift();
  }

  async play(eventKey: string, nowSec: number): Promise<boolean> {
    const def = AUDIO_EVENTS[eventKey];
    if (!def) {
      this.log(eventKey, true, 'unknown_event');
      return false;
    }
    if (def.kind === 'bgm' && this._settings.bgmMuted) {
      this.log(eventKey, true, 'bgm_muted');
      return false;
    }
    if (def.kind === 'sfx' && this._settings.sfxMuted) {
      this.log(eventKey, true, 'sfx_muted');
      return false;
    }
    if (this._failed.has(eventKey)) {
      this.log(eventKey, true, 'load_failed');
      return false;
    }
    const last = this._lastPlay.get(eventKey) ?? -999;
    if (nowSec - last < def.minIntervalSec) {
      this.log(eventKey, true, 'cooldown');
      return false;
    }
    try {
      if (def.kind === 'bgm') {
        if (this._currentBgm && this._currentBgm !== eventKey) {
          try {
            this.player.stop(this._currentBgm);
          } catch {
            /* ignore */
          }
        }
        this._currentBgm = eventKey;
        await this.player.play(eventKey, { loop: true, volume: BGM_MODE_VOLUME[this._bgmMode] });
      } else {
        await this.player.play(eventKey, { loop: false });
      }
      this._lastPlay.set(eventKey, nowSec);
      this.log(eventKey, false);
      return true;
    } catch (err) {
      this._failed.add(eventKey);
      this.log(eventKey, true, `error:${String(err)}`);
      return false; // 不阻断游戏
    }
  }

  /** 切换 BGM 音量相位并即时作用于正在播放的 BGM（不重播，避免爆音/跳头） */
  setBgmMode(mode: BgmMode): void {
    this._bgmMode = mode;
    if (!this._settings.bgmMuted && this._currentBgm) {
      try {
        this.player.setBgmVolume?.(BGM_MODE_VOLUME[mode]);
      } catch {
        /* ignore */
      }
    }
  }

  duckBgm(): void {
    this.setBgmMode('duck');
  }

  unduckBgm(): void {
    this.setBgmMode('normal');
  }

  /** 结束/结算：完全停掉当前 BGM（用户核心抱怨点：音乐永不停） */
  stopBgm(): void {
    if (this._currentBgm) {
      try {
        this.player.stop(this._currentBgm);
      } catch {
        /* ignore */
      }
    }
    this._currentBgm = null;
  }

  /** 切后台：挂起当前 BGM（保留进度，配合 onShow 恢复） */
  pauseBgm(): void {
    try {
      this.player.pauseBgm?.();
    } catch {
      /* ignore */
    }
  }

  /** 切回前台：从挂起点恢复，不重新 play（防 FAQ「切回爆音」） */
  resumeBgm(): void {
    if (this._settings.bgmMuted) return;
    try {
      this.player.resumeBgm?.();
    } catch {
      /* ignore */
    }
  }

  /** 供 e2e/自动化断言：当前 BGM 通道真实状态 */
  bgmState(): { clip: string | null; playing: boolean; volume: number; mode: BgmMode; muted: boolean } {
    const s = this.player.bgmState?.() ?? { clip: this._currentBgm, playing: false, volume: 0 };
    return { ...s, mode: this._bgmMode, muted: this._settings.bgmMuted };
  }

  stopAll(): void {
    try {
      this.player.stopAll();
    } catch {
      /* ignore */
    }
    this._currentBgm = null;
  }
}

/** 空播放器：用于无资源环境，保证链路可测 */
export class NullAudioPlayer implements AudioPlayerLike {
  played: string[] = [];
  private _clip: string | null = null;
  private _playing = false;
  private _vol = 0.35;
  play(id: string, opts?: { loop?: boolean; volume?: number }): void {
    this.played.push(id);
    if (opts?.loop) {
      this._clip = id;
      this._playing = true;
      this._vol = opts.volume ?? 0.35;
    }
  }
  stop(id: string): void {
    if (this._clip === id) {
      this._clip = null;
      this._playing = false;
    }
  }
  stopAll(): void {
    this._clip = null;
    this._playing = false;
  }
  setBgmVolume(volume: number): void {
    this._vol = volume;
  }
  pauseBgm(): void {
    if (this._clip) this._playing = false;
  }
  resumeBgm(): void {
    if (this._clip) this._playing = true;
  }
  bgmState(): { clip: string | null; playing: boolean; volume: number } {
    return { clip: this._clip, playing: this._playing, volume: this._vol };
  }
  diagnostics(): unknown {
    return { adapter: 'null', played: [...this.played] };
  }
}
