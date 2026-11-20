---
id: BATCH-YYYYMMDD-01
product: 产品名
title: 这一批要解决什么
state: planned
created: YYYY-MM-DD
closed:
autonomy: charter
max_parallel: 3
items: CHG-0001, CHG-0002
excluded: 本批之外的变更单；本批不新增需求
budget: 以 2 项为限；并行不超过 3 项；发布不在本批范围内
---

# BATCH-YYYYMMDD-01 · 这一批要解决什么

## 目标

在已批准的授权范围内完成本批改动；批次内不逐项请示，结束后统一汇报结果和异常。

## 包含项

| 变更单 | 标题 | 车道 | 开始状态 |
|---|---|---|---|
| CHG-0001 |  | Y 黄 | Ready |

## 不包含项

- 本批之外的变更单；本批不新增需求

## 预算

- 以 2 项为限；并行不超过 3 项；发布不在本批范围内

## 结果

（待填写：完成项、证据位置、失败项、需要人决定的事）

## 异常

（无）

<!--
批次状态：planned 计划中 / running 执行中 / verifying 待复核 / done 完成 / aborted 已中止。
批次放在产品仓库 `.factory/batches/`；变更单仍是唯一状态载体，批次号同步写进变更单的 `batch` 字段。
命令见工厂仓库 `docs/20-guides/02-workbench.md`。
-->
