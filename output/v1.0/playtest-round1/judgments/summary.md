# TypeSafe 深度可玩性实测聚合

commit=f447acb sessions=15

加权：{'手感': 1.995, '技能': 0.332, '难度': 1.653, '留存': 1.742}

均值：{'fuse': 0.093, 'swipe': 1.995, 'explode': 0.151, 'pair': 0.567, 'stack': 0.097, 'pick': 0.641, 'diff': 1.653, 'replay': 1.742, 'meta': 0.187, 'hud': 0.25, 'ui': 0.522}

缺陷数：133；模糊：11

门禁：暂不能进入微信最终验证（完整验收未齐）

## 缺陷（Noul<0.6 或 Score≤2）

- {'session': 'web375-basic', 'q': 'fuse_under_1s', 'noul': 0.05, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2230, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-basic', 'q': 'explosion_visible', 'noul': 0.11, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2230, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-basic', 'q': 'skill_pair_visible', 'noul': 0.04, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2230, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-basic', 'q': 'skill_stack_numbers', 'noul': 0.06, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2230, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-basic', 'q': 'meta_powerup', 'noul': 0.07, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2230, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-basic', 'q': 'ui_no_block', 'noul': 0.55, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2230, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-basic', 'q': 'skill_pick_desire', 'score': 0.2, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-basic', 'q': 'difficulty_curve', 'score': 1.14, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-basic', 'q': 'want_replay', 'score': 1.63, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-basic', 'q': 'hud_readable', 'score': 0.28, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-chain', 'q': 'fuse_under_1s', 'noul': 0.04, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2231, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-chain', 'q': 'explosion_visible', 'noul': 0.23, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2231, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-chain', 'q': 'skill_stack_numbers', 'noul': 0.12, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2231, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-chain', 'q': 'meta_powerup', 'noul': 0.33, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2231, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-chain', 'q': 'skill_pick_desire', 'score': 1.1, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-chain', 'q': 'difficulty_curve', 'score': 1.98, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-chain', 'q': 'want_replay', 'score': 1.76, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-chain', 'q': 'hud_readable', 'score': 0.29, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-pierce', 'q': 'fuse_under_1s', 'noul': 0.11, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2315, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-pierce', 'q': 'explosion_visible', 'noul': 0.2, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2315, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-pierce', 'q': 'skill_stack_numbers', 'noul': 0.12, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2315, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-pierce', 'q': 'meta_powerup', 'noul': 0.32, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2315, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-pierce', 'q': 'skill_pick_desire', 'score': 1.12, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-pierce', 'q': 'difficulty_curve', 'score': 1.89, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-pierce', 'q': 'want_replay', 'score': 1.81, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-pierce', 'q': 'hud_readable', 'score': 0.37, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-boss', 'q': 'fuse_under_1s', 'noul': 0.06, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2221, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-boss', 'q': 'explosion_visible', 'noul': 0.23, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2221, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-boss', 'q': 'skill_stack_numbers', 'noul': 0.14, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2221, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-boss', 'q': 'meta_powerup', 'noul': 0.29, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2221, 'fps_avg': None, 'layer_reached': 0, 'died_at': None, 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-boss', 'q': 'skill_pick_desire', 'score': 1.36, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-boss', 'q': 'difficulty_curve', 'score': 1.64, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-boss', 'q': 'want_replay', 'score': 1.79, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-boss', 'q': 'hud_readable', 'score': 0.35, 'quote': '自动化对局（无真人玩家原话）'}
- {'session': 'web375-death-meta', 'q': 'fuse_under_1s', 'noul': 0.04, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2227, 'fps_avg': None, 'layer_reached': 0, 'died_at': 'LNone', 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-death-meta', 'q': 'explosion_visible', 'noul': 0.09, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2227, 'fps_avg': None, 'layer_reached': 0, 'died_at': 'LNone', 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-death-meta', 'q': 'skill_pair_visible', 'noul': 0.43, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2227, 'fps_avg': None, 'layer_reached': 0, 'died_at': 'LNone', 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-death-meta', 'q': 'skill_stack_numbers', 'noul': 0.07, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2227, 'fps_avg': None, 'layer_reached': 0, 'died_at': 'LNone', 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-death-meta', 'q': 'meta_powerup', 'noul': 0.19, 'numbers': {'fuse_ms': 2000, 'place_to_explosion_ms': 2227, 'fps_avg': None, 'layer_reached': 0, 'died_at': 'LNone', 'kill_count': 0, 'swipes': 4}, 'anomalies': ['无帧率采集']}
- {'session': 'web375-death-meta', 'q': 'skill_pick_desire', 'score': 0.35, 'quote': '自动化：死亡→结算入档→升级→重开'}