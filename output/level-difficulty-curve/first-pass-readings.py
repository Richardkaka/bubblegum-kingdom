#!/usr/bin/env python3
"""只读聚合器 2：从原始仿真报告算「第一遍（空档第 1 局）通过了几个层」。

为什么单独一个脚本：aggregate-readings.py 里的「首遍推进层」用的是 `layersReached - 1`
（到达层号减一），全清时会少数一层；本脚本直接数 results 串里的 `N:clear` 段，口径更准。

手别（tier）不靠文件名猜：按 agentParams 判定——带 visionRadius 的是「严格手」（有注意力半径），
不带的是「宽松手」（全图视野）。这比文件名可靠，因为历史上两种命名都出现过。

用法：python3 first-pass-readings.py
纪律：禁止手写数字，台账／总结里的「首遍通过层数」必须能由本脚本复现。
"""
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))

CANDIDATES = [
    ("D24 改前基线", ["strict-old-curve.json", "strict-old-sim-verify.json",
                      "hand2-old-curve.json", "hand2-old-verify.json"]),
    ("D25", ["hand2-new-curve.json", "hand2-new-verify.json",
             "power-d25-strict-p3.json", "power-d25-strict-p4.json",
             "hand2-lenient-d25-curve.json", "hand2-lenient-d25-verify.json",
             "power-d25-lenient-p3.json", "power-d25-lenient-p4.json"]),
    ("D26", ["l3only-strict-curve.json", "l3only-strict-verify.json",
             "l3only-strict-p3.json", "l3only-strict-p4.json",
             "l3only-lenient-curve.json", "l3only-lenient-verify.json",
             "l3only-lenient-p3.json", "l3only-lenient-p4.json"]),
    ("平滑（未采用）", ["smooth-strict-curve.json", "smooth-strict-verify.json",
                       "power-smooth-strict-p3.json", "power-smooth-strict-p4.json",
                       "smooth-lenient-curve.json", "smooth-lenient-verify.json",
                       "power-smooth-lenient-p3.json", "power-smooth-lenient-p4.json"]),
    ("D27（落地）", ["d27-landed-strict-sim-curve.json", "d27-landed-strict-sim-verify.json",
                    "d27-landed-strict-sim-p3.json", "d27-landed-strict-sim-p4.json",
                    "d27-landed-lenient-sim-curve.json", "d27-landed-lenient-sim-verify.json",
                    "d27-landed-lenient-sim-p3.json", "d27-landed-lenient-sim-p4.json"]),
    ("D28 落地（第 5 层 16 面墙·画面中心格判定）",
     ["l5-landed-strict-sim-curve.json", "l5-landed-strict-sim-verify.json",
      "l5-landed-strict-sim-p3.json", "l5-landed-strict-sim-p4.json",
      "l5-landed-lenient-sim-curve.json", "l5-landed-lenient-sim-verify.json",
      "l5-landed-lenient-sim-p3.json", "l5-landed-lenient-sim-p4.json"]),
    ("N-10 重做（同配置，判定改两张可见墨迹交叠）",
     ["ink-strict-sim-curve.json", "ink-strict-sim-verify.json",
      "ink-strict-sim-p3.json", "ink-strict-sim-p4.json",
      "ink-lenient-sim-curve.json", "ink-lenient-sim-verify.json",
      "ink-lenient-sim-p3.json", "ink-lenient-sim-p4.json"]),
]

TIERS = ["novice", "casual", "expert"]


def rows(files):
    out = []
    for f in files:
        path = os.path.join(HERE, f)
        if not os.path.exists(path):
            continue
        r = json.load(open(path))
        assert r["protocol"]["numbersModified"] is False, "%s 读数被改过，拒算" % f
        hand = "严格" if "strict" in json.dumps([p.get("agentParams", {}) for p in r["profiles"]]) else "宽松"
        seed = r["protocol"]["baseSeed"]
        for p in r["profiles"]:
            params = p.get("agentParams", {})
            hand = "严格" if params.get("visionRadius") else "宽松"
            tier = next((t for t in TIERS if p["profile"].endswith(t)), p["profile"])
            t = next(x for x in p["trajectory"] if x["attempt"] == 1)
            cleared = len(re.findall(r"\d+:clear", t["results"]))
            out.append((hand, tier, seed, cleared))
    return out


if __name__ == "__main__":
    print("口径：空档第 1 局（＝真人第一次玩）逐层 clear 计数；每个数据点＝1 个种子。")
    print("手别由 agentParams 判定：带 visionRadius＝严格手（有注意力半径），不带＝宽松手。\n")
    for cand, files in CANDIDATES:
        data = rows(files)
        print("### %s" % cand)
        for hand in ["严格", "宽松"]:
            for tier in TIERS:
                vals = [c for h, t, s, c in data if h == hand and t == tier]
                if not vals:
                    print("  %s手 %-8s 无批次" % (hand, tier))
                    continue
                vals.sort()
                print("  %s手 %-8s 首遍通过层=%s  （n=%d，最少 %d，最多 %d）"
                      % (hand, tier, vals, len(vals), vals[0], vals[-1]))
