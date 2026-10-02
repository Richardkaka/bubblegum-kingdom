import json, subprocess, os

state = {
  "board": "手机横竖屏棋盘一共 7 列，铺满可视宽度约 74mm，所以一个格子约 10.6mm 宽",
  "character": "主角是一个戴帽子的小人，现在完整画在自己那一个格子里：可见身体高度占单格的 92%，头和脚离格界各留约 4% 的空，帽子不再伸进上面那一格",
  "flame": "炸弹爆炸时，火画在格子正中间一团，看得见的实心火墨迹高度只有单格的约 60%（约 6.4mm），格子四周是透明留白，格子的边和角上根本看不到火",
  "rule": "受伤的唯一规则：两团看得见的墨迹重叠得够多（约 0.4mm 以上）才掉血；画面上没有重叠就不掉血，完全不看格子边界",
  "s1": "场景1：主角站在自己格子的正中间，上面那一格发生爆炸。他的身体上沿和那团火的下沿之间还剩约 2.6mm 的空隙（约半个格子的四分之一），火苗离他还有一截",
  "s2": "场景2：主角正在往上迈步，走到两行之间的位置，他的头肩明显压进了上面那团火里（重叠约 1.5mm），看上去就是被火舌卷到了",
  "s3": "场景3：主角正好站在爆炸的那一格里，那团火压住他大半个身体，画面上人和火完全叠在一起",
  "s4": "场景4：一只追人怪走到主角身旁，两只身体只贴上一点点，重叠不到 0.4mm（不到一个格子宽的半成），看上去像是擦身而过"
}

questions = {
  "q1_see": {
    "type": "choice",
    "instructions": "在 `s1` 所描述的画面里，第一次玩、正常视距看手机的人，会不会觉得'火烧到他身上了'？",
    "criteria": {
      "不会": "画面清楚留着空隙，看起来就是没烧到",
      "可能会": "火就在头顶旁边，玩家容易读成烧到了",
      "说不准": "取决于个人，说不清"
    }
  },
  "q1_fair": {
    "type": "noul",
    "instructions": "针对 `s1`：按 `rule` 判定为不掉血之后，玩家觉得'不公平/游戏算错了'的可能性大吗？"
  },
  "q2_see": {
    "type": "choice",
    "instructions": "在 `s2` 的画面里，玩家会不会觉得'明明没碰到怎么掉血'？",
    "criteria": {
      "不会": "火确实压在身上，掉血看起来理所当然",
      "可能会": "玩家读不出重叠，会以为隔空掉血",
      "说不准": "要看具体帧"
    }
  },
  "q3_invisible": {
    "type": "noul",
    "instructions": "针对 `s3`：玩家觉得'被看不见的东西打死'的可能性大吗？"
  },
  "q4_see": {
    "type": "choice",
    "instructions": "在 `s4` 的画面里，玩家会不会坚持认为'怪撞到我了你为什么不判'？",
    "criteria": {
      "不会": "看着就是擦身而过，没碰到",
      "可能会": "贴身距离太近，玩家会读成撞到",
      "说不准": "要看移动速度"
    }
  },
  "q4_fair": {
    "type": "noul",
    "instructions": "针对 `s4`：按 `rule` 不掉血，玩家觉得'这游戏判定跟画面不一致'的可能性大吗？"
  },
  "q_understand": {
    "type": "score",
    "instructions": "把 `s1` `s2` `s3` `s4` 连同 `rule` `character` `flame` `board` 一起看：一个第一次拿手机玩的人，能不能凭画面直接看懂什么时候该掉血？",
    "criteria": [
      "完全看不懂：伤害和画面没有关系，只能靠试",
      "大体看得懂：偶尔有争议帧，但规则能自己总结出来",
      "一眼就懂：每一次掉血都能在画面上找到对应"
    ]
  }
}

payload = {"state": state, "questions": questions}
req = json.dumps(payload, ensure_ascii=False)
out = subprocess.run(
    [os.path.expanduser("~/.agents/skills/typesafe-ai/scripts/jev.sh"), req],
    capture_output=True, text=True,
)
print("STDERR:", out.stderr[-800:])
try:
    resp = json.loads(out.stdout)
except Exception:
    print(out.stdout[:3000]); raise SystemExit(1)
ans = resp.get("answers", resp)
for k, v in ans.items():
    if not isinstance(v, dict):
        print(k, v); continue
    t = v.get("type")
    val = v.get("choice", v.get("noul", v.get("score")))
    conf = v.get("confidence")
    print(f"{k:16s} {t or '?':8s} {val}  conf={conf}")
    if v.get("probabilities"):
        print("    probs:", {kk: round(vv, 3) for kk, vv in v["probabilities"].items()})
