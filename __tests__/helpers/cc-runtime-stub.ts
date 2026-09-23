/**
 * cc-runtime-stub.ts — jest 运行时 'cc' 桩（配合 __mocks__/cc.d.ts 类型桩）
 * 只保证「含 cc 依赖的编排模块可被 import 并粗粒度实例化」，不模拟引擎行为。
 * anyObj：任意属性访问/调用/new/赋值都返回宽松对象，支持 Label.HorizontalAlign.x 这类链。
 * 用法：jest.mock('cc', () => require('../helpers/cc-runtime-stub'), { virtual: true });
 */

type Fn = (...args: unknown[]) => unknown;

function anyObj(): unknown {
  const target = function (_args: unknown[]): void {
    /* noop */
  } as unknown as Fn & Record<string, unknown>;
  return new Proxy(target, {
    get(t, p) {
      if (typeof p === 'symbol') {
        return p === Symbol.toPrimitive ? () => 0 : undefined;
      }
      if (p === 'children') return [];
      if (p === 'isValid' || p === 'active') return true;
      if (p === 'length') return 0;
      if (p in t) return t[p];
      return anyObj();
    },
    set(t, p, v) {
      t[p] = v;
      return true;
    },
    apply() {
      return anyObj();
    },
    construct() {
      return anyObj();
    },
  });
}

export const Node = anyObj();
export const Component = anyObj();
export const Color = anyObj();
export const Graphics = anyObj();
export const Label = anyObj();
export const UITransform = anyObj();
export const Vec3 = anyObj();
export const AudioSource = anyObj();
export const AudioClip = anyObj();
export const UIOpacity = anyObj();
export const Size = anyObj();
export const instantiate = anyObj();
export const _decorator = anyObj();
export const director = anyObj();
export const game = anyObj();
export const input = anyObj();
export const systemInfo = anyObj();
export const tween = anyObj();
export const SpriteFrame = anyObj();
export const Sprite = anyObj();
export const Layout = anyObj();
export const Overflow = anyObj();
export const NodeEventType = anyObj();
export const view = anyObj();
export const resources = anyObj();
export const assetManager = anyObj();
export const AudioContext = anyObj();
