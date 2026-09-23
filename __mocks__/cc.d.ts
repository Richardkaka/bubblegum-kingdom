/**
 * cc.d.ts — jest 环境的 Cocos 'cc' 模块类型桩
 * 仅为让纯逻辑测试能 import 依赖 cc 的编排模块（如 GameDirector）做类型检查；
 * 运行时由各测试文件内 jest.mock('cc', factory, { virtual: true }) 提供。
 * 所有成员取 any：本桩不模拟引擎行为，只保证「可编译」。
 */

export type Node = any;
export const Node: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type Component = any;
export const Component: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type Color = any;
export const Color: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type Graphics = any;
export const Graphics: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type Label = any;
export const Label: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type UITransform = any;
export const UITransform: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type Vec3 = any;
export const Vec3: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type AudioSource = any;
export const AudioSource: any;  // 测试类型桩：不模拟引擎行为，故意 any

export type AudioClip = any;
export const AudioClip: any;  // 测试类型桩：不模拟引擎行为，故意 any

export const _decorator: any;  // 测试类型桩：不模拟引擎行为，故意 any
export const view: any;  // 测试类型桩：不模拟引擎行为，故意 any
export const resources: any;  // 测试类型桩：不模拟引擎行为，故意 any
