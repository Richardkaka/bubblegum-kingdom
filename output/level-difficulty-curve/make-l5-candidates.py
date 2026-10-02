#!/usr/bin/env python3
"""N-14 候选生成器：从当前仓库配置派生「只改一个字段」的第 5 层候选表。
只写候选 JSON，不碰 assets/resources/config/ 下的真配置（定案前一律用 SIM_LEVEL 注入）。
用法：python3 make-l5-candidates.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '../../assets/resources/config/enemy-level-config.json')
L5 = 4  # layerIndex 4 ＝ 第 5 层

CANDIDATES = {
    # 决策人指认的两条成因，各拆成一个单变量
    'l5walls16': ('breakableCount', 16),   # 阻拦物 24→16，与第 4 层持平
    'l5speed090': ('speedMult', 0.90),      # 追人怪 2.75→2.25 格/秒
    'l5chase1': ('enemies', [{'kind': 'patrol', 'count': 2},
                             {'kind': 'chase', 'count': 1},
                             {'kind': 'ranged', 'count': 1}]),  # 追人怪 2→1
}


def main():
    base = json.load(open(SRC))
    # 基线自检：第 5 层当前值必须还是 24／1.1／三类怪，否则说明已有落地未记录
    cur = base['layers'][L5]
    assert cur['breakableCount'] == 24, cur
    assert cur['speedMult'] == 1.1, cur
    assert cur['enemies'] == [{'kind': 'patrol', 'count': 2}, {'kind': 'chase', 'count': 2},
                              {'kind': 'ranged', 'count': 1}], cur
    for name, (field, value) in CANDIDATES.items():
        cand = json.loads(json.dumps(base))
        changed = []
        for layer in cand['layers']:
            if layer['layerIndex'] != L5:
                continue
            before = layer[field]
            layer[field] = value
            changed.append({'field': field, 'before': before, 'after': value})
        out = os.path.join(HERE, f'level-candidate-{name}.json')
        json.dump(cand, open(out, 'w'), ensure_ascii=False, indent=2)
        # 单变量核对：除第 5 层该字段外，其余六层与 enemyBase 必须逐字节一致
        diff_layers = [l['layerIndex'] for l in cand['layers']
                       if json.dumps(l, sort_keys=True) != json.dumps(base['layers'][l['layerIndex']], sort_keys=True)]
        assert diff_layers == [L5], diff_layers
        assert cand['enemyBase'] == base['enemyBase']
        assert cand['startCol'] == base['startCol'] and cand['startRow'] == base['startRow']
        print(f"{name}: {changed} -> {os.path.basename(out)} (仅第{L5+1}层变动: {diff_layers})")


if __name__ == '__main__':
    main()
