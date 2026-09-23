/**
 * cc-runtime-stub.ts — jest 运行时 'cc' 桩（配合 __mocks__/cc.d.ts 类型桩）
 * 只保证「含 cc 依赖的编排模块可被 import」，不模拟任何引擎行为。
 * 用法：jest.mock('cc', () => require('./helpers/cc-runtime-stub'), { virtual: true });
 */

class Stub {
  [key: string]: unknown;
  constructor(..._args: unknown[]) {
    return new Proxy(this as Record<string, unknown>, {
      get(target: Record<string, unknown>, prop: string) {
        if (prop in target) return target[prop];
        if (prop === 'children') return [];
        if (prop === 'toString') return () => 'cc-stub';
        return () => undefined;
      },
    }) as Stub;
  }
}

export const Node = Stub;
export const Component = Stub;
export const Color = Stub;
export const Graphics = Stub;
export const Label = Stub;
export const UITransform = Stub;
export const Vec3 = Stub;
export const AudioSource = Stub;
export const AudioClip = Stub;
export const _decorator = {
  ccclass: () => (target: unknown) => target,
  property: () => () => undefined,
  executeInEditMode: () => (target: unknown) => target,
  menu: () => (target: unknown) => target,
};
export const view = {
  getVisibleSize: () => ({ width: 720, height: 1280 }),
  getDesignResolutionSize: () => ({ width: 720, height: 1280 }),
};
export const resources = {
  load: () => undefined,
  preload: () => undefined,
};
