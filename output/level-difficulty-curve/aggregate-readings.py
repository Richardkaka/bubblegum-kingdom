#!/usr/bin/env python3
"""只读聚合器：把同目录的仿真原始报告按「候选 × 手」合并成 04 号证据表的数字。
用途：台账里的每个读数都必须能由本脚本从原始 json 复现，禁止手写。
用法：python3 aggregate-readings.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SETS = {
    ("D25", "strict"): ["hand2-new-curve.json", "hand2-new-verify.json",
                        "power-d25-strict-p3.json", "power-d25-strict-p4.json"],
    ("D25", "lenient"): ["hand2-lenient-d25-curve.json", "hand2-lenient-d25-verify.json",
                         "power-d25-lenient-p3.json", "power-d25-lenient-p4.json"],
    ("D26", "strict"): ["l3only-strict-curve.json", "l3only-strict-verify.json",
                        "l3only-strict-p3.json", "l3only-strict-p4.json"],
    ("D26", "lenient"): ["l3only-lenient-curve.json", "l3only-lenient-verify.json",
                         "l3only-lenient-p3.json", "l3only-lenient-p4.json"],
    ("平滑", "strict"): ["smooth-strict-curve.json", "smooth-strict-verify.json",
                         "power-smooth-strict-p3.json", "power-smooth-strict-p4.json"],
    ("平滑", "lenient"): ["smooth-lenient-curve.json", "smooth-lenient-verify.json",
                          "power-smooth-lenient-p3.json", "power-smooth-lenient-p4.json"],
    ("D27", "strict"): ["l4only-strict-curve.json", "l4only-strict-verify.json",
                        "l4only-strict-p3.json", "l4only-strict-p4.json"],
    ("D27", "lenient"): ["l4only-lenient-curve.json", "l4only-lenient-verify.json",
                         "l4only-lenient-p3.json", "l4only-lenient-p4.json"],
    # 落地复现：不带 SIM_LEVEL 注入、直接读仓库配置重跑，读数必须与上面注入候选完全一致
    ("D27-落地", "strict"): ["d27-landed-strict-sim-curve.json", "d27-landed-strict-sim-verify.json",
                             "d27-landed-strict-sim-p3.json", "d27-landed-strict-sim-p4.json"],
    ("D27-落地", "lenient"): ["d27-landed-lenient-sim-curve.json", "d27-landed-lenient-sim-verify.json",
                              "d27-landed-lenient-sim-p3.json", "d27-landed-lenient-sim-p4.json"],
    # N-10 命中基准改画面格后重跑（同 4 种子 × 20 局 × 3 档，配置一字未动）
    ("N10后", "strict"): ["n10-post-strict-sim-curve.json", "n10-post-strict-sim-verify.json",
                          "n10-post-strict-sim-p3.json", "n10-post-strict-sim-p4.json"],
    ("N10后", "lenient"): ["n10-post-lenient-sim-curve.json", "n10-post-lenient-sim-verify.json",
                           "n10-post-lenient-sim-p3.json", "n10-post-lenient-sim-p4.json"],
    # N-14 第 5 层候选（每条只改一个字段，用 SIM_LEVEL 注入，真配置未动）
    ("L5墙16", "strict"): ["l5cand-l5walls16-strict-sim-curve.json", "l5cand-l5walls16-strict-sim-verify.json",
                           "l5cand-l5walls16-strict-sim-p3.json", "l5cand-l5walls16-strict-sim-p4.json"],
    ("L5墙16", "lenient"): ["l5cand-l5walls16-lenient-sim-curve.json", "l5cand-l5walls16-lenient-sim-verify.json",
                            "l5cand-l5walls16-lenient-sim-p3.json", "l5cand-l5walls16-lenient-sim-p4.json"],
    ("L5速0.90", "strict"): ["l5cand-l5speed090-strict-sim-curve.json", "l5cand-l5speed090-strict-sim-verify.json",
                             "l5cand-l5speed090-strict-sim-p3.json", "l5cand-l5speed090-strict-sim-p4.json"],
    ("L5速0.90", "lenient"): ["l5cand-l5speed090-lenient-sim-curve.json", "l5cand-l5speed090-lenient-sim-verify.json",
                              "l5cand-l5speed090-lenient-sim-p3.json", "l5cand-l5speed090-lenient-sim-p4.json"],
    ("L5追1只", "strict"): ["l5cand-l5chase1-strict-sim-curve.json", "l5cand-l5chase1-strict-sim-verify.json",
                            "l5cand-l5chase1-strict-sim-p3.json", "l5cand-l5chase1-strict-sim-p4.json"],
    ("L5追1只", "lenient"): ["l5cand-l5chase1-lenient-sim-curve.json", "l5cand-l5chase1-lenient-sim-verify.json",
                             "l5cand-l5chase1-lenient-sim-p3.json", "l5cand-l5chase1-lenient-sim-p4.json"],
    # N-10 重做：命中基准从"画面中心所在格"改为"两张可见墨迹交叠 ≥4px"（配置一字未动）
    # 对照基线＝D28落地（同 16 面墙配置、仍是画面中心格判定），二者只差命中规则这一个变量
    ("D28落地", "strict"): ["l5-landed-strict-sim-curve.json", "l5-landed-strict-sim-verify.json",
                            "l5-landed-strict-sim-p3.json", "l5-landed-strict-sim-p4.json"],
    ("D28落地", "lenient"): ["l5-landed-lenient-sim-curve.json", "l5-landed-lenient-sim-verify.json",
                             "l5-landed-lenient-sim-p3.json", "l5-landed-lenient-sim-p4.json"],
    ("N10墨迹", "strict"): ["ink-strict-sim-curve.json", "ink-strict-sim-verify.json",
                            "ink-strict-sim-p3.json", "ink-strict-sim-p4.json"],
    ("N10墨迹", "lenient"): ["ink-lenient-sim-curve.json", "ink-lenient-sim-verify.json",
                             "ink-lenient-sim-p3.json", "ink-lenient-sim-p4.json"],
    # D29：墨迹基准下重还第 5 层难度债（追人怪 2→1，单变量，SIM_LEVEL 注入候选）
    ("L5追1只(墨迹候选)", "strict"): ["inkc-l5chase1-d28base-strict-sim-curve.json",
                                      "inkc-l5chase1-d28base-strict-sim-verify.json",
                                      "inkc-l5chase1-d28base-strict-sim-p3.json",
                                      "inkc-l5chase1-d28base-strict-sim-p4.json"],
    ("L5追1只(墨迹候选)", "lenient"): ["inkc-l5chase1-d28base-lenient-sim-curve.json",
                                       "inkc-l5chase1-d28base-lenient-sim-verify.json",
                                       "inkc-l5chase1-d28base-lenient-sim-p3.json",
                                       "inkc-l5chase1-d28base-lenient-sim-p4.json"],
    # 落地复现：不带 SIM_LEVEL、直接读改后的仓库配置重跑，读数必须与注入候选完全一致
    ("L5追1只(已落地)", "strict"): ["inkland-strict-sim-curve.json", "inkland-strict-sim-verify.json",
                                    "inkland-strict-sim-p3.json", "inkland-strict-sim-p4.json"],
    ("L5追1只(已落地)", "lenient"): ["inkland-lenient-sim-curve.json", "inkland-lenient-sim-verify.json",
                                     "inkland-lenient-sim-p3.json", "inkland-lenient-sim-p4.json"],
}


def aggregate(files):
    reports = [json.load(open(os.path.join(HERE, f))) for f in files]
    for r in reports:
        assert r["protocol"]["numbersModified"] is False, "读数被改过，拒算"
    out = {}
    for name in [p["profile"] for p in reports[0]["profiles"]]:
        acc = dict(n=0, fc=0, reach=[0] * 6, played=[0] * 6, deaths=[0] * 6,
                   timeouts=[0] * 6, time=[0.0] * 6, first=[], clears=[])
        for r, seed in zip(reports, [x["protocol"]["baseSeed"] for x in reports]):
            p = {q["profile"]: q for q in r["profiles"]}[name]
            acc["n"] += p["attempts"]
            acc["fc"] += p["fullClears"]
            for i, v in enumerate(p["reachRatePct"]):
                acc["reach"][i] += round(v * p["attempts"] / 100)
            for lay in p["perLayer"]:
                i = lay["layer"] - 1
                acc["played"][i] += lay["played"]
                acc["deaths"][i] += lay["deaths"]
                acc["timeouts"][i] += lay["timeouts"]
                if lay["avgTimeS"] is not None:
                    acc["time"][i] += lay["avgTimeS"] * lay["played"]
            for t in p["trajectory"]:
                if t["attempt"] == 1:
                    acc["first"].append((seed, t["layersReached"] - 1))
                if "6:clear" in t["results"]:
                    acc["clears"].append((seed, t["attempt"], t["meta"]["hpLevel"]))
            assert p["fullClears"] == sum(1 for t in p["trajectory"] if "6:clear" in t["results"])
        out[name] = acc
    return out


if __name__ == "__main__":
    for (cand, hand), files in SETS.items():
        print(f"\n### {cand} / {hand}")
        for name, a in aggregate(files).items():
            pct = lambda x, d: round(100 * x / d) if d else None
            avg = [round(a["time"][i] / a["played"][i], 1) if a["played"][i] else None for i in range(6)]
            print(f"{name:14s} n={a['n']} 首遍推进层={[v for _, v in a['first']]} 全清={a['fc']}")
            print(f"{'':14s} 到达%={[pct(x, a['n']) for x in a['reach']]} 阵亡%={[pct(a['deaths'][i], a['played'][i]) for i in range(6)]}")
            print(f"{'':14s} 逐层均时={avg} 240s命中={a['timeouts']}(总{sum(a['timeouts'])})")
            if a["clears"]:
                print(f"{'':14s} 全清局(种子,局号,hpLevel)={a['clears']}")
