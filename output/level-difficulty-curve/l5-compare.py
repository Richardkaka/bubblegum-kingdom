#!/usr/bin/env python3
"""N-14 第 5 层候选对照表（只读聚合，台账数字必须由此复算）。
口径说明：
- 到达% 分母＝该档全部局数（含未到该层的局），无选择偏差 ⇒ 用来判曲线形状。
- 阵亡% 分母＝打到该层的局数，会被「谁能打到这层」的选择偏差污染 ⇒ 只作辅助。
- 条件通过率＝到达下一层的局数／到达本层的局数。
用法：python3 l5-compare.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SEEDS = ['sim-curve', 'sim-verify', 'sim-p3', 'sim-p4']
GROUPS = {
    'N10后(基线)': 'n10-post-{h}-{s}.json',
    'D28落地(中心格)': 'l5-landed-{h}-{s}.json',
    'N-10墨迹重做': 'ink-{h}-{s}.json',
    'L5墙16': 'l5cand-l5walls16-{h}-{s}.json',
    'L5速0.90': 'l5cand-l5speed090-{h}-{s}.json',
    'L5追1只': 'l5cand-l5chase1-{h}-{s}.json',
    'L5追1只(候选,墨迹)': 'inkc-l5chase1-d28base-{h}-{s}.json',
    'L5追1只(已落地,墨迹)': 'inkland-{h}-{s}.json',
    'L5墙16+追1只': 'l5cand-l5both-{h}-{s}.json',
}
HANDS = [('严格手', 'strict'), ('宽松手', 'lenient')]


def load(pattern, hand):
    reports = []
    for s in SEEDS:
        fn = os.path.join(HERE, pattern.format(h=hand, s=s))
        r = json.load(open(fn))
        assert r['protocol']['numbersModified'] is False, f'{fn} 读数被改过，拒算'
        assert r['protocol']['attemptsPerProfile'] == 20, fn
        assert r['protocol']['layerTimeoutS'] == 240, fn
        reports.append(r)
    return reports


def rows_for(group_pattern, hand_key, hand_slug):
    """返回该候选该手下的逐档读数（4 个种子批次合并）。"""
    acc = {}
    for r in load(group_pattern, hand_slug):
        for p in r['profiles']:
            a = acc.setdefault(p['profile'], dict(
                n=0, reach=[0] * 6, played=[0] * 6, deaths=[0] * 6, timeouts=[0] * 6,
                clears=0, first=[]))
            a['n'] += p['attempts']
            a['clears'] += p['fullClears']
            for i, v in enumerate(p['reachRatePct']):
                a['reach'][i] += round(v * p['attempts'] / 100)
            for lay in p['perLayer']:
                i = lay['layer'] - 1
                a['played'][i] += lay['played']
                a['deaths'][i] += lay['deaths']
                a['timeouts'][i] += lay['timeouts']
            for t in p['trajectory']:
                if t['attempt'] == 1:
                    a['first'].append(t['layersReached'] - 1)
            assert p['fullClears'] == sum(1 for t in p['trajectory'] if '6:clear' in t['results'])
    pct = lambda x, d: round(100 * x / d, 1) if d else None
    rows = []
    for name in sorted(acc):
        a = acc[name]
        rows.append({
            'hand': hand_key, 'profile': name, 'n': a['n'],
            '到达L5%': pct(a['reach'][4], a['n']),
            '到达L6%': pct(a['reach'][5], a['n']),
            '第4层条件通过率%': pct(a['reach'][4], a['reach'][3]),
            '第5层条件通过率%': pct(a['reach'][5], a['reach'][4]),
            '第5层阵亡%': pct(a['deaths'][4], a['played'][4]),
            '第4层阵亡%': pct(a['deaths'][3], a['played'][3]),
            '第5层撞240s次': a['timeouts'][4],
            '全清': a['clears'],
            '首遍推进层': a['first'],
            '到达曲线%': [pct(x, a['n']) for x in a['reach']],
        })
    return rows


def main():
    all_rows = []
    for gname, gpat in GROUPS.items():
        for hkey, hslug in HANDS:
            for r in rows_for(gpat, hkey, hslug):
                r['候选'] = gname
                all_rows.append(r)
    print(json.dumps(all_rows, ensure_ascii=False, indent=1))
    print('\n| 候选 | 手/档 | 到达L4% | 到达L5% | 第4层条件通过率% | 第5层条件通过率% | 到达L6% | 第5层阵亡% | 第5层撞240s | 全清 |')
    print('|---|---|---|---|---|---|---|---|---|---|')
    for r in all_rows:
        print(f"| {r['候选']} | {r['hand']}/{r['profile']} | {r['到达曲线%'][3]} | {r['到达L5%']} | "
              f"{r['第4层条件通过率%']} | {r['第5层条件通过率%']} | {r['到达L6%']} | {r['第5层阵亡%']} | "
              f"{r['第5层撞240s次']} | {r['全清']} |")


if __name__ == '__main__':
    main()
