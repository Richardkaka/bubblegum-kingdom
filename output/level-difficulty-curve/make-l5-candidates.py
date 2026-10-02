#!/usr/bin/env python3
"""第 5 层候选生成器：从当前仓库配置派生「只改一个字段」的候选表。
只写候选 JSON，不碰 assets/resources/config/ 下的真配置（定案前一律用 SIM_LEVEL 注入）。

⚠️ 证据冻结：D28 之前那三个候选文件（`level-candidate-l5walls16/l5speed090/l5chase1.json`）
   的基线是**第 5 层 24 面墙**，是 07 号文档的对照证据，本脚本不再覆盖它们。
   D28 落地后墙数已是 16，新候选一律带 `-d28base` 后缀，才能与 `l5-landed-*`／`ink-*` 批同基线可比。
用法：python3 make-l5-candidates.py"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '../../assets/resources/config/enemy-level-config.json')
L5 = 4  # layerIndex 4 ＝ 第 5 层


def chase_one_less(layer):
    """把第 5 层的追人怪减 1 只（决策人指认「没处躲」的怪物侧杠杆），其余一字未动。"""
    enemies = [dict(e) for e in layer['enemies']]
    chase = [e for e in enemies if e['kind'] == 'chase']
    assert len(chase) == 1 and chase[0]['count'] == 2, enemies
    chase[0]['count'] -= 1
    return enemies


CANDIDATES = {
    'l5chase1-d28base': ('enemies', chase_one_less),
}


def main():
    base = json.load(open(SRC))
    # 基线自检：第 5 层必须还是 D28 落地后的形状，否则说明已有落地未记录
    cur = base['layers'][L5]
    assert cur['breakableCount'] == 16, cur
    assert cur['speedMult'] == 1.1, cur
    assert cur['enemies'] == [{'kind': 'patrol', 'count': 2}, {'kind': 'chase', 'count': 2},
                              {'kind': 'ranged', 'count': 1}], cur
    for name, (field, mutate) in CANDIDATES.items():
        cand = json.loads(json.dumps(base))
        changed = []
        for layer in cand['layers']:
            if layer['layerIndex'] != L5:
                continue
            before = layer[field]
            layer[field] = mutate(layer)
            changed.append({'field': field, 'before': before, 'after': layer[field]})
        assert changed[0]['before'] != changed[0]['after'], '候选与基线同值，测了等于没测'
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
