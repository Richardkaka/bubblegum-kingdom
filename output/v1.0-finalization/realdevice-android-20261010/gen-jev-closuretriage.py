import json

items = [
    ("N-10", "命中表现：火焰碰到才掉血，既不能出现「擦过不掉」也不能出现「没碰却掉」。现行基准＝两张可见墨迹相交≥4px，HitGeometry.ts 为唯一真相"),
    ("N-12", "致死爆炸画火：怪物被打死那一下，人要先看到火、尸体才消失（肉眼可见的先后顺序，不是结果数值正确）"),
    ("E-3", "跨机型等比：换尺寸或拉窗口时格子等比缩放，HUD 不裁切、不重叠"),
    ("N-11", "宝箱格一眼可辨（已画成箱子），需在合并构建上重扫才算交付级"),
    ("N-13", "掉落标记落在格心，需在合并构建上重扫"),
    ("E-1", "输入只留触屏（无键盘/鼠标残迹），需在合并构建上重扫"),
    ("E-2", "角色身体画在格子内（高约 0.92 格），需在合并构建上重扫"),
    ("E-4", "怪物动画状态机：巡逻/追逐/攻击/死亡切换正确，需在合并构建上重扫"),
    ("FULL-CLEAR", "六层屏幕级全清证据，且跑在从提交可复现的构建上（此前只有真人手机口头通关，victory 结算页无截图）"),
    ("H-1", "真机触摸上报采样率实测值：把变向判据从「连续 2 帧同方向」换算成毫秒口径并写进设计文档"),
    ("H-3", "连续走位踩出口是否正常进层（边走边踩的到达与结算）"),
    ("WX-AUDIO", "微信侧真实音频：格式、生命周期、前后台挂起；Web 侧已闭环，微信侧未独立验证"),
    ("WX-SAVE", "微信冷启动存档不丢、损坏存档 .bak 找回的可见提示"),
    ("PERF", "性能实测：帧率 60（低端≥30）、单场景 DrawCall ≤100；历史实测第 5 层 104、局外成长页 106/107 超标，需在当前构建复测"),
    ("DEAD-ENTRY", "广告/分享/排行榜入口全关且不会误发奖（代码层已恒返 unavailable，需运行时确认）"),
    ("RETENTION", "连玩三局的重复度主观判定（是否重复到像同一局）"),
    ("FEEL", "走位/拐弯/双指的真人手感主观判定"),
    ("BOSS-COMPOSITION", "Boss 层是否保留 2 只伴随小怪的产品裁决，牵动代码/配置/文档三处"),
    ("DELIVERY-COPY", "对外交付副本哪一份算 v1.0 交付物、是否替换"),
]

channels = [
    {"id": "jest", "detail": "本机单测/类型检查，帧精确，能断言数值与几何，但不能证明肉眼可见的先后顺序"},
    {"id": "web-cdp", "detail": "headless Chrome + CDP 脚本：注入精确 touch、读 window.__game 运行时状态、逐帧截图、采样 DrawCall/fps；软件光栅渲染，视口尺寸可任意设"},
    {"id": "wx-simulator", "detail": "微信开发者工具 CLI：能编译与截图菜单；实测拿不到 cc 运行时对象、console 通道只有设备信息、无法自动从菜单进战斗"},
    {"id": "android-adb", "detail": "安卓真机 OnePlus PLK110 1272x2772 + adb：单指 tap/swipe、screencap、logcat、screenrecord 录屏、getevent 读内核触摸事件时间戳；读不到游戏内 JS 状态"},
    {"id": "human", "detail": "决策人本人的眼睛与手指：唯一能给出「看起来对不对」「手感」「想不想再玩」的通道"},
]

closable_criteria = [
    "0.0 只有人能判（肉眼顺序、手感、主观意愿），任何自动通道都不足以结案",
    "0.5 自动通道能取到部分证据，但结案仍需人看一眼确认",
    "1.0 某个自动通道的证据本身就足以判定通过/不通过",
]
blocking_criteria = [
    "0.0 缺证据完全可接受，登记为已知遗留即可交付",
    "0.5 有争议，取决于交付定位（候选版 vs 提审版）",
    "1.0 缺证据就不该交付，属发布阻塞",
]

questions = {}
for iid, desc in items:
    questions[f"closable_{iid}"] = {
        "type": "score",
        "instructions": f"待验项：{desc}\n可用通道：{'; '.join(c['id'] + '＝' + c['detail'] for c in channels)}\n问：是否存在至少一个自动通道（jest / web-cdp / wx-simulator / android-adb，不含 human）能取到足以结案的证据？按 0~1 给「无需真人即可结案」的把握度。",
        "criteria": closable_criteria,
    }
    questions[f"blocking_{iid}"] = {
        "type": "score",
        "instructions": f"待验项：{desc}\n问：v1.0 候选版交付时若这一项拿不到证据，发布阻塞程度（0~1）。",
        "criteria": blocking_criteria,
    }

questions["round_split"] = {
    "type": "choice",
    "instructions": "决策人要求「先按项目文档与规划分析、建立测试清单与用例清单，再真正测试」，且要测的是通关、手感等各方面此前未能进行的测试。这轮补验该怎么切批次？",
    "criteria": {
        "single_build_round": "全部压在合并构建的一份证据轮里：先跑本机/web 通道（jest + CDP）把能闭的闭掉，真机项等手机接上一起补",
        "channel_first": "按通道切：本机与 web 一批、微信模拟器一批、真机一批、真人一批，各自独立收口",
        "risk_first": "按发布阻塞度切：先打会阻塞交付的项（通关屏幕级、微信存档、微信音频），其余排后",
        "device_blocked": "真机现在物理断连、且断连前无法恢复，整轮应挂起等设备",
    },
}

questions["adb_recover"] = {
    "type": "score",
    "instructions": "实况：手机 USB 已从 macOS 总线消失（ioreg/system_profiler 无设备），adb 备用端口起得来但零设备，mobile-mcp 也报无本地设备。此前 21:05 同一台机器还能 adb 操控进战斗。问：这是「需要真人物理重插线缆/解锁」的程度？",
    "criteria": blocking_criteria,
}

req = {
    "model": "jev-1.13.0",
    "state": {
        "project": "泡泡糖王国 v1.0 正式版（Cocos Creator 3.8.8 微信小游戏 + Web；7x12 网格炸弹人 roguelike，六层；设计分辨率 720x1280）。当前 HEAD 已把关卡难度线（D25~D29 数值）与怪物动画帧线合并，双端构建已从含构建闸门修复的工作树重出：web 业务 JS 6912ececf56d5ba6（502727B，重构建后与 10-04 逐字节相同＝可复现）、微信 863ef079eb4f5c00（195580B）、两端构建内关卡配置资源件 2d8ff2a34cfb919c（＝D29 口径），源配置 575696a97c424309。单测基线 tsc 0 错、37 suites／526 例全绿、1 例按 env skip。",
        "known_constraints": [
            "仿真通道（LEVEL_SIM 拟人手）的「通过」只能作曲线比较，不得写成人已通关",
            "红线：决策人游玩时不重构建；真机 console 不可读，禁止拿窗口截图 OCR 冒充日志",
            "手感基线已冻结，InputManager 触摸编排段自基线起 diff 为空，不需为手感重测除非该段再变",
            "交付身份口径＝B：合并交付构建必须从提交可复现",
        ],
        "channels": channels,
        "items": [{"id": i, "detail": d} for i, d in items],
    },
    "questions": questions,
}

path = "output/v1.0-finalization/realdevice-android-20261010/jev-closuretriage.request.json"
with open(path, "w") as f:
    json.dump(req, f, ensure_ascii=False, indent=1)
print(path, "questions:", len(questions))
