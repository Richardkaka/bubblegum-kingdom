/**
 * v1-input-spec.test.ts — 滑动输入纵轴方向机器门禁
 * 背景：BUG-006（2026-09-22 自动真实输入取证发现）——GameScene 适配器把
 * getUILocation（y 向上）直接喂给 discretizeSwipe（约定屏幕 y 向下），
 * 导致纵滑方向整体倒置：用户上滑角色下走。
 * 口径：discretizeSwipe 单测约定 y 向下（dy>0 → DOWN）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { discretizeSwipe } from '../../assets/scripts/core/InputManager';
import { Direction } from '../../assets/scripts/utils/direction';

const readSrc = (rel: string): string =>
  fs.readFileSync(path.join(__dirname, '../../', rel), 'utf8');

describe('纵滑方向（BUG-006 防回归）', () => {
  test('纯函数口径：y 向下坐标系，dy>0 是 DOWN、dy<0 是 UP', () => {
    expect(discretizeSwipe(100, 100, 100, 150)).toBe(Direction.DOWN);
    expect(discretizeSwipe(100, 100, 100, 50)).toBe(Direction.UP);
  });

  test('GameScene 滑动采样把 UI y 向上换算为 y 向下（G14 窗口式语义）', () => {
    const src = readSrc('assets/scripts/core/GameScene.ts');
    expect(src).toMatch(/y: -loc\.y/);
    expect(src).toMatch(/swipeDirectionFromSamples\(this\._swipeSamples/);
    expect(src).not.toMatch(/y: loc\.y/);
  });
});

/**
 * E1（2026-10-02 决策人指令：「删除键盘操作，只保留触屏」）
 *
 * 实查结论：本项目从来没有键盘通道——assets/scripts 内零 KEY_* 接线，双端构建产物内零命中，
 * git 历史里也搜不到 KEY_DOWN。所以这条不是"改代码"，而是把"只此一条触屏通道"锁住，
 * 防止以后有人为了开发方便又塞回键盘（那会制造"真人操作"与"取证操作"两种口径）。
 */
describe('E1 输入只有触屏（键盘永不回归）', () => {
  const listTs = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const p = path.join(dir, d.name);
      return d.isDirectory() ? listTs(p) : d.name.endsWith('.ts') ? [p] : [];
    });

  test('assets/scripts 全仓没有任何键盘事件接线（KEY_DOWN / KEY_UP / KEY_PRESSING / EventKeyboard）', () => {
    const hits = listTs(path.join(__dirname, '../../assets/scripts')).flatMap((p) => {
      const src = fs.readFileSync(p, 'utf8');
      const m = src.match(/KEY_DOWN|KEY_UP|KEY_PRESSING|EventKeyboard|KeyCode|keyboard|Keyboard/g) ?? [];
      return m.map((k) => `${path.relative(process.cwd(), p)} ⇒ ${k}`);
    });
    expect(hits).toEqual([]);
  });

  test('GameScene 注册的全局输入事件只有 TOUCH_*，一个不少也一个不多', () => {
    const src = readSrc('assets/scripts/core/GameScene.ts');
    const events = (src.match(/input\.on\(Input\.EventType\.(\w+)/g) ?? [])
      .map((s) => s.replace(/.*EventType\./, ''));
    expect(events.sort()).toEqual(['TOUCH_CANCEL', 'TOUCH_END', 'TOUCH_MOVE', 'TOUCH_START']);
  });
});
