/**
 * Jest 配置 — 泡泡糖王国
 *
 * v0.2 阶段说明:
 * - 测试目标: 核心算法 (GridSystem, PlayerController 纯函数)
 * - 排除策略: 不测 .ts 引擎组件 (cc.Component 子类),只测纯函数
 * - 跳过 cc.d.ts: 引擎 .d.ts 含绝对路径 import,ts-jest 跑不动 → 整个 assets/scripts/** 走 ts-jest
 *   测试禁止触碰真实引擎；确需导入依赖 cc 的编排模块时,走 __mocks__/cc.d.ts 类型桩
 *   + __mocks__/cc.js 运行时桩 (jest.mock('cc', {virtual:true}),只保证可编译,不模拟行为)
 */

module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  // 测试文件匹配
  testMatch: [
    '<rootDir>/__tests__/**/*.test.ts',
    '<rootDir>/assets/scripts/**/*.test.ts'
  ],
  // ts-jest 配置
  transform: {
    '^.+\\.ts$': ['ts-jest', {
      tsconfig: {
        // 测试用的 tsconfig: 不继承 Cocos 配置,避免 engine types 干扰
        target: 'ES2019',
        module: 'commonjs',
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        types: ['jest', 'node'],
        // 'cc' 走类型桩 __mocks__/cc.d.ts（运行时用 __mocks__/cc.js + virtual mock），
        // 使纯逻辑测试可 import 依赖 cc 的编排模块（GameDirector 等）
        baseUrl: '<rootDir>',
        paths: { cc: ['__mocks__/cc.d.ts'] }
      }
    }]
  },
  // 不收集 coverage from Cocos 引擎代码
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '/temp/',
    '/library/',
    '/build/'
  ],
  // 排除 Cocos 引擎声明文件
  modulePathIgnorePatterns: [
    '<rootDir>/temp/declarations/',
    '<rootDir>/library/'
  ],
  // 测试超时: 单测应该 < 5s
  testTimeout: 5000,
  // 输出格式
  verbose: true
};
