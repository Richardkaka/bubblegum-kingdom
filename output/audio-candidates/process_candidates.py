#!/usr/bin/env python3
"""候选 BGM 处理：mp3 → 裁剪循环段(head-over-tail crossfade) → 峰值归一 → wav。
无第三方依赖；配合 afconvert 做编解码。"""
import json, math, os, struct, subprocess, sys, wave

SR = 44100

def decode(mp3, wavpath):
    subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16', mp3, '-o', wavpath], check=True)

def read_wav(p):
    with wave.open(p) as w:
        n, ch, sr = w.getnframes(), w.getnchannels(), w.getframerate()
        data = w.readframes(n)
    xs = struct.unpack(f'<{n*ch}h', data)
    frames = [[xs[i*ch:(i+1)*ch] for i in range(n)]] [0]
    return frames, sr

def rms_win(frames, start, length, hop=1):
    acc = 0.0; cnt = 0
    for i in range(start, start + length, max(1, int(hop*SR*0.01)) if False else 441):
        s = sum(f[0]*f[0] + f[1]*f[1] for f in frames[i:i+220])
        acc += s; cnt += 1
    return math.sqrt(acc / max(1, cnt*440))

def quietest_near(frames, sr, target, win):
    """在 target±1.2s 内找窗口能量最低点作为裁剪点"""
    lo = max(0, target - int(1.2*sr)); hi = min(len(frames)-win, target + int(1.2*sr))
    best, bp = None, target
    step = sr // 10
    t = lo
    while t < hi:
        e = sum(f[0]*f[0] + f[1]*f[1] for f in frames[t:t+win:11])
        if best is None or e < best: best, bp = e, t
        t += step
    return bp

def process(mp3, out_wav, seg_start=6.0, keep=45.0, xfade=1.2):
    tmp = out_wav + '.full.wav'
    decode(mp3, tmp)
    frames, sr = read_wav(tmp)
    n = len(frames)
    s0 = int(seg_start * sr)
    win = int(keep * sr)
    if s0 + win + sr > n:  # 曲太短则整曲收口
        s0 = int(2 * sr); win = min(win, n - s0 - sr // 2)
    e0 = quietest_near(frames, sr, s0 + win, sr // 50)
    T = int(xfade * sr)
    seg = frames[s0:e0]  # 长度 L
    L = len(seg)
    # head-over-tail crossfade → 输出长 L-T，循环播放无缝
    out = []
    for i in range(L - T):
        if i < T:
            a = i / T
            x = [seg[T + i][c] * a + seg[L - T + i][c] * (1 - a) for c in (0, 1)]
        else:
            x = list(seg[T + i])
        # 全局淡入淡出防爆音（首尾30ms）
        f = min(1.0, i / (0.03*sr), (L - T - i) / (0.03*sr))
        out.append([max(-32767, min(32767, v * f)) for v in x])
    peak = max(max(abs(v[0]), abs(v[1])) for v in out) or 1
    g = 0.89 * 32767 / peak
    with wave.open(out_wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b''.join(struct.pack('<2h', int(v[0]*g), int(v[1]*g)) for v in out))
    os.remove(tmp)
    return len(out) / sr

if __name__ == '__main__':
    cfg = json.load(open(sys.argv[1]))
    report = []
    for item in cfg:
        dur = process(item['mp3'], item['wav'], item.get('start', 6.0), item.get('keep', 45.0))
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', str(item.get('bitrate', 128000)), item['wav'], '-o', item['m4a']], check=True)
        size = os.path.getsize(item['m4a'])
        report.append({**{k: item[k] for k in ('m4a', 'title', 'role')}, 'sec': round(dur, 1), 'kb': size // 1024})
        print('done', item['title'], round(dur, 1), 's', size // 1024, 'KB')
    json.dump(report, open(sys.argv[1] + '.report.json', 'w'), ensure_ascii=False, indent=1)
