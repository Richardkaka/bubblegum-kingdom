# 项目合成临时音频采用交接（2026-09-29）

## 当前结论

分支 `codex/audio-source-cleanup`，基于收尾提交 `865e00c`。两首 BGM 和九个音效已在本分支用项目脚本合成临时素材替换，`sfx_death` 现有文件保留。**项目负责人于 2026-09-29 回复“采用”，本轮临时音频已确认采用；音频及采用提交已快进合入 `mimo/final-closure-20260929`，见 `integration.json`。未推送，不据此宣布最终交付完成。**

| 检查 | 本轮结果 | 证据 |
|---|---|---|
| 音频来源 | 两首 BGM 使用 `generate_placeholder_music_v2.py`；九个 SFX 使用 `generate_original_audio.py`，无外部音频样本 | `resource-check.json` 的脚本哈希与逐文件来源；15 号 §2 |
| 实际文件 | 12 个 M4A 均解码成功、有非零信号、未检出 16bit PCM 削波；11 个文件改变，death 保留 | `resource-check.json` |
| 元数据与播放代码 | 全部音频 `.meta` 保留，`assets/scripts/**` 无改动 | 资源检查及 Git 差异 |
| 类型检查 | exit=0 | `tsc.txt` |
| 全量测试 | 21 suites / 351 tests 全绿，exit=0 | `jest.txt` |
| Cocos Web / 微信构建 | 两个平台 verdict=pass；原始退出码 36 如实保留 | `build-web.log`、`build-wechat.log` 及对应 verdict |
| 构建中的声音文件 | 两平台各 12/12 音频文件与源 M4A 字节哈希一致 | `build-audio-check.json`、`artifact.sha256` |
| 双尺寸音频专项 | 375×667、430×932 均通过：菜单/战斗 BGM、10 个 SFX 槽位、cooldown、duck/shop 音量、暂停恢复、统一静音及刷新保存 | `audio-smoke-375.console.log`、`audio-smoke-430.console.log`、`runtime-summary.json` 与各三张截图 |
| 素材试听与真机出声 | 负责人已确认采用；本轮未做微信模拟器/真机出声验收 | 不将 headless 播放状态写成听感或真机验证 |

音频实际总量由 964,696 B 变为 359,029 B；这是音频文件统计，不是微信上传包体测量。业务 JS 未变，因此其哈希保持 `73948c0f…` / `9a0faaee…` 属预期；**必须同时核对所有音频哈希，不能仅凭 JS 相同认定旧包覆盖新资源。**

## 运行专项边界

使用本分支新 Cocos Web 构建，Chrome 154 headless + SwiftShader，设备尺寸 375×667 / 430×932；每轮串行运行并清理独立服务来源的存档。脚本 `steps-audio-smoke.json` 由既有 `scripts/ui-check-cdp.mjs` 执行。

- 真实触摸：菜单统一静音按钮、开始按钮、战斗静音按钮；刷新后检查设置。
- **辅助专项**：直接调用 AudioManager 逐槽位播放、防叠、duck/shop 切换与暂停恢复，日志明确标记 `ASSIST`。这只验证声音资源加载和策略，不证明十种游戏事件都经真实战斗触发，也不证明六层完整流程通过。
- 首次新增 shop 检查在 `play()` 返回后立即判断状态，因 Cocos 播放状态异步更新而失败；保留两份 `attempt1-immediate-state` 日志。验证脚本改为等待实际 `playing`（最多 3 秒）后串行复跑通过，播放代码未改。并行首轮不作为最终存档隔离证据。
- 当前菜单首次解除静音保持 normal 0.35；shop 相位为 0.25，duck 为 0.12。07/15 号已按实际实现更正，不改音量策略。
- 原始测试输出含预期异常用例的控制台输出；判定以全部 suite/test 结果与 exit 为准。构建日志仅脱敏 AppID 和本机路径，未改错误与判定信息。

## 如何复跑

```bash
# 在独立候选分支执行；只替换两首 BGM 与九个 SFX，不写 death 或 .meta。
bash scripts/generate-delivery-audio.sh
npx tsc --noEmit
npx jest --runInBand
bash scripts/sensitive-scan.sh
REQUIRED_SYMBOL=GameScene bash scripts/cocos-build.sh web-mobile ./build-config.web-mobile.json output/audio-source-cleanup/build-web.log index.html assets/main/index.js
REQUIRED_SYMBOL=GameScene bash scripts/cocos-build.sh wechatgame ./build-config.json output/audio-source-cleanup/build-wechat.log game.json game.js assets/main/index.js
```

浏览器专项：起本分支 `build/web-mobile` 的本地服务，使用独立 Chrome 远程调试端口和用户数据目录，校验实际服务中的音频哈希；执行下面命令，两种尺寸**串行**运行：

```bash
CDP_HOST=http://127.0.0.1:9236 node scripts/ui-check-cdp.mjs --size 375x667 --url 'http://127.0.0.1:8806/index.html?e2e=1&seed=audio-source-cleanup' --steps output/audio-source-cleanup/steps-audio-smoke.json --out output/audio-source-cleanup/audio-smoke-375 --clear-storage 1
CDP_HOST=http://127.0.0.1:9236 node scripts/ui-check-cdp.mjs --size 430x932 --url 'http://127.0.0.1:8806/index.html?e2e=1&seed=audio-source-cleanup' --steps output/audio-source-cleanup/steps-audio-smoke.json --out output/audio-source-cleanup/audio-smoke-430 --clear-storage 1
```

## 后续交接

1. 项目负责人已确认采用本轮临时音频；确认原话为“采用”，不另行虚构真人试听记录或真机验收。
2. 音频已合入收尾分支，已验证双构建已同步；最终证据台账 §十五和 `current/final-artifact.sha256` 已更新。后续继续同时绑定源码、音频资源及构建身份；最终双尺寸完整流程使用采用后的构建。旧 Mixkit 声音/真机记录保留为历史，不覆盖新素材。
3. 制作最终副本时按 `delivery-excludes.txt` 排除 `output/audio-candidates/`、`output/sfx-candidates/`、`assets-raw-archive/audio/`，这些目录仍是历史外部素材。不能直接把本工作树或完整 Git 历史打包发出。
4. 最终副本需包含新 12 个运行音频和必要生成脚本、资源台账、验证记录。检查包内音频哈希与 `resource-check.json` 一致。
5. 历史原曲与候选不删除，原收尾工作区及其未提交文件未被本音频任务覆盖。AI 美术来源段落是负责人另行授权的既有文案，本分支携带该段补充，合入时保留。

### 同步时的并行开发状态

音频及采用记录合入后，主工作区出现开发者对 `assets/resources/config/enemy-level-config.json` 的未提交修改。该修改予以保留，不纳入音频提交。复制的构建对应本次已验证音频及原配置，不覆盖随后出现的新配置；最终版本必须在开发配置定稿后重新构建、验证完整流程。音频文件哈希一致不能证明所有在途代码/配置已被验证。
