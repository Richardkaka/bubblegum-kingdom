#!/usr/bin/env python3
"""过渡版占位音乐合成（T3 正式 Suno 素材到位前的可听替代）。

修 H2「噪音」：不再用连续正弦长音+颤音，改为真实作曲结构：
- bgm_battle: 120bpm C 大调五声音阶 chiptune，旋律+三角波贝斯+噪声 hi-hat，8 小节无缝循环
- bgm_menu:   90bpm 音乐盒（非谐波铃音衰减），稀疏琶音，8 小节循环
纯标准库合成 PCM WAV，由 generate-original-audio.sh 同款 afconvert 管线转 m4a。
"""
import math
import os
import struct
import sys
import wave

SR = 44100


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12.0)


def env_pluck(t, dur, attack=0.005, hold=0.6, release=0.05):
    """ADSR：attack 后衰减到 hold 电平，尾部 release 归零（无长鸣）"""
    if t < attack:
        return t / attack
    if t > dur - release:
        return max(0.0, (dur - t) / release)
    d = min(1.0, (t - attack) / 0.08)
    return (1 - d) + d * hold


def square_lead(freq, t, harm=9):
    """限带方波（奇次谐波 1/n），泡泡糖主奏"""
    v = 0.0
    for k in range(1, harm + 1, 2):
        v += math.sin(2 * math.pi * freq * k * t) / k
    return v * (math.pi / 4)


def triangle(freq, t):
    return math.asin(math.sin(2 * math.pi * freq * t)) * (2 / math.pi)


def musicbox(freq, t):
    """音乐盒：基音+非谐波泛音，指数衰减"""
    return (
        math.sin(2 * math.pi * freq * t) * math.exp(-t * 3.2)
        + 0.30 * math.sin(2 * math.pi * freq * 2.76 * t) * math.exp(-t * 6.0)
        + 0.10 * math.sin(2 * math.pi * freq * 5.40 * t) * math.exp(-t * 9.0)
    )


def add_note(buf, start, dur, fn, amp):
    i0 = int(start * SR)
    n = int(dur * SR)
    for j in range(n):
        i = i0 + j
        if i >= len(buf):
            break
        t = j / SR
        buf[i] += fn(t) * amp


def noise_hit(buf, start, dur, amp):
    """确定性伪随机噪声（hi-hat）"""
    i0 = int(start * SR)
    n = int(dur * SR)
    seed = i0 * 1103515245 + 12345
    prev = 0.0
    for j in range(n):
        i = i0 + j
        if i >= len(buf):
            break
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        w = (seed / 0x7FFFFFFF) * 2 - 1
        prev = 0.35 * prev + 0.65 * w  # 简易高通保持"沙"感
        env = math.exp(-j / (SR * 0.02))
        buf[i] += prev * env * amp


def write_wav(path, buf):
    peak = max(1e-6, max(abs(x) for x in buf))
    scale = 0.8 / peak
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        frames = bytearray()
        for x in buf:
            v = math.tanh(x * scale * 1.4) / 1.4  # 软限幅
            frames += struct.pack("<h", int(max(-1, min(1, v)) * 32767))
        w.writeframes(bytes(frames))


def battle():
    bpm = 120.0
    beat = 60.0 / bpm
    e = beat / 2  # 八分音符 0.25s
    bars = 8
    total = int(bars * 4 * beat * SR)
    buf = [0.0] * total

    # C 五声旋律（midi）：E=76 G=79 A=81 C6=84 D=74 C=72
    mel = [
        76, 76, 79, 81, 79, 76, 74, 72,   # bar1-2: E E G A G E D C
        74, 76, 79, 76, 74, 72, 74, 0,    # bar3-4
        76, 76, 79, 81, 84, 81, 79, 76,   # bar5-6: 上行
        79, 76, 74, 72, 74, 72, 0, 0,     # bar7-8: 落回 C，循环衔接
    ]
    for k, m in enumerate(mel):
        if m:
            add_note(buf, k * e, e * 0.92, lambda t, f=midi(m): square_lead(f, t), 0.30)

    # 贝斯：C G Am F ×2，每拍八分根音+五度（推动感）
    bass_roots = [48, 43, 45, 41, 48, 43, 45, 41]
    for b, root in enumerate(bass_roots):
        for s in range(8):
            t0 = (b * 8 + s) * e
            n = root + (7 if s % 4 == 2 else 0)
            add_note(buf, t0, e * 0.8, lambda tt, f=midi(n): triangle(f, tt), 0.34)

    # hi-hat：每八分，四分重音
    for s in range(bars * 8):
        noise_hit(buf, s * e, 0.05, 0.10 if s % 2 == 0 else 0.05)
    return buf


def menu():
    bpm = 90.0
    beat = 60.0 / bpm
    q = beat / 2  # 八分 0.333s
    bars = 8
    total = int(bars * 4 * beat * SR)
    buf = [0.0] * total

    # A 五声音乐盒琶音（midi）：A4=69 C5=72 D5=74 E5=76 G5=79
    pats = [
        [69, 76, 81, 76, 72, 76, 81, 84],
        [67, 76, 79, 76, 71, 74, 79, 74],
        [65, 77, 81, 77, 72, 76, 81, 76],
        [69, 76, 81, 88, 84, 81, 76, 72],
        [69, 74, 79, 74, 72, 76, 81, 76],
        [67, 74, 79, 74, 71, 76, 79, 76],
        [65, 72, 77, 72, 65, 74, 77, 74],
        [69, 76, 81, 76, 72, 76, 69, 0],   # 落回 A，无缝循环
    ]
    for b, pat in enumerate(pats):
        for s, m in enumerate(pat):
            if m:
                t0 = (b * 8 + s) * q
                add_note(buf, t0, q * 2.2, lambda tt, f=midi(m): musicbox(f, tt), 0.34)
        low = [45, 43, 41, 45, 45, 43, 41, 45][b]
        add_note(buf, b * 8 * q, q * 1.5, lambda tt, f=midi(low): musicbox(f, tt), 0.22)
    return buf


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    write_wav(os.path.join(out, "bgm_battle.wav"), battle())
    write_wav(os.path.join(out, "bgm_menu.wav"), menu())
    print(f"wrote {out}/bgm_battle.wav {out}/bgm_menu.wav")


if __name__ == "__main__":
    main()
