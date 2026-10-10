#!/bin/bash
# N-14 第 5 层候选对照批：与 N10后 基线完全同协议（4 种子 × 20 局 × 3 档 × 2 手），
# 唯一区别是通过 SIM_LEVEL 注入候选关卡表，真配置不动。
# 用法：bash output/level-difficulty-curve/run-l5-candidates.sh
# 默认跑 D28 那批（24 面墙基线）候选；换基线/换命中基准时用环境变量覆盖，例如墨迹基准下重测追人怪：
#   CANDS=l5chase1-d28base PREFIX=inkc bash output/level-difficulty-curve/run-l5-candidates.sh
set -e
cd "$(dirname "$0")/../.."
OUT=output/level-difficulty-curve
CANDS=${CANDS:-"l5walls16 l5speed090 l5chase1"}
PREFIX=${PREFIX:-l5cand}
for cand in $CANDS; do
  for hand in strict lenient; do
    if [ "$hand" = "strict" ]; then
      PROFILES=strict-novice,strict-casual,strict-expert
    else
      PROFILES=novice,casual,expert
    fi
    for seed in sim-curve sim-verify sim-p3 sim-p4; do
      LEVEL_SIM=1 SIM_PROFILES=$PROFILES SIM_ATTEMPTS=20 SIM_SEED=$seed \
        SIM_LEVEL=$OUT/level-candidate-$cand.json \
        SIM_OUT=$OUT/$PREFIX-$cand-$hand-$seed.json \
        npx jest --runInBand __tests__/e2e/level-run-simulation.test.ts >/dev/null 2>&1
      echo "done $cand / $hand / $seed"
    done
  done
done
