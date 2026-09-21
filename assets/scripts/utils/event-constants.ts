/**
 * event-constants.ts — 全局事件名定义
 *
 * 规则 (项目工程规范 §3.3):
 * - 事件名用 `模块名:动作` 格式
 * - 全部事件在此集中导出,禁止业务代码使用魔法字符串
 * - 任何新事件先在这里定义,再被 emit/on
 *
 * v0.2 当前已用事件 (其余留给 v0.3+):
 * - 输入方向变化 (InputManager → PlayerController)
 * - 玩家到达新格子 (PlayerController → 敌人AI/UI,v0.2 无听众)
 */

// ==================== 输入系统 ====================
/** 输入方向变化 (参数: Direction 枚举值) */
export const EVT_INPUT_DIRECTION_CHANGED = 'input:direction_changed';

// ==================== 玩家 ====================
/** 玩家到达新格子 (参数: { col, row }) */
export const EVT_PLAYER_GRID_CHANGED = 'player:grid_changed';
/** 玩家受击 (参数: { damage, currentHp }) */
export const EVT_PLAYER_DAMAGED = 'player:damaged';
/** 玩家死亡 (参数: { finalCol, finalRow }) */
export const EVT_PLAYER_DIED = 'player:died';

// ==================== 网格 ====================
/** 可破坏格被摧毁 (参数: { col, row, droppedKind, droppedItemId? }) — 墙被炸毁即发,不管是否掉落 */
export const EVT_GRID_CELL_DESTROYED = 'grid:cell_destroyed';
/** 道具被掉落到格子上 (参数: { col, row, kind, itemId? }) — 仅当 drop-table 命中掉落时发; kind: 'item' | 'coin' */
export const EVT_GRID_ITEM_DROPPED = 'grid:item_dropped';
/** 出口出现 (参数: { col, row }) */
export const EVT_GRID_EXIT_APPEARED = 'grid:exit_appeared';

// ==================== 炸弹 ====================
/** 炸弹已放置 (参数: { col, row, owner }) */
export const EVT_BOMB_PLACED = 'bomb:placed';
/** 炸弹爆炸 (参数: { col, row, range, damagedCells }) */
export const EVT_BOMB_EXPLODED = 'bomb:exploded';
/** 连锁引爆触发 (参数: { sourceCol, sourceRow, targetBomb }) */
export const EVT_BOMB_CHAIN_TRIGGERED = 'bomb:chain_triggered';

// ==================== 敌人 ====================
/** 敌人被击杀 (参数: { enemyId }) */
export const EVT_ENEMY_KILLED = 'enemy:killed';

// ==================== v1.0 流程 ====================
export const EVT_FLOW_STATE_CHANGED = 'flow:state_changed';
export const EVT_RUN_SETTLED = 'flow:run_settled';
export const EVT_SKILL_CHOICES = 'flow:skill_choices';
export const EVT_META_CHANGED = 'meta:changed';

/** 所有事件名常量数组 (供类型检查 / 调试遍历) */
export const ALL_EVENTS = [
  EVT_INPUT_DIRECTION_CHANGED,
  EVT_PLAYER_GRID_CHANGED,
  EVT_PLAYER_DAMAGED,
  EVT_PLAYER_DIED,
  EVT_GRID_CELL_DESTROYED,
  EVT_GRID_ITEM_DROPPED,
  EVT_GRID_EXIT_APPEARED,
  EVT_BOMB_PLACED,
  EVT_BOMB_EXPLODED,
  EVT_BOMB_CHAIN_TRIGGERED,
  EVT_ENEMY_KILLED,
  EVT_FLOW_STATE_CHANGED,
  EVT_RUN_SETTLED,
  EVT_SKILL_CHOICES,
  EVT_META_CHANGED,
] as const;

/** 事件名联合类型 (编译期检查) */
export type EventName = typeof ALL_EVENTS[number];

/**
 * 事件回调签名约定:
 * - emit('player:grid_changed', { col, row })
 * - on('player:grid_changed', (payload) => { ... }, target)
 * - 事件 payload 接口在各 emitter 文件就近定义 (本文件只管事件名)
 */
