/** Cocos runtime audio adapter: one BGM channel plus a pooled one-shot SFX channel. */

import { AudioClip, AudioSource, Node, resources } from 'cc';
import { AudioPlayerLike } from './AudioManager';

const AUDIO_PATHS: Record<string, string> = {
  bgm_menu: 'audio/bgm_menu',
  bgm_battle: 'audio/bgm_battle',
  sfx_bomb_place: 'audio/sfx_bomb_place',
  sfx_explosion: 'audio/sfx_explosion',
  sfx_player_hurt: 'audio/sfx_player_hurt',
  sfx_enemy_die: 'audio/sfx_enemy_die',
  sfx_coin: 'audio/sfx_coin',
  sfx_skill_pick: 'audio/sfx_skill_pick',
  sfx_ui_click: 'audio/sfx_ui_click',
  sfx_level_clear: 'audio/sfx_level_clear',
  sfx_death: 'audio/sfx_death',
  sfx_victory: 'audio/sfx_victory',
};

export class CocosAudioPlayer implements AudioPlayerLike {
  private readonly _bgm: AudioSource;
  private readonly _sfx: AudioSource;
  private readonly _cache = new Map<string, AudioClip>();
  private _currentBgm: string | null = null;
  // 单飞代际号：背靠背换 BGM 时，旧请求加载完成若已被更新请求取代则丢弃（修 H6 竞态）
  private _bgmSeq = 0;

  constructor(parent: Node) {
    const bgmNode = new Node('AudioBgm');
    const sfxNode = new Node('AudioSfx');
    parent.addChild(bgmNode);
    parent.addChild(sfxNode);
    this._bgm = bgmNode.addComponent(AudioSource);
    this._sfx = sfxNode.addComponent(AudioSource);
    this._bgm.playOnAwake = false;
    this._sfx.playOnAwake = false;
  }

  async play(id: string, opts: { loop?: boolean; volume?: number } = {}): Promise<void> {
    if (!opts.loop) {
      const clip = await this._load(id);
      this._sfx.playOneShot(clip, Math.max(0, Math.min(1, opts.volume ?? 0.7)));
      return;
    }
    // BGM 单飞：请求发起即占代际号；加载是异步的，await 后若已有更新的 BGM 请求则丢弃本次落地（修 H6）
    const seq = ++this._bgmSeq;
    const volume = Math.max(0, Math.min(1, opts.volume ?? 0.35));
    const clip = await this._load(id);
    if (seq !== this._bgmSeq) return;
    // 同曲幂等：若正播放同一 clip 且 loop，只调音量不重播
    if (this._currentBgm === id && this._bgm.clip === clip && this._bgm.playing && this._bgm.loop) {
      this._bgm.volume = volume;
      return;
    }
    this._bgm.stop();
    this._bgm.clip = clip;
    this._bgm.loop = true;
    this._bgm.volume = volume;
    this._currentBgm = id;
    this._bgm.play();
  }

  stop(id: string): void {
    if (id !== this._currentBgm) return;
    this._bgmSeq++; // 作废进行中的加载
    this._bgm.stop();
    this._currentBgm = null;
  }

  stopAll(): void {
    this._bgmSeq++;
    this._bgm.stop();
    this._sfx.stop();
    this._currentBgm = null;
  }

  setBgmVolume(volume: number): void {
    if (!this._currentBgm) return;
    this._bgm.volume = Math.max(0, Math.min(1, volume));
  }

  pauseBgm(): void {
    if (this._bgm.playing) this._bgm.pause();
  }

  resumeBgm(): void {
    if (this._currentBgm && !this._bgm.playing) this._bgm.play();
  }

  isBgmPlaying(): boolean {
    return !!this._currentBgm && this._bgm.playing;
  }

  bgmState(): { clip: string | null; playing: boolean; volume: number } {
    return { clip: this._currentBgm, playing: this._bgm.playing, volume: this._bgm.volume };
  }

  diagnostics(): unknown {
    return {
      adapter: 'cocos-audio-source',
      currentBgm: this._currentBgm,
      bgmPlaying: this._bgm.playing,
      bgmVolume: this._bgm.volume,
      loadedCount: this._cache.size,
      loadedIds: Array.from(this._cache.keys(), (id) => String(id)).sort(),
    };
  }

  private _load(id: string): Promise<AudioClip> {
    const hit = this._cache.get(id);
    if (hit) return Promise.resolve(hit);
    const path = AUDIO_PATHS[id];
    if (!path) return Promise.reject(new Error(`unknown_audio:${id}`));
    return new Promise<AudioClip>((resolve, reject) => {
      resources.load(path, AudioClip, (err, clip) => {
        if (err || !clip) {
          reject(err ?? new Error(`audio_load_failed:${id}`));
          return;
        }
        this._cache.set(id, clip);
        resolve(clip);
      });
    });
  }
}
