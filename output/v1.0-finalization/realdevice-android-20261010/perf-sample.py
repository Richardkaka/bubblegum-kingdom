#!/usr/bin/env python3
"""真机帧率取证：在战斗负载窗口内轮询 SurfaceFlinger 逐帧呈现时间戳，算 FPS 与掉帧分布。

为什么不用 dumpsys gfxinfo：小游戏走 SurfaceView(BLAST) 直出，
gfxinfo 的 FrameStats 只统计微信 ViewRootImpl，reset 后 6 秒读数恒为 0，不是有效通道。

用法：perf-sample.py <秒数> [--load]
  --load 时在采样窗口内持续下发移动/放弹指令（模拟真实战斗）
"""
import subprocess
import sys
import time
import json
import statistics

ENV_PREFIX = ["adb", "-P", "5038", "-s", "192.168.110.87:5555"]
LAYER = "bae71cd SurfaceView[com.tencent.mm/com.tencent.mm.plugin.appbrand.ui.AppBrandUI1](BLAST)#156079"
REFRESH_NS = 16_666_666


def sh(args, timeout=20):
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout).stdout


def frames():
    out = sh(ENV_PREFIX + ["shell", f"dumpsys SurfaceFlinger --latency '{LAYER}'"])
    fs = []
    for line in out.splitlines()[1:]:
        p = line.split()
        if len(p) == 3 and p[0].isdigit():
            fs.append((int(p[0]), int(p[1]), int(p[2])))
    return fs


def load_ops(deadline):
    """交替移动与放弹；放弹频率压低以免自杀伤中断采样。"""
    seq = [
        ["input", "swipe", "636", "1500", "636", "1250", "200"],
        ["input", "swipe", "636", "1500", "830", "1500", "200"],
        ["input", "swipe", "636", "1500", "636", "1750", "200"],
        ["input", "swipe", "636", "1500", "442", "1500", "200"],
    ]
    i = 0
    while time.time() < deadline:
        sh(ENV_PREFIX + ["shell"] + seq[i % len(seq)])
        if i % 8 == 7:
            sh(ENV_PREFIX + ["shell", "input", "tap", "1118", "2678"])
        i += 1
        time.sleep(0.12)
    return i


def main():
    duration = float(sys.argv[1]) if len(sys.argv) > 1 else 20.0
    do_load = "--load" in sys.argv
    baseline = max((f[1] for f in frames()), default=0)
    seen = {}
    t0 = time.time()
    deadline = t0 + duration

    if do_load:
        import threading
        th = threading.Thread(target=load_ops, args=(deadline,))
        th.start()

    while time.time() < deadline:
        for f in frames():
            seen[f[1]] = f
        time.sleep(0.9)

    if do_load:
        th.join()

    t1 = time.time()
    # SurfaceFlinger 用开机单调钟，窗口只能按时间戳差分，不能和 epoch 对齐
    presents = sorted(p for p in seen if p > baseline)
    if len(presents) < 5:
        print(json.dumps({"error": "insufficient frames", "count": len(presents)}))
        return

    deltas = [b - a for a, b in zip(presents, presents[1:])]
    # 采样轮询之间若有 >500ms 的空档说明 surface 停更（掉前台/息屏），不计入帧分布
    kept = [d for d in deltas if d < 500_000_000]
    gaps = len(deltas) - len(kept)
    ms = [d / 1e6 for d in kept]
    vsyncs = [round(d / REFRESH_NS) for d in kept]
    dropped = [m for m in ms if m > REFRESH_NS / 1e6 * 1.5]
    span_s = (presents[-1] - presents[0]) / 1e9

    report = {
        "channel": "SurfaceFlinger --latency on minigame BLAST SurfaceView",
        "device": "OnePlus PLK110 1272x2772@560dpi, WeChat minigame appbrand1",
        "build": "identity-8: HEAD b60f692, wechat JS 863ef079eb4f5c00",
        "wall_window_s": round(t1 - t0, 2),
        "frames_observed": len(presents),
        "fps": round(len(presents) / span_s, 1) if span_s > 0 else None,
        "interval_ms": {
            "min": round(min(ms), 2),
            "median": round(statistics.median(ms), 2),
            "p90": round(statistics.quantiles(ms, n=10)[8], 2) if len(ms) > 10 else None,
            "p99": round(statistics.quantiles(ms, n=100)[98], 2) if len(ms) > 100 else None,
            "max": round(max(ms), 2),
            "mean": round(statistics.mean(ms), 2),
        },
        "stall_gaps_excluded": gaps,
        "frames_over_1_5_vsync": len(dropped),
        "jank_rate_pct": round(100 * len(dropped) / len(ms), 2) if ms else None,
        "vsync_multiple_histogram": {k: vsyncs.count(k) for k in sorted(set(vsyncs))},
        "load_ops_issued": do_load,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
