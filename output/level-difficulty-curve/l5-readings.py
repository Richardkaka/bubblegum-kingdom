#!/usr/bin/env python3
"""N-14 只读分析：第 5 层（layer=5）在 N10后 基线上的实测结构读数。
用法：python3 l5-readings.py  （数字全部来自同目录原始 json，禁止手写台账）"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
FILES = [
    ("严格", "n10-post-strict-sim-curve.json"),
    ("严格", "n10-post-strict-sim-verify.json"),
    ("严格", "n10-post-strict-sim-p3.json"),
    ("严格", "n10-post-strict-sim-p4.json"),
    ("宽松", "n10-post-lenient-sim-curve.json"),
    ("宽松", "n10-post-lenient-sim-verify.json"),
    ("宽松", "n10-post-lenient-sim-p3.json"),
    ("宽松", "n10-post-lenient-sim-p4.json"),
]


def main():
    rows = {}
    for hand, fn in FILES:
        r = json.load(open(os.path.join(HERE, fn)))
        assert r["protocol"]["numbersModified"] is False, "读数被改过，拒算"
        for p in r["profiles"]:
            prof = p["profile"]
            for lay in p["perLayer"]:
                if lay["layer"] not in (4, 5):
                    continue
                k = (hand, prof, lay["layer"])
                a = rows.setdefault(k, dict(played=0, deaths=0, timeouts=0, t=0.0,
                                            hc=0.0, hb=0.0, hp=0.0, n=0))
                a["played"] += lay["played"]
                a["deaths"] += lay["deaths"]
                a["timeouts"] += lay["timeouts"]
                if lay["avgTimeS"] is not None and lay["played"]:
                    a["t"] += lay["avgTimeS"] * lay["played"]
                    a["n"] += lay["played"]
                for src, key in (("avgHpLostContact", "hc"), ("avgHpLostOwnBomb", "hb"),
                                 ("avgHpLostProjectile", "hp")):
                    if lay[src] is not None and lay["played"]:
                        a[key] += lay[src] * lay["played"]
        # 轨迹里的引爆/伤害来源归因（只在第 5 层段落统计）
    out = {}
    for (hand, prof, layer), a in sorted(rows.items()):
        played = a["played"]
        out[f"{hand}/{prof}/L{layer}"] = {
            "played": played,
            "deathPct": round(a["deaths"] / played * 100, 1) if played else None,
            "timeoutPct": round(a["timeouts"] / played * 100, 1) if played else None,
            "clearPct": round((played - a["deaths"] - a["timeouts"]) / played * 100, 1) if played else None,
            "avgTimeS": round(a["t"] / a["n"], 1) if a["n"] else None,
            "hpLost_contact": round(a["hc"] / played, 2) if played else None,
            "hpLost_ownBomb": round(a["hb"] / played, 2) if played else None,
            "hpLost_projectile": round(a["hp"] / played, 2) if played else None,
        }
    print(json.dumps(out, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
