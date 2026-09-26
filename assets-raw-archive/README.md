# 原始高精资源与合图归档（Assets Raw Archive）

本项目为了确保微信小游戏在「本地调试」与「真机调试」模式下主包严格控制在 **4MB (4096KB)** 限制以内（遵守 `BUG-004` 与 `BUG-005` 避免引擎分离黑屏），对部分体积过大、未直接参与代码引用的资源进行了分离与归档。

本目录用于持久化保存这些原始高精素材，**不参与 Cocos Creator 构建**，随 Git 版本库一同维护，确保随时可以完整找回与还原。

---

## 目录清单

### 1. `audio/original-128k/`
- **内容**：
  - `bgm_menu.m4a`（768KB，128kbps AAC 立体声，44.1kHz，48s）
  - `bgm_battle.m4a`（748KB，128kbps AAC 立体声，44.1kHz，46.7s）
- **说明**：
  游戏运行时使用的是经过 64kbps 优化的版本（单首约 390KB，音质在移动设备喇叭上听感无差异）。若未来上线采用分包（Subpackage）或远程 CDN 加载音频，可随时从此处还原 128kbps 原版。

### 2. `textures/player/`
- **内容**：
  - `male_walk_4frames_128x128.png` + `.meta` (62KB)
  - `male_idle_4frames_128x128.png` + `.meta` (45KB)
  - `male_bomb_4frames_128x128.png` + `.meta` (60KB)
  - `male_hurt_3frames_128x128.png` + `.meta` (45KB)
  - `male_death_6frames_128x128.png` + `.meta` (63KB)
  - `male_back_walk_4frames_128x128.png` + `.meta` (40KB)
  - `male_back_idle_2frames_128x128.png` + `.meta` (26KB)
  - `male_side_idle_2frames_128x128.png` (16KB)
- **说明**：
  设计稿提供的合图 Sprite Sheet。代码中 `PlayerVisual.ts` 与 `player-anim-config.json` 采用单帧序列（`male_*_01~04.png`）动态加载。由于 `assets/resources/` 目录下的所有文件无论代码是否引用均会被 Cocos 打包进主包，为避免多余占用 341KB 主包体积，合图归档至此。

---

## 恢复方法

若后续需要还原：
1. **音频还原**：
   ```bash
   cp assets-raw-archive/audio/original-128k/* assets/resources/audio/
   ```
2. **合图还原**：
   ```bash
   cp assets-raw-archive/textures/player/* assets/resources/textures/player/
   ```
