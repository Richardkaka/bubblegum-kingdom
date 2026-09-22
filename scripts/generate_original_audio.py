#!/usr/bin/env python3
"""Generate deterministic, project-owned PCM sources without third-party samples."""

from __future__ import annotations

import math
import struct
import sys
import wave
from pathlib import Path

RATE = 44_100


def write_wave(path: Path, seconds: float, sample_fn) -> None:
    frames = bytearray()
    count = int(RATE * seconds)
    for i in range(count):
        value = max(-1.0, min(1.0, sample_fn(i / RATE, seconds)))
        frames.extend(struct.pack("<h", int(value * 32767)))
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(frames)


def chord(freqs: tuple[float, ...], tremolo_hz: float):
    def sample(t: float, _seconds: float) -> float:
        tremolo = 0.82 + 0.18 * math.sin(2 * math.pi * tremolo_hz * t)
        return tremolo * sum(math.sin(2 * math.pi * f * t) for f in freqs) * 0.055
    return sample


def effect(freq: float, decay: float, harmonic: float = 0.25):
    def sample(t: float, seconds: float) -> float:
        env = math.exp(-decay * t) * max(0.0, min(1.0, (seconds - t) / 0.03))
        body = math.sin(2 * math.pi * freq * t)
        overtone = math.sin(2 * math.pi * freq * 2 * t) * harmonic
        return (body + overtone) * env * 0.24
    return sample


def main() -> None:
    target = Path(sys.argv[1])
    target.mkdir(parents=True, exist_ok=True)
    write_wave(target / "bgm_menu.wav", 8.0, chord((220, 277, 330), 3))
    write_wave(target / "bgm_battle.wav", 8.0, chord((196, 247, 294), 6))
    specs = {
        "sfx_bomb_place": (180, 0.16, 9.0),
        "sfx_explosion": (72, 0.42, 4.0),
        "sfx_player_hurt": (125, 0.28, 6.0),
        "sfx_enemy_die": (360, 0.20, 8.0),
        "sfx_coin": (880, 0.14, 10.0),
        "sfx_skill_pick": (660, 0.34, 5.0),
        "sfx_ui_click": (520, 0.08, 14.0),
        "sfx_level_clear": (784, 0.45, 4.0),
        "sfx_death": (110, 0.70, 3.0),
        "sfx_victory": (988, 0.80, 2.5),
    }
    for name, (freq, seconds, decay) in specs.items():
        write_wave(target / f"{name}.wav", seconds, effect(freq, decay))


if __name__ == "__main__":
    main()
