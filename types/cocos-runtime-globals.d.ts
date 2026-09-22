/**
 * Cocos Creator 运行时全局声明（版本绑定 Cocos Creator 3.8.8）。
 *
 * 自 3.0 起引擎已废弃全局 `cc` 命名空间，代码应使用 `import { X } from 'cc'`。
 * 但 Web/原生构建产物在运行时仍暴露全局 `cc`，本项目用它兜底访问类型声明未覆盖的
 * 调试面板开关（debug.setDisplayStats / director._showFPS）。
 * 本文件取代 Cocos 编辑器在 temp/declarations/cc.d.ts 中自动生成的同名声明，
 * 使类型检查不再依赖编辑器生成的临时文件。
 */
declare const cc: never;
