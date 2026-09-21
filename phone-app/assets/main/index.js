System.register("chunks:///_virtual/Analytics.ts", ['cc'], function (exports) {
  var cclegacy;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      exports('deriveFunnel', deriveFunnel);
      cclegacy._RF.push({}, "a8fa8Ipl+FI0pU3t8p/sksh", "Analytics", undefined);
      /**
       * Analytics.ts — 关键行为记录（本地结构化；无真实用户时不伪造指标）
       */
      var Analytics = exports('Analytics', /*#__PURE__*/function () {
        function Analytics() {
          this._events = [];
          this._seen = new Set();
        }
        var _proto = Analytics.prototype;
        _proto.list = function list() {
          return [].concat(this._events);
        };
        _proto.clear = function clear() {
          this._events = [];
          this._seen.clear();
        }

        /**
         * @returns true 若为首次记录
         */;
        _proto.track = function track(type, runId, payload, dedupeKey) {
          var dedupeId = runId + ":" + type + ":" + dedupeKey;
          if (this._seen.has(dedupeId)) return false;
          this._seen.add(dedupeId);
          this._events.push({
            type: type,
            dedupeId: dedupeId,
            at: Date.now(),
            runId: runId,
            payload: payload
          });
          return true;
        };
        _proto.count = function count(type) {
          return this._events.filter(function (e) {
            return e.type === type;
          }).length;
        };
        return Analytics;
      }());

      /** 后续指标只能由事件推导，禁止声称已达标 */
      function deriveFunnel(a) {
        var starts = a.count('run_start');
        var ends = a.count('run_end');
        var clears = a.count('run_clear');
        var deaths = a.count('player_death');
        return {
          starts: starts,
          ends: ends,
          clears: clears,
          deaths: deaths,
          clearRate: starts > 0 ? clears / starts : null,
          note: starts === 0 ? '无真实样本，禁止写达标' : '由本地事件推导，非上线指标'
        };
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/AudioManager.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc'], function (exports) {
  var _extends, _createClass, _asyncToGenerator, _regeneratorRuntime, cclegacy;
  return {
    setters: [function (module) {
      _extends = module.extends;
      _createClass = module.createClass;
      _asyncToGenerator = module.asyncToGenerator;
      _regeneratorRuntime = module.regeneratorRuntime;
    }, function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      cclegacy._RF.push({}, "4f5821cKg5CcoHGksjWVxkR", "AudioManager", undefined);
      /**
       * AudioManager.ts — BGM/SFX 播放规则（防叠、静音持久、失败不阻断）
       * 实际声音资源由 UI/场景层注入 player；本层管策略与状态。
       */
      /** 默认音频事件表（占位 id，资源台账见 dev-docs/v1.0/07） */
      var AUDIO_EVENTS = exports('AUDIO_EVENTS', {
        bgm_battle: {
          id: 'bgm_battle',
          kind: 'bgm',
          minIntervalSec: 0
        },
        bgm_menu: {
          id: 'bgm_menu',
          kind: 'bgm',
          minIntervalSec: 0
        },
        sfx_bomb_place: {
          id: 'sfx_bomb_place',
          kind: 'sfx',
          minIntervalSec: 0.08
        },
        sfx_explosion: {
          id: 'sfx_explosion',
          kind: 'sfx',
          minIntervalSec: 0.08
        },
        sfx_player_hurt: {
          id: 'sfx_player_hurt',
          kind: 'sfx',
          minIntervalSec: 0.2
        },
        sfx_enemy_die: {
          id: 'sfx_enemy_die',
          kind: 'sfx',
          minIntervalSec: 0.05
        },
        sfx_coin: {
          id: 'sfx_coin',
          kind: 'sfx',
          minIntervalSec: 0.05
        },
        sfx_skill_pick: {
          id: 'sfx_skill_pick',
          kind: 'sfx',
          minIntervalSec: 0.1
        },
        sfx_ui_click: {
          id: 'sfx_ui_click',
          kind: 'sfx',
          minIntervalSec: 0.05
        },
        sfx_level_clear: {
          id: 'sfx_level_clear',
          kind: 'sfx',
          minIntervalSec: 0.3
        },
        sfx_death: {
          id: 'sfx_death',
          kind: 'sfx',
          minIntervalSec: 0.3
        },
        sfx_victory: {
          id: 'sfx_victory',
          kind: 'sfx',
          minIntervalSec: 0.3
        }
      });
      var AudioManager = exports('AudioManager', /*#__PURE__*/function () {
        function AudioManager(player) {
          this._settings = {
            bgmMuted: false,
            sfxMuted: false
          };
          this._lastPlay = new Map();
          this._currentBgm = null;
          this._failed = new Set();
          this._triggerLog = [];
          this.player = player;
        }
        var _proto = AudioManager.prototype;
        _proto.loadSettings = function loadSettings(s) {
          this._settings = _extends({}, s);
        };
        _proto.setBgmMuted = function setBgmMuted(m) {
          this._settings.bgmMuted = m;
          if (m && this._currentBgm) {
            try {
              this.player.stop(this._currentBgm);
            } catch (_unused) {
              /* ignore */
            }
          }
        };
        _proto.setSfxMuted = function setSfxMuted(m) {
          this._settings.sfxMuted = m;
        };
        _proto.log = function log(id, skipped, reason) {
          this._triggerLog.push({
            id: id,
            at: Date.now(),
            skipped: skipped,
            reason: reason
          });
          if (this._triggerLog.length > 200) this._triggerLog.shift();
        };
        _proto.play = /*#__PURE__*/function () {
          var _play = _asyncToGenerator( /*#__PURE__*/_regeneratorRuntime().mark(function _callee(eventKey, nowSec) {
            var _this$_lastPlay$get;
            var def, last;
            return _regeneratorRuntime().wrap(function _callee$(_context) {
              while (1) switch (_context.prev = _context.next) {
                case 0:
                  def = AUDIO_EVENTS[eventKey];
                  if (def) {
                    _context.next = 4;
                    break;
                  }
                  this.log(eventKey, true, 'unknown_event');
                  return _context.abrupt("return", false);
                case 4:
                  if (!(def.kind === 'bgm' && this._settings.bgmMuted)) {
                    _context.next = 7;
                    break;
                  }
                  this.log(eventKey, true, 'bgm_muted');
                  return _context.abrupt("return", false);
                case 7:
                  if (!(def.kind === 'sfx' && this._settings.sfxMuted)) {
                    _context.next = 10;
                    break;
                  }
                  this.log(eventKey, true, 'sfx_muted');
                  return _context.abrupt("return", false);
                case 10:
                  if (!this._failed.has(eventKey)) {
                    _context.next = 13;
                    break;
                  }
                  this.log(eventKey, true, 'load_failed');
                  return _context.abrupt("return", false);
                case 13:
                  last = (_this$_lastPlay$get = this._lastPlay.get(eventKey)) != null ? _this$_lastPlay$get : -999;
                  if (!(nowSec - last < def.minIntervalSec)) {
                    _context.next = 17;
                    break;
                  }
                  this.log(eventKey, true, 'cooldown');
                  return _context.abrupt("return", false);
                case 17:
                  _context.prev = 17;
                  if (!(def.kind === 'bgm')) {
                    _context.next = 25;
                    break;
                  }
                  if (this._currentBgm && this._currentBgm !== eventKey) {
                    try {
                      this.player.stop(this._currentBgm);
                    } catch (_unused2) {
                      /* ignore */
                    }
                  }
                  this._currentBgm = eventKey;
                  _context.next = 23;
                  return this.player.play(eventKey, {
                    loop: true
                  });
                case 23:
                  _context.next = 27;
                  break;
                case 25:
                  _context.next = 27;
                  return this.player.play(eventKey, {
                    loop: false
                  });
                case 27:
                  this._lastPlay.set(eventKey, nowSec);
                  this.log(eventKey, false);
                  return _context.abrupt("return", true);
                case 32:
                  _context.prev = 32;
                  _context.t0 = _context["catch"](17);
                  this._failed.add(eventKey);
                  this.log(eventKey, true, "error:" + String(_context.t0));
                  return _context.abrupt("return", false);
                case 37:
                case "end":
                  return _context.stop();
              }
            }, _callee, this, [[17, 32]]);
          }));
          function play(_x, _x2) {
            return _play.apply(this, arguments);
          }
          return play;
        }();
        _proto.stopAll = function stopAll() {
          try {
            this.player.stopAll();
          } catch (_unused3) {
            /* ignore */
          }
          this._currentBgm = null;
        };
        _createClass(AudioManager, [{
          key: "settings",
          get: function get() {
            return _extends({}, this._settings);
          }
        }, {
          key: "triggerLog",
          get: function get() {
            return [].concat(this._triggerLog);
          }
        }]);
        return AudioManager;
      }());

      /** 空播放器：用于无资源环境，保证链路可测 */
      var NullAudioPlayer = exports('NullAudioPlayer', /*#__PURE__*/function () {
        function NullAudioPlayer() {
          this.played = [];
        }
        var _proto2 = NullAudioPlayer.prototype;
        _proto2.play = function play(id) {
          this.played.push(id);
        };
        _proto2.stop = function stop() {
          /* noop */
        };
        _proto2.stopAll = function stopAll() {
          /* noop */
        };
        return NullAudioPlayer;
      }());
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/BombSystem.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './GridSystem.ts', './PlayerController.ts'], function (exports) {
  var _createForOfIteratorHelperLoose, _extends, _createClass, cclegacy, CellType, takeDamage;
  return {
    setters: [function (module) {
      _createForOfIteratorHelperLoose = module.createForOfIteratorHelperLoose;
      _extends = module.extends;
      _createClass = module.createClass;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      CellType = module.CellType;
    }, function (module) {
      takeDamage = module.takeDamage;
    }],
    execute: function () {
      cclegacy._RF.push({}, "e22d3LAWclHPJ6qP87uRBqq", "BombSystem", undefined);

      // ==================== 类型 ====================
      /** 炸弹所属方 */
      /** 单颗炸弹状态 (内部维护) */
      /** 炸弹参数 (来自 bomb-config.json) */
      /** 默认炸弹参数（与 assets/resources/config/bomb-config.json 对齐；配置加载失败时的回退） */
      var DEFAULT_BOMB_CONFIG = exports('DEFAULT_BOMB_CONFIG', {
        fuseTime: 2.0,
        baseRange: 2,
        baseDamage: 1,
        maxBombs: 1,
        placeCooldown: 0.3,
        chainDelay: 0.1
      });

      /** 掉落概率表 (来自 drop-table.json) */

      /** 掉落物类型 (§2.3 步骤 2) */

      /** 单格爆炸效果 (§2.3 步骤 2 枚举) */

      /** 单次爆炸的结构化结果 — caller 据此 emit bomb:exploded / grid:cell_destroyed / grid:item_dropped / player:damaged */

      /** tick 返回值 */

      /** 放弹失败原因 (§3.5 步骤 1-3 不满足) */

      /** place 返回值 */

      // ==================== 常量 ====================
      /**
       * 道具 ID 占位池 (v0.3 临时)。v0.5+ 引入 inventory 包时换成数据驱动。
       * 当前含 4 种常见炸弹人道具: 移速 / 范围 / 炸弹数 / 生命。
       */
      var PLACEHOLDER_ITEM_IDS = ['item_speed_up', 'item_range_up', 'item_bomb_up', 'item_heart'];

      // ==================== 核心类 ====================

      /**
       * 炸弹系统纯逻辑层
       *
       * 用法:
       * ```ts
       * const bs = new BombSystem(bombConfig, dropTable);
       * // 放弹 (caller 拿到 success 后设 cooldown + emit bomb:placed)
       * const pr = bs.place(col, row, 'player', grid, playerState);
       * // 每帧 tick
       * const r = bs.tick(dt, grid, playerState);
       * for (const ex of r.explosions) {
       *   // 发 bomb:exploded
       *   for (const w of ex.destroyedWalls) { /* 发 grid:cell_destroyed *\/ }
       *   for (const d of ex.droppedItems) { /* 发 grid:item_dropped *\/ }
       *   for (const c of ex.chainTriggered) { /* 发 bomb:chain_triggered *\/ }
       * }
       * if (r.playerDamageApplied) {
       *   playerState = r.playerDamageApplied.newPlayerState;
       *   if (r.playerDamageApplied.didDmg) { /* 发 player:damaged + 闪红 *\/ }
       * }
       * ```
       */
      var BombSystem = exports('BombSystem', /*#__PURE__*/function () {
        var _proto = BombSystem.prototype;
        _proto.setSkillEffects = function setSkillEffects(fx) {
          this._skills = fx;
        };
        function BombSystem(config, dropTable, /** 可注入 RNG 用于单测 (默认 Math.random) */
        rng) {
          if (rng === void 0) {
            rng = Math.random;
          }
          /**
           * 当前场上所有炸弹 (含玩家 + 敌人,v0.3 实际只有玩家)。
           * 内部维护可变 (push / splice 移除),外部应只读 — 通过公共 API (place / tick) 交互。
           */
          this.bombs = [];
          this._nextBombId = 1;
          /** 14号：局内技能效果 */
          this._skills = null;
          this.config = config;
          this.dropTable = dropTable;
          this.rng = rng;
          // drop-table 自检: 三概率之和建议约等于 1 (允许 0.001 浮点误差)
          var sum = dropTable.none + dropTable.item + dropTable.coin;
          if (Math.abs(sum - 1) > 0.001) {
            console.warn("[BombSystem] drop-table \u6982\u7387\u4E4B\u548C\u5EFA\u8BAE\u4E3A 1, \u5B9E\u9645 " + sum.toFixed(3));
          }
        }

        /**
         * 试图在 (col, row) 放置一颗炸弹
         * §3.5 三检查:
         *   1) 放弹冷却 ≤ 0
         *   2) 场上自方炸弹数 < maxBombs
         *   3) 当前格可放置 (空地/出口 + 无炸弹)
         *
         * @returns 成功: { success: true, bomb } — caller 需设置 player.bombCooldownRemaining
         *                并 emit bomb:placed + 在 grid 标记 hasBomb (本类已设置)
         *          失败: { success: false, failureReason }
         */
        _proto.place = function place(col, row, owner, grid, player) {
          var _this$_skills;
          // 1. 冷却 (§3.5 步骤 1)
          if (player.bombCooldownRemaining > 0) {
            return {
              success: false,
              failureReason: 'cooldown'
            };
          }
          // 2. 上限 (§3.5 步骤 2)
          var myBombs = this.bombs.filter(function (b) {
            return b.owner === owner;
          }).length;
          if (myBombs >= this.config.maxBombs) {
            return {
              success: false,
              failureReason: 'max_reached'
            };
          }
          // 3. 可放置 (§3.5 步骤 3 + §1.4 通行性)
          var cell = grid.getCell(col, row);
          if (cell === null) {
            return {
              success: false,
              failureReason: 'unplaceable'
            };
          }
          if (cell.type !== CellType.EMPTY && cell.type !== CellType.EXIT) {
            return {
              success: false,
              failureReason: 'unplaceable'
            };
          }
          if (cell.hasBomb) {
            return {
              success: false,
              failureReason: 'unplaceable'
            };
          }

          // 全部通过 → 放置
          var dmg = this.config.baseDamage;
          if ((_this$_skills = this._skills) != null && _this$_skills.rageWhenFullHp && player.hp >= player.maxHp) {
            dmg = Math.round(dmg * 1.5 * 100) / 100;
          }
          var bomb = {
            id: this._nextBombId++,
            col: col,
            row: row,
            fuseRemaining: this.config.fuseTime,
            owner: owner,
            range: this.config.baseRange,
            damage: dmg,
            chainTriggered: false
          };
          this.bombs.push(bomb);
          cell.hasBomb = true; // 同步标记到 grid (影响 PlayerController.isPassable)
          return {
            success: true,
            bomb: bomb
          };
        }

        /**
         * 每帧推进 (caller 在 update() 中调用)
         *
         * @returns 爆炸结果 + 玩家伤害应用结果。caller 据此 emit 事件 + 替换 playerState
         */;
        _proto.tick = function tick(dt, grid, player) {
          // 防御: dt 无效 → 不动
          if (!Number.isFinite(dt) || dt <= 0) {
            return {
              explosions: [],
              playerDamageApplied: null
            };
          }

          // 1. 推进所有炸弹引信
          for (var _iterator = _createForOfIteratorHelperLoose(this.bombs), _step; !(_step = _iterator()).done;) {
            var b = _step.value;
            b.fuseRemaining -= dt;
          }

          // 2. 收集本帧所有归零炸弹 (用 splice 模式预移除,避免连锁查到自己)
          var toExplode = [];
          for (var _iterator2 = _createForOfIteratorHelperLoose(this.bombs), _step2; !(_step2 = _iterator2()).done;) {
            var _b = _step2.value;
            if (_b.fuseRemaining <= 0) {
              toExplode.push(_b);
            }
          }
          if (toExplode.length === 0) {
            return {
              explosions: [],
              playerDamageApplied: null
            };
          }
          var explosions = [];
          var playerDamageApplied = null;
          var currentPlayerState = player;

          // 3. 逐个爆炸
          for (var _i = 0, _toExplode = toExplode; _i < _toExplode.length; _i++) {
            var bomb = _toExplode[_i];
            var result = this._explodeOne(bomb, grid, currentPlayerState);
            explosions.push(result.explosion);
            if (result.extraExplosions) explosions.push.apply(explosions, result.extraExplosions);
            // 若本炸弹命中玩家 → 更新 currentPlayerState (后续炸弹用新状态判定 takeDamage)
            if (result.playerDamageApplied !== null) {
              currentPlayerState = result.playerDamageApplied.newPlayerState;
              playerDamageApplied = result.playerDamageApplied;
            }
          }
          return {
            explosions: explosions,
            playerDamageApplied: playerDamageApplied
          };
        }

        /**
         * 内部: 单颗炸弹的爆炸流程 (§2.3)
         * @returns 爆炸结果 + 玩家伤害应用结果
         */;
        _proto._explodeOne = function _explodeOne(bomb, grid, player) {
          var _this$_skills2,
            _this$_skills3,
            _this = this;
          // 步骤 0: 预清除 — 避免连锁查到自己
          var centerCell = grid.getCell(bomb.col, bomb.row);
          if (centerCell !== null) {
            centerCell.hasBomb = false;
          }
          var bombIdx = this.bombs.findIndex(function (b) {
            return b.id === bomb.id;
          });
          if (bombIdx >= 0) {
            this.bombs.splice(bombIdx, 1);
          }

          // 步骤 1: 计算十字范围
          var rangeCells = this._computeExplosionRange(bomb, grid);

          // 步骤 2: 处理格子
          var damagedCells = [];
          var destroyedWalls = [];
          var droppedItems = [];
          var chainTriggered = [];
          var _loop2 = function _loop2() {
              var _step3$value = _step3.value,
                col = _step3$value.col,
                row = _step3$value.row;
              var isCenter = col === bomb.col && row === bomb.row;
              var c = grid.getCell(col, row);
              if (c === null) {
                // 越界 (理论上 _computeExplosionRange 已过滤,这里防御)
                damagedCells.push({
                  col: col,
                  row: row,
                  effect: 'none'
                });
                return 0; // continue
              }

              // 中心格: 步骤0 已处理 hasBomb,这里无需再做
              if (isCenter) {
                damagedCells.push({
                  col: col,
                  row: row,
                  effect: 'none'
                });
                return 0; // continue
              }

              // 有其他炸弹 (非当前) — 触发连锁 (§2.4)
              if (c.hasBomb) {
                var other = _this.bombs.find(function (b) {
                  return b.col === col && b.row === row;
                });
                if (other !== undefined && !other.chainTriggered) {
                  var _this$_skills6;
                  other.fuseRemaining = (_this$_skills6 = _this._skills) != null && _this$_skills6.chainInstant ? 0 : _this.config.chainDelay;
                  other.chainTriggered = true;
                  chainTriggered.push({
                    sourceCol: bomb.col,
                    sourceRow: bomb.row,
                    targetCol: col,
                    targetRow: row
                  });
                  damagedCells.push({
                    col: col,
                    row: row,
                    effect: 'chain_other_bomb'
                  });
                } else {
                  // 已被连锁 / 找不到对应 (理论上不应发生, 因为步骤0 已从数组移除当前炸弹, 其他 bombs 里的必是 others)
                  damagedCells.push({
                    col: col,
                    row: row,
                    effect: 'none'
                  });
                }
                return 0; // continue
              }

              // 可破坏墙
              if (c.type === CellType.BREAKABLE_WALL) {
                var _this$_skills7;
                if ((_this$_skills7 = _this._skills) != null && _this$_skills7.pierceBreakable) {
                  damagedCells.push({
                    col: col,
                    row: row,
                    effect: 'none'
                  });
                  return 0; // continue
                }

                c.type = CellType.EMPTY;
                c.hasItem = false;
                c.itemId = null;
                destroyedWalls.push({
                  col: col,
                  row: row
                });
                damagedCells.push({
                  col: col,
                  row: row,
                  effect: 'destroyed_wall'
                });
                var roll = _this.rng();
                if (roll < _this.dropTable.item) {
                  var itemId = PLACEHOLDER_ITEM_IDS[Math.floor(_this.rng() * PLACEHOLDER_ITEM_IDS.length)];
                  c.hasItem = true;
                  c.itemId = itemId;
                  droppedItems.push({
                    col: col,
                    row: row,
                    kind: 'item',
                    itemId: itemId
                  });
                } else if (roll < _this.dropTable.item + _this.dropTable.coin) {
                  c.hasItem = true;
                  c.itemId = 'coin';
                  droppedItems.push({
                    col: col,
                    row: row,
                    kind: 'coin',
                    itemId: 'coin'
                  });
                }
                return 0; // continue
              }

              if (c.type === CellType.TREASURE) {
                var _this$_skills8;
                if (!((_this$_skills8 = _this._skills) != null && _this$_skills8.pierceBreakable)) {
                  c.type = CellType.EMPTY;
                  if (_this.rng() < 0.5) {
                    var _itemId = PLACEHOLDER_ITEM_IDS[Math.floor(_this.rng() * PLACEHOLDER_ITEM_IDS.length)];
                    c.hasItem = true;
                    c.itemId = _itemId;
                    droppedItems.push({
                      col: col,
                      row: row,
                      kind: 'item',
                      itemId: _itemId
                    });
                  } else {
                    c.hasItem = true;
                    c.itemId = 'coin';
                    droppedItems.push({
                      col: col,
                      row: row,
                      kind: 'coin',
                      itemId: 'coin'
                    });
                  }
                }
                damagedCells.push({
                  col: col,
                  row: row,
                  effect: 'none'
                });
                return 0; // continue
              }

              damagedCells.push({
                col: col,
                row: row,
                effect: 'none'
              });
            },
            _ret;
          for (var _iterator3 = _createForOfIteratorHelperLoose(rangeCells), _step3; !(_step3 = _iterator3()).done;) {
            _ret = _loop2();
            if (_ret === 0) continue;
          }
          var playerDamageApplied = null;
          var hitPlayer = false;
          var playerDamage = 0;
          var playerInRange = rangeCells.some(function (_ref) {
            var col = _ref.col,
              row = _ref.row;
            return col === player.gridCol && row === player.gridRow;
          });
          if (playerInRange && !((_this$_skills2 = this._skills) != null && _this$_skills2.noSelfDamage)) {
            var prevHp = player.hp;
            var r = takeDamage(player, bomb.damage || this.config.baseDamage);
            var newHp = r.state.hp;
            var didDmg = newHp < prevHp;
            hitPlayer = true;
            playerDamage = bomb.damage || this.config.baseDamage;
            playerDamageApplied = {
              amount: playerDamage,
              didDmg: didDmg,
              died: r.died,
              newPlayerState: r.state
            };
          } else if (playerInRange) {
            hitPlayer = true;
          }
          var explosion = {
            bombId: bomb.id,
            sourceCol: bomb.col,
            sourceRow: bomb.row,
            range: bomb.range,
            damagedCells: damagedCells,
            destroyedWalls: destroyedWalls,
            droppedItems: droppedItems,
            hitPlayer: hitPlayer,
            playerDamage: playerDamage,
            chainTriggered: chainTriggered
          };
          var extraExplosions = [];
          if ((_this$_skills3 = this._skills) != null && _this$_skills3.doubleExplosion && bomb.owner === 'player') {
            var sCells = this._computeExplosionRange(_extends({}, bomb, {
              range: 1
            }), grid);
            var sDamaged = [];
            var sHit = false;
            var _loop = function _loop() {
              var _this$_skills5;
              var sc = _step4.value;
              var isC = sc.col === bomb.col && sc.row === bomb.row;
              if (!isC) {
                var oc = _this.bombs.find(function (b) {
                  return b.col === sc.col && b.row === sc.row && !b.chainTriggered;
                });
                if (oc) {
                  var _this$_skills4;
                  oc.fuseRemaining = (_this$_skills4 = _this._skills) != null && _this$_skills4.chainInstant ? 0 : _this.config.chainDelay;
                  oc.chainTriggered = true;
                  chainTriggered.push({
                    sourceCol: bomb.col,
                    sourceRow: bomb.row,
                    targetCol: sc.col,
                    targetRow: sc.row
                  });
                }
              }
              if (!isC && sc.col === player.gridCol && sc.row === player.gridRow && !((_this$_skills5 = _this._skills) != null && _this$_skills5.noSelfDamage)) {
                sHit = true;
              }
              sDamaged.push({
                col: sc.col,
                row: sc.row,
                effect: 'none'
              });
            };
            for (var _iterator4 = _createForOfIteratorHelperLoose(sCells), _step4; !(_step4 = _iterator4()).done;) {
              _loop();
            }
            extraExplosions.push({
              bombId: bomb.id,
              sourceCol: bomb.col,
              sourceRow: bomb.row,
              range: 1,
              damagedCells: sDamaged,
              destroyedWalls: [],
              droppedItems: [],
              hitPlayer: sHit,
              playerDamage: sHit ? bomb.damage : 0,
              chainTriggered: []
            });
            if (sHit && playerDamageApplied === null) {
              var _r = takeDamage(player, bomb.damage);
              playerDamageApplied = {
                amount: bomb.damage,
                didDmg: _r.state.hp < player.hp,
                died: _r.died,
                newPlayerState: _r.state
              };
            }
          }
          return {
            explosion: explosion,
            playerDamageApplied: playerDamageApplied,
            extraExplosions: extraExplosions
          };
        }

        /**
         * 内部: 计算十字爆炸范围 (§2.2)
         * 规则:
         *   - 中心格始终加入
         *   - 四方向逐格延伸: 越界停 / SOLID_WALL 停 / BREAKABLE_WALL 或 TREASURE 加入后停 / EMPTY 或 EXIT 加入后继续
         *
         * @returns 爆炸范围内所有格子坐标 (含中心)
         */;
        _proto._computeExplosionRange = function _computeExplosionRange(bomb, grid) {
          var _this$_skills9;
          var result = [];
          var pierce = ((_this$_skills9 = this._skills) == null ? void 0 : _this$_skills9.pierceBreakable) === true;
          if (grid.isInBounds(bomb.col, bomb.row)) {
            result.push({
              col: bomb.col,
              row: bomb.row
            });
          }

          // 四方向
          var dirs = [{
            colDelta: 0,
            rowDelta: -1
          },
          // UP
          {
            colDelta: 0,
            rowDelta: 1
          },
          // DOWN
          {
            colDelta: -1,
            rowDelta: 0
          },
          // LEFT
          {
            colDelta: 1,
            rowDelta: 0
          } // RIGHT
          ];

          for (var _i2 = 0, _dirs = dirs; _i2 < _dirs.length; _i2++) {
            var _dirs$_i = _dirs[_i2],
              colDelta = _dirs$_i.colDelta,
              rowDelta = _dirs$_i.rowDelta;
            for (var step = 1; step <= bomb.range; step++) {
              var c = bomb.col + colDelta * step;
              var r = bomb.row + rowDelta * step;
              if (!grid.isInBounds(c, r)) break; // 越界停
              var cell = grid.getCell(c, r);
              if (cell === null) break; // 防御
              if (cell.type === CellType.SOLID_WALL) break; // 不可破坏墙停
              result.push({
                col: c,
                row: r
              });
              if (cell.type === CellType.BREAKABLE_WALL || cell.type === CellType.TREASURE) {
                var _this$_skills10;
                if (!((_this$_skills10 = this._skills) != null && _this$_skills10.pierceBreakable)) break; // 无穿墙：加入后停；有穿墙继续延伸
              }
              // EMPTY / EXIT — 加入后继续
            }
          }

          return result;
        };
        _createClass(BombSystem, [{
          key: "skillEffects",
          get: function get() {
            return this._skills;
          }
        }]);
        return BombSystem;
      }());
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/direction.ts", ['cc'], function (exports) {
  var cclegacy;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      exports({
        directionToDelta: directionToDelta,
        oppositeDirection: oppositeDirection
      });
      cclegacy._RF.push({}, "a0b0cDQAAIAAAAAAAAAAAAC", "direction", undefined);
      /**
       * direction.ts — 移动方向枚举 + 方向工具函数
       *
       * 纯逻辑,不依赖任何引擎 API,可在 Jest 中直接测试。
       * 配合 GridSystem.isPassable() 使用,做"下一格是否可通行"判定。
       */

      var Direction = exports('Direction', /*#__PURE__*/function (Direction) {
        Direction[Direction["NONE"] = 0] = "NONE";
        Direction[Direction["UP"] = 1] = "UP";
        Direction[Direction["DOWN"] = 2] = "DOWN";
        Direction[Direction["LEFT"] = 3] = "LEFT";
        Direction[Direction["RIGHT"] = 4] = "RIGHT";
        return Direction;
      }({}));

      /** 方向 → 网格坐标增量 (colDelta, rowDelta) */

      function directionToDelta(dir) {
        switch (dir) {
          case Direction.UP:
            return {
              colDelta: 0,
              rowDelta: -1
            };
          case Direction.DOWN:
            return {
              colDelta: 0,
              rowDelta: 1
            };
          case Direction.LEFT:
            return {
              colDelta: -1,
              rowDelta: 0
            };
          case Direction.RIGHT:
            return {
              colDelta: 1,
              rowDelta: 0
            };
          case Direction.NONE:
          default:
            return {
              colDelta: 0,
              rowDelta: 0
            };
        }
      }

      /** 反方向 (用于某些 AI 或反弹) */
      function oppositeDirection(dir) {
        switch (dir) {
          case Direction.UP:
            return Direction.DOWN;
          case Direction.DOWN:
            return Direction.UP;
          case Direction.LEFT:
            return Direction.RIGHT;
          case Direction.RIGHT:
            return Direction.LEFT;
          case Direction.NONE:
          default:
            return Direction.NONE;
        }
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/EnemySystem.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './GridSystem.ts'], function (exports) {
  var _extends, _createForOfIteratorHelperLoose, cclegacy, CellType;
  return {
    setters: [function (module) {
      _extends = module.extends;
      _createForOfIteratorHelperLoose = module.createForOfIteratorHelperLoose;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      CellType = module.CellType;
    }],
    execute: function () {
      exports({
        applyDamageToEnemy: applyDamageToEnemy,
        createEnemyState: createEnemyState,
        knockbackEnemy: knockbackEnemy,
        tickEnemies: tickEnemies
      });
      cclegacy._RF.push({}, "e0d43yFWlJORYOmDXx9Kh9b", "EnemySystem", undefined);
      function createEnemyState(spawn, cellPixelSize) {
        var _patrolSpeed;
        return {
          id: spawn.id,
          kind: spawn.kind,
          col: spawn.col,
          row: spawn.row,
          pixelX: spawn.col * cellPixelSize + cellPixelSize / 2,
          pixelY: spawn.row * cellPixelSize + cellPixelSize / 2,
          hp: spawn.hp,
          maxHp: spawn.hp,
          moveSpeed: spawn.moveSpeed,
          damage: spawn.damage,
          isMoving: false,
          targetCol: spawn.col,
          targetRow: spawn.row,
          cooldown: spawn.kind === 'boss' ? 3 : spawn.kind === 'ranged' ? 2 : 0,
          phase: 1,
          alive: true,
          touchCd: 0,
          invulnRemaining: 0,
          patrolSpeed: (_patrolSpeed = spawn.patrolSpeed) != null ? _patrolSpeed : spawn.moveSpeed
        };
      }
      function bfsNextStep(grid, fromC, fromR, toC, toR) {
        if (fromC === toC && fromR === toR) return null;
        var key = function key(c, r) {
          return c + "," + r;
        };
        var prev = new Map();
        var q = [[fromC, fromR]];
        prev.set(key(fromC, fromR), null);
        var dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
        while (q.length) {
          var _ref = q.shift(),
            c = _ref[0],
            r = _ref[1];
          if (c === toC && r === toR) {
            // 回溯第一步
            var cur = key(toC, toR);
            var parent = prev.get(cur);
            if (parent === null || parent === undefined) return null;
            var first = parent;
            while (true) {
              var pp = prev.get(first);
              if (pp === null || pp === undefined) break;
              if (pp === key(fromC, fromR)) break;
              first = pp;
            }
            // parent of target is first step when distance=1; else walk
            var path = [key(toC, toR)];
            var p = prev.get(key(toC, toR));
            while (p && p !== key(fromC, fromR)) {
              path.push(p);
              p = prev.get(p);
            }
            if (p === key(fromC, fromR)) {
              var last = path[path.length - 1];
              var _last$split$map = last.split(',').map(Number),
                _nc = _last$split$map[0],
                _nr = _last$split$map[1];
              return {
                col: _nc,
                row: _nr
              };
            }
            var _split$map = parent.split(',').map(Number),
              nc = _split$map[0],
              nr = _split$map[1];
            return {
              col: nc,
              row: nr
            };
          }
          for (var _iterator = _createForOfIteratorHelperLoose(dirs), _step; !(_step = _iterator()).done;) {
            var _step$value = _step.value,
              dc = _step$value[0],
              dr = _step$value[1];
            var _nc2 = c + dc;
            var _nr2 = r + dr;
            var k = key(_nc2, _nr2);
            if (prev.has(k)) continue;
            var cell = grid.getCell(_nc2, _nr2);
            if (!cell) continue;
            if (cell.type !== CellType.EMPTY && cell.type !== CellType.EXIT) continue;
            if (cell.hasBomb) continue;
            prev.set(k, key(c, r));
            q.push([_nc2, _nr2]);
          }
        }
        return null;
      }
      function manhattan(a, b, c, d) {
        return Math.abs(a - c) + Math.abs(b - d);
      }
      function advanceEnemy(e, dt, grid) {
        if (!e.alive) return e;
        var next = _extends({}, e);
        next.touchCd = Math.max(0, next.touchCd - dt);
        next.invulnRemaining = Math.max(0, next.invulnRemaining - dt);
        next.cooldown = Math.max(0, next.cooldown - dt);
        if (!next.isMoving) return next;
        var cellPx = grid.cellPixelSize;
        var tx = next.targetCol * cellPx + cellPx / 2;
        var ty = next.targetRow * cellPx + cellPx / 2;
        var dx = tx - next.pixelX;
        var dy = ty - next.pixelY;
        var distSq = dx * dx + dy * dy;
        var spd = next.kind === 'chase' && !next.isMoving ? next.patrolSpeed : next.moveSpeed;
        var step = (next.isMoving ? next.moveSpeed : next.patrolSpeed || next.moveSpeed) * cellPx * dt;
        if (distSq < 0.01 || step * step >= distSq) {
          next.pixelX = tx;
          next.pixelY = ty;
          next.col = next.targetCol;
          next.row = next.targetRow;
          next.isMoving = false;
        } else {
          var dist = Math.sqrt(distSq);
          var ratio = step / dist;
          next.pixelX += dx * ratio;
          next.pixelY += dy * ratio;
        }
        return next;
      }
      function tryStartMove(e, grid, col, row) {
        if (!grid.isPassable(col, row)) return e;
        return _extends({}, e, {
          isMoving: true,
          targetCol: col,
          targetRow: row
        });
      }
      function tickEnemies(list, ctx) {
        var contactDamages = [];
        var projectiles = [];
        var enemyBombs = [];
        var nextList = list.map(function (e) {
          return advanceEnemy(e, ctx.dt, ctx.grid);
        });
        for (var i = 0; i < nextList.length; i++) {
          var e = nextList[i];
          if (!e.alive) continue;

          // Boss 阶段切换
          if (e.kind === 'boss' && e.phase === 1 && e.hp <= e.maxHp * 0.5) {
            e = _extends({}, e, {
              phase: 2,
              moveSpeed: e.moveSpeed * 1.25
            });
          }
          var dist = manhattan(e.col, e.row, ctx.playerCol, ctx.playerRow);

          // 决策：仅静止时
          if (!e.isMoving) {
            if (e.kind === 'patrol') {
              var dirs = ctx.rng.shuffle([[0, -1], [0, 1], [-1, 0], [1, 0]]);
              for (var _iterator2 = _createForOfIteratorHelperLoose(dirs), _step2; !(_step2 = _iterator2()).done;) {
                var _step2$value = _step2.value,
                  dc = _step2$value[0],
                  dr = _step2$value[1];
                var nc = e.col + dc;
                var nr = e.row + dr;
                var cell = ctx.grid.getCell(nc, nr);
                if (cell && cell.type === CellType.EMPTY && !cell.hasBomb) {
                  e = tryStartMove(e, ctx.grid, nc, nr);
                  break;
                }
              }
            } else if (e.kind === 'chase') {
              if (dist <= 3) {
                var step = bfsNextStep(ctx.grid, e.col, e.row, ctx.playerCol, ctx.playerRow);
                if (step) e = tryStartMove(e, ctx.grid, step.col, step.row);
              } else {
                var _dirs = ctx.rng.shuffle([[0, -1], [0, 1], [-1, 0], [1, 0]]);
                for (var _iterator3 = _createForOfIteratorHelperLoose(_dirs), _step3; !(_step3 = _iterator3()).done;) {
                  var _step3$value = _step3.value,
                    _dc = _step3$value[0],
                    _dr = _step3$value[1];
                  var _nc3 = e.col + _dc;
                  var _nr3 = e.row + _dr;
                  var _cell = ctx.grid.getCell(_nc3, _nr3);
                  if (_cell && _cell.type === CellType.EMPTY && !_cell.hasBomb) {
                    e = tryStartMove(e, ctx.grid, _nc3, _nr3);
                    break;
                  }
                }
              }
            } else if (e.kind === 'ranged') {
              // 保持距离 2-4，冷却时射击
              if (e.cooldown <= 0 && dist <= 4 && dist >= 1) {
                e = _extends({}, e, {
                  cooldown: 2
                });
                projectiles.push({
                  x: e.pixelX,
                  y: e.pixelY,
                  col: e.col,
                  row: e.row,
                  damage: e.damage,
                  ownerEnemyId: e.id
                });
              }
              // 移动：远离或靠近到 3
              var _dc2 = 0;
              var _dr2 = 0;
              if (dist < 2) {
                _dc2 = Math.sign(e.col - ctx.playerCol);
                _dr2 = Math.sign(e.row - ctx.playerRow);
              } else if (dist > 4) {
                _dc2 = Math.sign(ctx.playerCol - e.col);
                _dr2 = Math.sign(ctx.playerRow - e.row);
              } else {
                // 侧向
                _dc2 = ctx.rng.chance(0.5) ? 1 : -1;
              }
              var _nc4 = e.col + _dc2;
              var _nr4 = e.row + _dr2;
              var _cell2 = ctx.grid.getCell(_nc4, _nr4);
              if (_cell2 && _cell2.type === CellType.EMPTY && !_cell2.hasBomb) {
                e = tryStartMove(e, ctx.grid, _nc4, _nr4);
              }
            } else if (e.kind === 'boss') {
              var interval = e.phase === 1 ? 3 : 2;
              if (e.cooldown <= 0) {
                e = _extends({}, e, {
                  cooldown: interval
                });
                // 周围随机空地放弹
                var candidates = [];
                for (var _dr3 = -1; _dr3 <= 1; _dr3++) {
                  for (var _dc3 = -1; _dc3 <= 1; _dc3++) {
                    if (_dc3 === 0 && _dr3 === 0) continue;
                    var _nc5 = e.col + _dc3;
                    var _nr5 = e.row + _dr3;
                    var _cell3 = ctx.grid.getCell(_nc5, _nr5);
                    if (_cell3 && _cell3.type === CellType.EMPTY && !_cell3.hasBomb) {
                      candidates.push({
                        col: _nc5,
                        row: _nr5
                      });
                    }
                  }
                }
                if (candidates.length) {
                  var p = ctx.rng.pick(candidates);
                  enemyBombs.push({
                    col: p.col,
                    row: p.row,
                    damage: e.damage,
                    range: 1
                  });
                }
              }
              var _step4 = bfsNextStep(ctx.grid, e.col, e.row, ctx.playerCol, ctx.playerRow);
              if (_step4) e = tryStartMove(e, ctx.grid, _step4.col, _step4.row);
            }
          }

          // 接触伤害（同一格）
          if (e.alive && e.col === ctx.playerCol && e.row === ctx.playerRow && e.touchCd <= 0) {
            e = _extends({}, e, {
              touchCd: 0.8
            });
            contactDamages.push({
              enemyId: e.id,
              damage: e.damage,
              col: e.col,
              row: e.row
            });
          }
          nextList[i] = e;
        }
        return {
          enemies: nextList,
          contactDamages: contactDamages,
          projectiles: projectiles,
          enemyBombs: enemyBombs
        };
      }
      function applyDamageToEnemy(e, amount, now) {
        if (!e.alive) return e;
        // Q-EN-03：Boss P2 受击无敌 0.5s
        if (e.kind === 'boss' && e.phase === 2 && e.invulnRemaining > 0) return e;
        var hp = e.hp - amount;
        var next = _extends({}, e, {
          hp: Math.max(0, hp),
          alive: hp > 0
        });
        if (e.kind === 'boss' && e.phase === 2 && next.alive) {
          next.invulnRemaining = 0.5;
        }
        return next;
      }

      /** 简单击退：向远离玩家方向一格 */
      function knockbackEnemy(e, fromCol, fromRow, grid) {
        if (!e.alive) return e;
        var dc = Math.sign(e.col - fromCol);
        var dr = Math.sign(e.row - fromRow);
        var nc = e.col + (dc || (grid.isPassable(e.col + 1, e.row) ? 1 : -1));
        var nr = e.row + (dr || 0);
        if (grid.isPassable(nc, nr)) {
          return _extends({}, e, {
            col: nc,
            row: nr,
            pixelX: nc * grid.cellPixelSize + grid.cellPixelSize / 2,
            pixelY: nr * grid.cellPixelSize + grid.cellPixelSize / 2,
            isMoving: false
          });
        }
        return e;
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/event-constants.ts", ['cc'], function (exports) {
  var cclegacy;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      cclegacy._RF.push({}, "a0b0cDQAAEAAAAAAAAAAAAB", "event-constants", undefined);
      /**
       * event-constants.ts — 全局事件名定义
       *
       * 规则 (项目工程规范 §3.3):
       * - 事件名用 `模块名:动作` 格式
       * - 全部事件在此集中导出,禁止业务代码使用魔法字符串
       * - 任何新事件先在这里定义,再被 emit/on
       *
       * v0.2 当前已用事件 (其余留给 v0.3+):
       * - 输入方向变化 (InputManager → PlayerController)
       * - 玩家到达新格子 (PlayerController → 敌人AI/UI,v0.2 无听众)
       */

      // ==================== 输入系统 ====================
      /** 输入方向变化 (参数: Direction 枚举值) */
      var EVT_INPUT_DIRECTION_CHANGED = exports('EVT_INPUT_DIRECTION_CHANGED', 'input:direction_changed');

      // ==================== 玩家 ====================
      /** 玩家到达新格子 (参数: { col, row }) */
      var EVT_PLAYER_GRID_CHANGED = exports('EVT_PLAYER_GRID_CHANGED', 'player:grid_changed');
      /** 玩家受击 (参数: { damage, currentHp }) */
      var EVT_PLAYER_DAMAGED = exports('EVT_PLAYER_DAMAGED', 'player:damaged');
      /** 玩家死亡 (参数: { finalCol, finalRow }) */
      var EVT_PLAYER_DIED = exports('EVT_PLAYER_DIED', 'player:died');

      // ==================== 网格 ====================
      /** 可破坏格被摧毁 (参数: { col, row, droppedKind, droppedItemId? }) — 墙被炸毁即发,不管是否掉落 */
      var EVT_GRID_CELL_DESTROYED = exports('EVT_GRID_CELL_DESTROYED', 'grid:cell_destroyed');
      /** 道具被掉落到格子上 (参数: { col, row, kind, itemId? }) — 仅当 drop-table 命中掉落时发; kind: 'item' | 'coin' */
      var EVT_GRID_ITEM_DROPPED = exports('EVT_GRID_ITEM_DROPPED', 'grid:item_dropped');
      /** 出口出现 (参数: { col, row }) */
      var EVT_GRID_EXIT_APPEARED = exports('EVT_GRID_EXIT_APPEARED', 'grid:exit_appeared');

      // ==================== 炸弹 ====================
      /** 炸弹已放置 (参数: { col, row, owner }) */
      var EVT_BOMB_PLACED = exports('EVT_BOMB_PLACED', 'bomb:placed');
      /** 炸弹爆炸 (参数: { col, row, range, damagedCells }) */
      var EVT_BOMB_EXPLODED = exports('EVT_BOMB_EXPLODED', 'bomb:exploded');
      /** 连锁引爆触发 (参数: { sourceCol, sourceRow, targetBomb }) */
      var EVT_BOMB_CHAIN_TRIGGERED = exports('EVT_BOMB_CHAIN_TRIGGERED', 'bomb:chain_triggered');

      // ==================== 敌人 ====================
      /** 敌人被击杀 (参数: { enemyId }) */
      var EVT_ENEMY_KILLED = exports('EVT_ENEMY_KILLED', 'enemy:killed');

      // ==================== v1.0 流程 ====================
      var EVT_FLOW_STATE_CHANGED = exports('EVT_FLOW_STATE_CHANGED', 'flow:state_changed');
      var EVT_RUN_SETTLED = exports('EVT_RUN_SETTLED', 'flow:run_settled');
      var EVT_SKILL_CHOICES = exports('EVT_SKILL_CHOICES', 'flow:skill_choices');
      var EVT_META_CHANGED = exports('EVT_META_CHANGED', 'meta:changed');

      /** 所有事件名常量数组 (供类型检查 / 调试遍历) */
      var ALL_EVENTS = exports('ALL_EVENTS', [EVT_INPUT_DIRECTION_CHANGED, EVT_PLAYER_GRID_CHANGED, EVT_PLAYER_DAMAGED, EVT_PLAYER_DIED, EVT_GRID_CELL_DESTROYED, EVT_GRID_ITEM_DROPPED, EVT_GRID_EXIT_APPEARED, EVT_BOMB_PLACED, EVT_BOMB_EXPLODED, EVT_BOMB_CHAIN_TRIGGERED, EVT_ENEMY_KILLED, EVT_FLOW_STATE_CHANGED, EVT_RUN_SETTLED, EVT_SKILL_CHOICES, EVT_META_CHANGED]);

      /** 事件名联合类型 (编译期检查) */
      /**
       * 事件回调签名约定:
       * - emit('player:grid_changed', { col, row })
       * - on('player:grid_changed', (payload) => { ... }, target)
       * - 事件 payload 接口在各 emitter 文件就近定义 (本文件只管事件名)
       */
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/ExplosionEffect.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc'], function (exports) {
  var _inheritsLoose, _createForOfIteratorHelperLoose, cclegacy, _decorator, Color, Node, UITransform, Graphics, UIOpacity, Component;
  return {
    setters: [function (module) {
      _inheritsLoose = module.inheritsLoose;
      _createForOfIteratorHelperLoose = module.createForOfIteratorHelperLoose;
    }, function (module) {
      cclegacy = module.cclegacy;
      _decorator = module._decorator;
      Color = module.Color;
      Node = module.Node;
      UITransform = module.UITransform;
      Graphics = module.Graphics;
      UIOpacity = module.UIOpacity;
      Component = module.Component;
    }],
    execute: function () {
      var _dec, _class;
      cclegacy._RF.push({}, "c8c46FQ5OxNbrsAhJph77Pt", "ExplosionEffect", undefined);
      var ccclass = _decorator.ccclass;

      // ==================== 视觉常量 ====================
      /** 特效总寿命 (秒) — §2.3 步骤 4 */
      var EFFECT_DURATION_S = 0.4; // 19号手感
      /** 闪烁基线不透明度 (0-255) */
      var FLICKER_BASE = 230;
      /** 闪烁振幅 (±) — 让火焰在 ~180-255 间跳变 */
      var FLICKER_AMPLITUDE = 50;
      /** 闪烁频率 (Hz) — 0.3 秒内跳 ~6 次 */
      var FLICKER_FREQ_HZ = 20;
      /** 红色火焰色 */
      var COLOR_FLAME = new Color(255, 60, 60, 255);
      /** 深红描边色 */
      var COLOR_FLAME_STROKE = new Color(120, 20, 20, 255);
      /**
       * 火焰特效组件 (cc.Component)
       *
       * 用法:
       * ```ts
       * // 监听 bomb:exploded 事件后,GameScene 调用
       * const ex = ev.damagedCells; // 范围格列表
       * ExplosionEffect.spawn(this._gridRoot!, this._grid, ex.map(c => ({col: c.col, row: c.row})));
       * ```
       */
      var ExplosionEffect = exports('ExplosionEffect', (_dec = ccclass('ExplosionEffect'), _dec(_class = /*#__PURE__*/function (_Component) {
        _inheritsLoose(ExplosionEffect, _Component);
        function ExplosionEffect() {
          var _this;
          for (var _len = arguments.length, args = new Array(_len), _key = 0; _key < _len; _key++) {
            args[_key] = arguments[_key];
          }
          _this = _Component.call.apply(_Component, [this].concat(args)) || this;
          _this._lifetime = 0;
          _this._flameNodes = [];
          _this._flameOpacities = [];
          _this._destroyTimer = null;
          return _this;
        }
        /**
         * 工厂方法: 在爆炸范围每个格子上画一个火焰方块,附加到 parent 节点下
         *
         * @param parent 父节点 (推荐 GridRoot,坐标系与格子一致)
         * @param grid 网格系统 (取 cellPixelSize)
         * @param cells 爆炸范围内所有格子 (来自 BombTickResult.explosions[].damagedCells)
         * @returns ExplosionEffect 组件实例 (caller 一般不用持有,组件自销)
         */
        ExplosionEffect.spawn = function spawn(parent, grid, cells) {
          var fxNode = new Node("ExplosionEffect_" + Date.now() + "_" + Math.floor(Math.random() * 1000));
          parent.addChild(fxNode);
          var fx = fxNode.addComponent(ExplosionEffect);
          fx._initFlames(grid, cells);
          // 兜底销毁: 真实定时器, 即使引擎逐帧 dt 异常(空闲帧 dt<=0 / 模拟器不推进)也能按时销毁, 避免特效卡死在屏幕
          fx._destroyTimer = setTimeout(function () {
            if (fx.node && fx.node.isValid) fx.node.destroy();
          }, EFFECT_DURATION_S * 1000);
          return fx;
        };
        var _proto = ExplosionEffect.prototype;
        _proto._initFlames = function _initFlames(grid, cells) {
          // ⚠️ BugFix v0.3: parent 是 GridRoot (锚点 0.5,0.5),子节点需扣掉 GRID_HALF 才能与 tile 坐标系对齐
          // (参 _createOneTileNode: setPosition(c * cellPixelSize - GRID_HALF, r * cellPixelSize - GRID_HALF))
          var half = grid.width * grid.cellPixelSize / 2;
          for (var _iterator = _createForOfIteratorHelperLoose(cells), _step; !(_step = _iterator()).done;) {
            var _step$value = _step.value,
              col = _step$value.col,
              row = _step$value.row;
            var flame = new Node("Flame_" + col + "_" + row);
            var t = flame.addComponent(UITransform);
            t.setContentSize(grid.cellPixelSize, grid.cellPixelSize);
            t.setAnchorPoint(0, 0);
            // 格子左上角在 grid 局部坐标 = (col * cellPixelSize - GRID_HALF, row * cellPixelSize - GRID_HALF)
            flame.setPosition(col * grid.cellPixelSize - half, row * grid.cellPixelSize - half, 0);
            var g = flame.addComponent(Graphics);
            g.fillColor = COLOR_FLAME;
            g.rect(0, 0, grid.cellPixelSize, grid.cellPixelSize);
            g.fill();
            g.strokeColor = COLOR_FLAME_STROKE;
            g.lineWidth = 1;
            g.rect(0, 0, grid.cellPixelSize, grid.cellPixelSize);
            g.stroke();
            this.node.addChild(flame);
            this._flameNodes.push(flame);
            // 闪烁渐隐通过 UIOpacity 组件 — Cocos 3.x 的 Node 没有 opacity 属性
            // 必须先 addComponent(UIOpacity) 才能 getComponent 取到
            var uiOpacity = flame.addComponent(UIOpacity);
            this._flameOpacities.push(uiOpacity);
          }
        };
        _proto.update = function update(dt) {
          if (!Number.isFinite(dt)) return;
          // 与 GameScene 保持一致: wechatgame 下 dt 可能为毫秒,按秒归一化。
          // 额外上限 0.05s: 若单帧 dt 异常大(如模拟器卡顿/只在交互时推进), 防止 0.3s 火焰被一帧跳过。
          // 注意: 不拦截 dt<=0, 否则空闲帧 dt=0 会让 lifetime 永远不前进 → 特效卡死在屏幕(用户实测"始终显示")。负值/0 仅本帧不推进。
          var raw = dt > 10 ? dt * 0.001 : dt;
          var dtSec = Math.max(0, Math.min(raw, 0.05));
          this._lifetime += dtSec;
          var t = this._lifetime / EFFECT_DURATION_S; // 0 → 1
          if (t >= 1) {
            this.node.destroy();
            return;
          }

          // 闪烁: sin 波 ±FLICKER_AMPLITUDE
          var flicker = FLICKER_BASE + FLICKER_AMPLITUDE * Math.sin(t * Math.PI * 2 * FLICKER_FREQ_HZ);
          // 渐隐: 最后 50% 时间线性衰减
          var fade = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.5;
          var opacity = Math.max(0, Math.min(255, Math.round(flicker * fade)));
          for (var i = 0; i < this._flameOpacities.length; i++) {
            this._flameOpacities[i].opacity = opacity;
          }
        }

        /** 立即销毁 (caller 主动取消时用) */;
        _proto.destroyNow = function destroyNow() {
          if (this._destroyTimer !== null) {
            clearTimeout(this._destroyTimer);
            this._destroyTimer = null;
          }
          this.node.destroy();
        };
        return ExplosionEffect;
      }(Component)) || _class));
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/FlowUI.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc'], function (exports) {
  var _createClass, cclegacy, _decorator, Color, Graphics, Node, UITransform, Label;
  return {
    setters: [function (module) {
      _createClass = module.createClass;
    }, function (module) {
      cclegacy = module.cclegacy;
      _decorator = module._decorator;
      Color = module.Color;
      Graphics = module.Graphics;
      Node = module.Node;
      UITransform = module.UITransform;
      Label = module.Label;
    }],
    execute: function () {
      cclegacy._RF.push({}, "bd48aWXoGlDfpfTfN9tt4tg", "FlowUI", undefined);
      var ccclass = _decorator.ccclass;
      var PANEL_BG = new Color(255, 248, 231, 240);
      var BTN_PRIMARY = new Color(255, 107, 157, 255);
      var BTN_OK = new Color(107, 203, 119, 255);
      var BTN_WARN = new Color(243, 156, 18, 255);
      var BTN_DIM = new Color(200, 170, 180, 255);
      var TEXT = new Color(93, 58, 26, 255);
      var TEXT_DIM = new Color(100, 80, 70, 255);
      var FlowUI = exports('FlowUI', /*#__PURE__*/function () {
        function FlowUI(parent, viewW, viewH, cb) {
          this._root = null;
          this._mode = 'hidden';
          this._hotspots = [];
          this._payloadSkill = [];
          this._payloadSettle = null;
          this._payloadMeta = [];
          this._payloadCoins = 0;
          this._payloadMessage = '';
          this.parent = parent;
          this.viewW = viewW;
          this.viewH = viewH;
          this.cb = cb;
          this._root = new Node('FlowUI');
          var t = this._root.addComponent(UITransform);
          t.setContentSize(viewW, viewH);
          t.setAnchorPoint(0.5, 0.5);
          this._root.setPosition(0, 0, 1000);
          this.parent.addChild(this._root);
          // zIndexFix: 浮层始终在战斗 HUD 之上
          this._root.setSiblingIndex(9999);
        }
        var _proto = FlowUI.prototype;
        _proto.showMenu = function showMenu(coins) {
          this._payloadCoins = coins;
          this._mode = 'menu';
          this._render();
        };
        _proto.showSkillPick = function showSkillPick(choices) {
          this._payloadSkill = choices;
          this._mode = 'skill';
          this._render();
          console.log("[FlowUI] showSkillPick n=" + choices.length);
        };
        _proto.showSettlement = function showSettlement(v) {
          this._payloadSettle = v;
          this._mode = 'settle';
          this._render();
          console.log("[FlowUI] showSettlement coins=" + v.coins + " mode=" + this._mode);
        };
        _proto.showMeta = function showMeta(offers, coins) {
          this._payloadMeta = offers;
          this._payloadCoins = coins;
          this._mode = 'meta';
          this._render();
          console.log("[FlowUI] showMeta coins=" + coins + " n=" + offers.length);
        };
        _proto.showMessage = function showMessage(text) {
          this._payloadMessage = text;
          this._mode = 'message';
          this._render();
        };
        _proto.hide = function hide() {
          this._mode = 'hidden';
          this._render();
        }

        /** 命中测试：在 UI 模式下拦截战斗输入 */;
        _proto.isBlockingBattleInput = function isBlockingBattleInput() {
          return this._mode !== 'hidden';
        };
        _proto._clear = function _clear() {
          this._hotspots = [];
          if (this._root === null) return;
          this._root.removeAllChildren();
          var g = this._root.getComponent(Graphics);
          if (g) g.clear();
        };
        _proto._render = function _render() {
          if (this._root === null) return;
          // 战斗节点（Grid/HUD/Tutorial 等）在开局后追加，会盖住早期创建的 FlowUI；
          // 每次重绘都把自己抬到 Canvas 最上层。
          try {
            var p = this._root.parent;
            if (p) this._root.setSiblingIndex(Math.max(0, p.children.length - 1));
          } catch (_unused) {/* ignore */}
          this._clear();
          if (this._mode === 'hidden') return;

          // 背景遮罩
          var bg = new Node('FlowBG');
          var bt = bg.addComponent(UITransform);
          bt.setContentSize(this.viewW, this.viewH);
          bt.setAnchorPoint(0.5, 0.5);
          var bgg = bg.addComponent(Graphics);
          bgg.fillColor = PANEL_BG;
          bgg.rect(-this.viewW / 2, -this.viewH / 2, this.viewW, this.viewH);
          bgg.fill();
          this._root.addChild(bg);
          if (this._mode === 'menu') this._renderMenu();else if (this._mode === 'skill') this._renderSkill();else if (this._mode === 'settle') this._renderSettle();else if (this._mode === 'meta') this._renderMeta();else if (this._mode === 'message') this._renderMessage();
        };
        _proto._addLabel = function _addLabel(parent, text, y, size, color) {
          if (size === void 0) {
            size = 24;
          }
          if (color === void 0) {
            color = TEXT;
          }
          var n = new Node("L_" + text.slice(0, 8));
          var t = n.addComponent(UITransform);
          t.setContentSize(this.viewW * 0.8, size + 8);
          t.setAnchorPoint(0.5, 0.5);
          n.setPosition(0, y, 0);
          var label = n.addComponent(Label);
          label.string = text;
          label.fontSize = size;
          label.lineHeight = size + 4;
          label.color = color;
          label.horizontalAlign = Label.HorizontalAlign.CENTER;
          label.verticalAlign = Label.VerticalAlign.CENTER;
          label.overflow = Label.Overflow.NONE;
          parent.addChild(n);
          return label;
        };
        _proto._addButton = function _addButton(parent, id, text, y, w, h, color) {
          var _this = this;
          if (w === void 0) {
            w = 280;
          }
          if (h === void 0) {
            h = 64;
          }
          if (color === void 0) {
            color = BTN_PRIMARY;
          }
          var n = new Node("Btn_" + id);
          var t = n.addComponent(UITransform);
          t.setContentSize(w, h);
          t.setAnchorPoint(0.5, 0.5);
          n.setPosition(0, y, 0);
          var g = n.addComponent(Graphics);
          g.fillColor = color;
          g.rect(-w / 2, -h / 2, w, h);
          g.fill();
          g.strokeColor = TEXT_DIM;
          g.lineWidth = 2;
          g.rect(-w / 2, -h / 2, w, h);
          g.stroke();
          var ln = new Node('T');
          var lt = ln.addComponent(UITransform);
          lt.setContentSize(w, h);
          lt.setAnchorPoint(0.5, 0.5);
          var label = ln.addComponent(Label);
          label.string = text;
          label.fontSize = 22;
          label.color = TEXT;
          label.horizontalAlign = Label.HorizontalAlign.CENTER;
          label.verticalAlign = Label.VerticalAlign.CENTER;
          n.addChild(ln);
          parent.addChild(n);
          var fire = function fire() {
            return _this._onHotspot(id);
          };
          n.on(Node.EventType.TOUCH_END, fire, this);
          n.on(Node.EventType.TOUCH_START, fire, this);
          n.on(Node.EventType.MOUSE_UP, fire, this);
          // 子 Label 会挡 hit-test，事件不一定冒泡到父节点 → 子节点也绑定
          n.children.forEach(function (ch) {
            var _ch$children;
            ch.on(Node.EventType.TOUCH_END, fire, _this);
            (_ch$children = ch.children) == null || _ch$children.forEach(function (gch) {
              return gch.on(Node.EventType.TOUCH_END, fire, _this);
            });
          });
          this._hotspots.push({
            node: n,
            id: id
          });
        };
        _proto._renderMenu = function _renderMenu() {
          var root = this._root;
          var titleBg = new Node('TitleBg');
          var tt = titleBg.addComponent(UITransform);
          tt.setContentSize(420, 90);
          tt.setAnchorPoint(0.5, 0.5);
          titleBg.setPosition(0, 220, 0);
          var tg = titleBg.addComponent(Graphics);
          tg.fillColor = new Color(255, 107, 157, 255);
          tg.roundRect(-210, -45, 420, 90, 28);
          tg.fill();
          tg.strokeColor = new Color(93, 58, 26, 255);
          tg.lineWidth = 4;
          tg.roundRect(-210, -45, 420, 90, 28);
          tg.stroke();
          root.addChild(titleBg);
          var title = new Node('Title');
          var t2 = title.addComponent(UITransform);
          t2.setContentSize(420, 90);
          t2.setAnchorPoint(0.5, 0.5);
          title.setPosition(0, 220, 1);
          var lab = title.addComponent(Label);
          lab.string = '泡泡糖王国';
          lab.fontSize = 40;
          lab.color = new Color(255, 248, 231, 255);
          lab.isBold = true;
          lab.horizontalAlign = Label.HorizontalAlign.CENTER;
          lab.verticalAlign = Label.VerticalAlign.CENTER;
          root.addChild(title);
          title.active = true;
          this._addLabel(root, '炸弹人 × 闯关拿技能', 160, 20, TEXT_DIM);
          this._addLabel(root, "\u91D1\u5E01\uFF1A" + this._payloadCoins, 90, 26);
          this._addButton(root, 'start', '开始游戏', 10, 360, 88, BTN_PRIMARY);
          this._addButton(root, 'meta', '局外成长', -90, 300, 64, BTN_OK);
          this._addLabel(root, '滑动移动 · 右下角放炸弹', -180, 18, TEXT_DIM);
        };
        _proto._renderSkill = function _renderSkill() {
          var _this2 = this;
          var root = this._root;
          this._addLabel(root, '选择一项技能', 240, 30);
          if (this._payloadSkill.length === 0) {
            this._addLabel(root, '技能已全部满级，进入下一层', 80, 22, TEXT_DIM);
            this._addButton(root, 'skill_skip', '继续', -40, 280, 64, BTN_PRIMARY);
            return;
          }
          var startY = 140;
          this._payloadSkill.forEach(function (s, i) {
            var y = startY - i * 100;
            _this2._addLabel(root, s.name + "\uFF08" + s.rarity + "\uFF09", y, 24);
            _this2._addLabel(root, s.desc, y - 28, 18, TEXT_DIM);
            _this2._addButton(root, "skill_" + s.id, '选择', y - 58, 200, 48, BTN_OK);
          });
        };
        _proto._renderSettle = function _renderSettle() {
          var _this3 = this;
          var root = this._root;
          // 全屏遮罩也可确认（防热区偏移）
          var mask = new Node('SettleMask');
          var mt = mask.addComponent(UITransform);
          mt.setContentSize(this.viewW, this.viewH);
          mt.setAnchorPoint(0.5, 0.5);
          var mg = mask.addComponent(Graphics);
          mg.fillColor = new Color(40, 30, 40, 80);
          mg.rect(-this.viewW / 2, -this.viewH / 2, this.viewW, this.viewH);
          mg.fill();
          root.addChild(mask);
          mask.on(Node.EventType.TOUCH_END, function () {
            return _this3.cb.onSettleConfirm();
          }, this);
          mask.on(Node.EventType.TOUCH_START, function () {
            return _this3.cb.onSettleConfirm();
          }, this);
          mask.on(Node.EventType.MOUSE_UP, function () {
            return _this3.cb.onSettleConfirm();
          }, this);
          var s = this._payloadSettle;
          if (!s) return;
          this._addLabel(root, s.cleared ? '通关结算' : '本局结束', 220, 32);
          this._addLabel(root, "\u5C42\u6570\u5956\u52B1 +" + s.layerCoins, 150, 22);
          this._addLabel(root, "\u51FB\u6740\u5956\u52B1 +" + s.killCoins, 110, 22);
          this._addLabel(root, "Boss \u5956\u52B1 +" + s.bossCoins, 70, 22);
          this._addLabel(root, "\u5269\u4F59\u751F\u547D +" + s.hpCoins, 30, 22);
          this._addLabel(root, "\u672C\u5C40\u5171\u83B7\u5F97 " + s.coins + " \u91D1\u5E01", -20, 26);
          this._addButton(root, 'settle_ok', '确认并进入成长', -40, 520, 100, BTN_OK);
          this._addButton(root, 'settle_ok2', '进入成长', -140, 400, 72, BTN_PRIMARY);
        };
        _proto._renderMeta = function _renderMeta() {
          var _this4 = this;
          var root = this._root;
          this._addLabel(root, '局外成长', 240, 32);
          this._addLabel(root, "\u91D1\u5E01\uFF1A" + this._payloadCoins, 200, 24);
          var startY = 140;
          this._payloadMeta.forEach(function (o, i) {
            var y = startY - i * 72;
            var title = o.name + " Lv" + o.level + "/" + o.maxLevel;
            var cost = o.level >= o.maxLevel ? '已满级' : "\u82B1\u8D39 " + o.cost;
            _this4._addLabel(root, title + "  " + cost, y, 20);
            if (o.level < o.maxLevel) {
              _this4._addButton(root, "buy_" + o.id, o.affordable ? '升级' : '金币不足', y - 30, 180, 44, o.affordable ? BTN_OK : BTN_DIM);
            }
          });
          this._addButton(root, 'meta_back', '返回主菜单', -this.viewH / 2 + 120, 280, 64, BTN_WARN);
        };
        _proto._renderMessage = function _renderMessage() {
          var root = this._root;
          this._addLabel(root, '提示', 120, 28);
          this._addLabel(root, this._payloadMessage, 40, 22);
          this._addButton(root, 'msg_ok', '知道了', -40, 240, 64, BTN_PRIMARY);
        };
        _proto._onHotspot = function _onHotspot(id) {
          console.log("[FlowUI] click " + id + " mode=" + this._mode);
          if (id === 'start') this.cb.onStartRun();else if (id === 'meta') this.cb.onOpenMeta();else if (id === 'settle_ok' || id === 'settle_ok2') this.cb.onSettleConfirm();else if (id === 'meta_back') this.cb.onMetaBack();else if (id === 'msg_ok') this.cb.onMessageOk();else if (id === 'skill_skip') this.cb.onPickSkill('');else if (id.startsWith('skill_')) this.cb.onPickSkill(id.slice('skill_'.length));else if (id.startsWith('buy_')) this.cb.onBuyUpgrade(id.slice('buy_'.length));
        };
        _proto.destroy = function destroy() {
          if (this._root) {
            this._root.destroy();
            this._root = null;
          }
        };
        _createClass(FlowUI, [{
          key: "mode",
          get: function get() {
            return this._mode;
          }
        }]);
        return FlowUI;
      }());
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/GameDirector.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './LevelGenerator.ts', './RunController.ts', './SaveSystem.ts', './Analytics.ts', './AudioManager.ts', './PlatformAdapter.ts', './wx-bridge.ts', './SkillSystem.ts', './MetaProgression.ts', './Rng.ts', './FlowUI.ts'], function (exports) {
  var _extends, _createClass, cclegacy, RunController, SaveSystem, MemoryStorage, Analytics, AudioManager, NullAudioPlayer, createPlatformAdapter, getSafeInsets, computeSkillEffects, rollSkillChoices, findSkillDef, applySkillChoice, listUpgradeOffers, resolveRunConfigs, upgradeCost, applyUpgrade, defaultMetaConfig, Rng, FlowUI;
  return {
    setters: [function (module) {
      _extends = module.extends;
      _createClass = module.createClass;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      exports('applyLevelToGrid', module.applyLevelToGrid);
    }, function (module) {
      RunController = module.RunController;
    }, function (module) {
      SaveSystem = module.SaveSystem;
      MemoryStorage = module.MemoryStorage;
    }, function (module) {
      Analytics = module.Analytics;
    }, function (module) {
      AudioManager = module.AudioManager;
      NullAudioPlayer = module.NullAudioPlayer;
    }, function (module) {
      createPlatformAdapter = module.createPlatformAdapter;
    }, function (module) {
      getSafeInsets = module.getSafeInsets;
    }, function (module) {
      computeSkillEffects = module.computeSkillEffects;
      rollSkillChoices = module.rollSkillChoices;
      findSkillDef = module.findSkillDef;
      applySkillChoice = module.applySkillChoice;
    }, function (module) {
      listUpgradeOffers = module.listUpgradeOffers;
      resolveRunConfigs = module.resolveRunConfigs;
      upgradeCost = module.upgradeCost;
      applyUpgrade = module.applyUpgrade;
      defaultMetaConfig = module.defaultMetaConfig;
    }, function (module) {
      Rng = module.Rng;
    }, function (module) {
      FlowUI = module.FlowUI;
    }],
    execute: function () {
      exports('loadLevelConfigFromJson', loadLevelConfigFromJson);
      cclegacy._RF.push({}, "d9b71VOGfNGFp3V61C8TjYy", "GameDirector", undefined);
      var DEFAULT_LEVEL_CONFIG = exports('DEFAULT_LEVEL_CONFIG', {
        startCol: 3,
        startRow: 9,
        enemyBase: {
          patrol: {
            hp: 1,
            speed: 2,
            damage: 1
          },
          chase: {
            hp: 2,
            speed: 2.5,
            damage: 1
          },
          ranged: {
            hp: 1,
            speed: 1.5,
            damage: 1
          },
          boss: {
            hp: 8,
            speed: 2,
            damage: 2
          }
        },
        // 18号§3：面积×1.71 后敌人数上浮，L1 仍 1 敌教学
        layers: [{
          layerIndex: 0,
          wallDensity: 0.25,
          breakableCount: 14,
          enemies: [{
            kind: 'patrol',
            count: 1
          }],
          hpMult: 1,
          speedMult: 0,
          damage: 1,
          isBossLayer: false
        }, {
          layerIndex: 1,
          wallDensity: 0.3,
          breakableCount: 18,
          enemies: [{
            kind: 'patrol',
            count: 3
          }],
          hpMult: 1,
          speedMult: 1,
          damage: 1,
          isBossLayer: false
        }, {
          layerIndex: 2,
          wallDensity: 0.35,
          breakableCount: 20,
          enemies: [{
            kind: 'patrol',
            count: 3
          }, {
            kind: 'chase',
            count: 2
          }],
          hpMult: 1.2,
          speedMult: 1,
          damage: 1,
          isBossLayer: false
        }, {
          layerIndex: 3,
          wallDensity: 0.38,
          breakableCount: 22,
          enemies: [{
            kind: 'patrol',
            count: 3
          }, {
            kind: 'chase',
            count: 2
          }, {
            kind: 'ranged',
            count: 1
          }],
          hpMult: 1.5,
          speedMult: 1.2,
          damage: 1,
          isBossLayer: false
        }, {
          layerIndex: 4,
          wallDensity: 0.4,
          breakableCount: 24,
          enemies: [{
            kind: 'patrol',
            count: 3
          }, {
            kind: 'chase',
            count: 2
          }, {
            kind: 'ranged',
            count: 2
          }],
          hpMult: 1.8,
          speedMult: 1.3,
          damage: 1,
          isBossLayer: false
        }, {
          layerIndex: 5,
          wallDensity: 0.3,
          breakableCount: 12,
          enemies: [{
            kind: 'boss',
            count: 1
          }, {
            kind: 'patrol',
            count: 2
          }],
          hpMult: 1,
          speedMult: 1,
          damage: 2,
          isBossLayer: true
        }]
      });
      var DEFAULT_ECONOMY = exports('DEFAULT_ECONOMY', {
        coinPerLayer: 10,
        coinPerKill: 3,
        bossBonus: 50,
        coinPerHpLeft: 5,
        dropRateByLayer: [0.3, 0.25, 0.22, 0.2, 0.18, 0]
      });
      var GameDirector = exports('GameDirector', /*#__PURE__*/function () {
        function GameDirector(host, viewW, viewH, parentNode) {
          var _this = this;
          this.analytics = new Analytics();
          this.platform = void 0;
          this.audio = void 0;
          this.saveSystem = void 0;
          this.runController = void 0;
          this._save = void 0;
          this._ui = null;
          this._host = void 0;
          this._levelConfig = void 0;
          this._metaCfg = defaultMetaConfig();
          this._economy = {
            coinPerLayer: 10,
            coinPerKill: 3,
            bossBonus: 50,
            coinPerHpLeft: 5,
            dropRateByLayer: [0.3, 0.25, 0.22, 0.2, 0.18, 0]
          };
          this._lastSettleApplied = false;
          this._host = host;
          this._levelConfig = DEFAULT_LEVEL_CONFIG;
          // 配置文件优先（若 resources 加载成功由场景注入）；此处同步 L0 教学速
          this._levelConfig.layers[0] = _extends({}, this._levelConfig.layers[0], {
            speedMult: 0
          });
          this.platform = createPlatformAdapter('browser');
          var storage = typeof localStorage !== 'undefined' ? localStorage : new MemoryStorage();
          this.saveSystem = new SaveSystem(storage);
          var loaded = this.saveSystem.load();
          this._save = loaded.data;
          if (!loaded.ok) {
            console.warn('[Director] save corrupt, recovered shell', loaded.reason, loaded.warnings);
          }
          this.audio = new AudioManager(new NullAudioPlayer());
          this.audio.loadSettings(this._save.settings);
          this.runController = new RunController({
            levelConfig: this._levelConfig,
            economy: DEFAULT_ECONOMY,
            analytics: this.analytics
          });
          this._ui = new FlowUI(parentNode, viewW, viewH, {
            onStartRun: function onStartRun() {
              return _this.startNewRun();
            },
            onOpenMeta: function onOpenMeta() {
              return _this.openMeta();
            },
            onPickSkill: function onPickSkill(id) {
              return _this.pickSkill(id);
            },
            onSettleConfirm: function onSettleConfirm() {
              return _this.confirmSettle();
            },
            onBuyUpgrade: function onBuyUpgrade(id) {
              return _this.buyUpgrade(id);
            },
            onMetaBack: function onMetaBack() {
              return _this.backToMenu();
            },
            onRestart: function onRestart() {
              return _this.startNewRun();
            },
            onMessageOk: function onMessageOk() {
              return _this.showMenu();
            }
          });
        }
        var _proto = GameDirector.prototype;
        _proto.boot = function boot() {
          this.runController.boot();
          void this.audio.play('bgm_menu', 0);
          this.showMenu();
        };
        _proto.showMenu = function showMenu() {
          var _this$_ui;
          (_this$_ui = this._ui) == null || _this$_ui.showMenu(this._save.coins);
        };
        _proto.openMeta = function openMeta() {
          var _this$_ui2;
          var offers = listUpgradeOffers(this._save.meta, this._save.coins, this._metaCfg);
          (_this$_ui2 = this._ui) == null || _this$_ui2.showMeta(offers, this._save.coins);
        };
        _proto.backToMenu = function backToMenu() {
          this.runController.backToMenu();
          this._host.onRunEnded();
          void this.audio.play('bgm_menu', performance.now() / 1000);
          this.showMenu();
        }

        /** e2e：固定 seed 开局（?seed= 或显式传入） */;
        _proto.startRunWithSeed = function startRunWithSeed(seed) {
          return this._startRun(seed);
        };
        _proto.startNewRun = function startNewRun() {
          var seed = new Rng(String(Date.now()))["int"](1, 1e9);
          try {
            var _globalThis$location$, _globalThis$location;
            var m = /[?&]seed=([^&]+)/.exec((_globalThis$location$ = (_globalThis$location = globalThis.location) == null ? void 0 : _globalThis$location.search) != null ? _globalThis$location$ : '');
            if (m && m[1]) seed = decodeURIComponent(m[1]);
          } catch (_unused) {/* ignore */}
          return this._startRun(seed);
        };
        _proto._startRun = function _startRun(seed) {
          var _this$_ui3, _this$_host$applySkil, _this$_host;
          var st = this.runController.sm.state;
          if (st === 'BATTLE' || st === 'SKILL_PICK' || st === 'LAYER_TRANSITION') {
            this.backToMenu();
          }
          var ok = this.runController.startNewRun(seed);
          if (!ok) return false;
          this._lastSettleApplied = false;
          var run = this.runController.run;
          var skillFx = computeSkillEffects(run.skills);
          var basePlayer = {
            baseHp: 3,
            moveSpeed: 4,
            invincibleDuration: 1,
            startCol: this._levelConfig.startCol,
            startRow: this._levelConfig.startRow,
            cellPixelSize: 102,
            maxBombs: 1,
            bombRange: 2,
            bombDamage: 1,
            bombCooldown: 0.3
          };
          var baseBomb = {
            fuseTime: 2,
            baseRange: 2,
            baseDamage: 1,
            maxBombs: 1,
            placeCooldown: 0.3,
            chainDelay: 0.1
          };
          var resolved = resolveRunConfigs(basePlayer, baseBomb, this._save.meta, skillFx, this._metaCfg);
          (_this$_ui3 = this._ui) == null || _this$_ui3.hide();
          void this.audio.play('bgm_battle', performance.now() / 1000);
          this._host.onRunStarted(resolved.player, resolved.bomb);
          (_this$_host$applySkil = (_this$_host = this._host).applySkillEffects) == null || _this$_host$applySkil.call(_this$_host, skillFx);
          console.log("[Director] build_stats range=" + resolved.bomb.baseRange + " dmg=" + resolved.bomb.baseDamage + " bombs=" + resolved.bomb.maxBombs + " fuse=" + resolved.bomb.fuseTime + " hp=" + resolved.player.baseHp);
          var level = this.runController.level;
          this._syncDropForLayer(run.layerIndex);
          if (level) this._host.onLevelLoaded(level);
          var ins = getSafeInsets();
          console.log("[Director] run_start id=" + this.runController.runId + " seed=" + seed + " layer=" + run.layerIndex + " safe=" + JSON.stringify(ins));
          console.log("[Audio] settings=" + JSON.stringify(this.audio.settings) + " log_n=" + this.audio.triggerLog.length);
          return true;
        };
        _proto.onBattleLayerReady = function onBattleLayerReady() {
          var level = this.runController.level;
          if (level) this._host.onLevelLoaded(level);
        }

        /** 战斗层清空（敌人死完）时由场景调用 */;
        _proto.onBattleCleared = function onBattleCleared() {
          var _r$to, _this$_ui4;
          var hp = this._host.getPlayerHp();
          var r = this.runController.onLayerCleared({
            playerHpLeft: hp
          });
          void this.audio.play('sfx_level_clear', performance.now() / 1000);
          console.log("[Director] layer_cleared hp=" + hp + " to=" + ((_r$to = r == null ? void 0 : r.to) != null ? _r$to : 'none') + " settle=" + (r && 'settle' in r ? JSON.stringify(r.settle) : ''));
          if (!r) return;
          if (r.to === 'settlement') {
            this._persistSettlementOnce();
            this._showSettle(r.settle);
            return;
          }
          var run = this.runController.run;
          var rng = new Rng(run.seed + ":" + run.layerIndex + ":skill");
          var choices = rollSkillChoices(run.skills, rng, 3);
          var views = choices.map(function (c) {
            return {
              id: c.id,
              name: c.name,
              desc: c.desc,
              rarity: c.rarity
            };
          });
          void this.audio.play('sfx_skill_pick', performance.now() / 1000);
          (_this$_ui4 = this._ui) == null || _this$_ui4.showSkillPick(views);
        };
        _proto.onPlayerDied = function onPlayerDied() {
          var _r$settle;
          var r = this.runController.onPlayerDied({
            playerHpLeft: 0
          });
          void this.audio.play('sfx_death', performance.now() / 1000);
          console.log("[Director] player_died settle=" + JSON.stringify((_r$settle = r == null ? void 0 : r.settle) != null ? _r$settle : null));
          console.log('[Director] audio_dump ' + JSON.stringify(this.audio.triggerLog.slice(-12)));
          this._persistSettlementOnce();
          if (r) this._showSettle(r.settle);
        }

        /** P-LOOP-02：结算一旦成立立刻入档（刷新/杀进程不丢）；确认按钮只负责进成长 */;
        _proto._persistSettlementOnce = function _persistSettlementOnce() {
          if (this._lastSettleApplied) return;
          if (!this.runController.settled) return;
          var before = this._save.coins;
          this._save = this.runController.applySettlementToSave(this._save);
          this.saveSystem.save(this._save);
          this._lastSettleApplied = true;
          console.log("[Director] settle_persisted coins " + before + " -> " + this._save.coins);
        };
        _proto.pickSkill = function pickSkill(skillId) {
          var _this$runController$r, _this$runController$r2, _this$_ui5;
          console.log("[Director] skill_pick=" + (skillId || '(skip)'));
          if (skillId) {
            this.runController.pickSkill(skillId);
          } else {
            var run = this.runController.run;
            if (run) this.runController.loadLayer(run.layerIndex + 1);
          }
          this.applyRunBuildToHost();
          this._syncDropForLayer((_this$runController$r = (_this$runController$r2 = this.runController.run) == null ? void 0 : _this$runController$r2.layerIndex) != null ? _this$runController$r : 0);
          var level = this.runController.level;
          (_this$_ui5 = this._ui) == null || _this$_ui5.hide();
          if (level) this._host.onLevelLoaded(level);
        };
        _proto._syncDropForLayer = function _syncDropForLayer(layerIndex) {
          var _rates$Math$min, _this$_host$setDropTa, _this$_host2;
          var rates = this._economy.dropRateByLayer;
          var item = (_rates$Math$min = rates[Math.min(layerIndex, rates.length - 1)]) != null ? _rates$Math$min : 0.2;
          var coin = 0.15;
          var none = Math.max(0, 1 - item - coin);
          (_this$_host$setDropTa = (_this$_host2 = this._host).setDropTable) == null || _this$_host$setDropTa.call(_this$_host2, {
            none: none,
            item: item,
            coin: coin
          });
        }

        /** e2e：清层→技能面板（不点）/直接选技 */;
        _proto.e2e_clearLayerAndPick = function e2e_clearLayerAndPick(skillId) {
          if (skillId === void 0) {
            skillId = 'strawberry';
          }
          this.onBattleCleared();
          this.pickSkill(skillId);
          return this.runController.run !== null;
        }

        /** e2e：强制死亡进结算 */;
        _proto.e2e_forceDeath = function e2e_forceDeath() {
          this.onPlayerDied();
          return this.smState() === 'SETTLEMENT';
        };
        _proto.e2e_buyAndRestart = function e2e_buyAndRestart(upgradeId) {
          if (upgradeId === void 0) {
            upgradeId = 'hpLevel';
          }
          this._persistSettlementOnce();
          // e2e：保证可购买，验证扣款与重开清理（真实对局需先攒够金币）
          this._save = _extends({}, this._save, {
            coins: this._save.coins + 100
          });
          this.saveSystem.save(this._save);
          this.buyUpgrade(upgradeId);
          this.backToMenu();
          var seed = 20260922;
          var started = this._startRun(seed);
          var r = this.runController.run;
          return {
            ok: started,
            coins: this._save.coins,
            meta: this._save.meta,
            run: r ? {
              skills: r.skills,
              layer: r.layerIndex,
              runCoins: r.runCoins
            } : null
          };
        };
        _proto.e2e_confirmSettle = function e2e_confirmSettle() {
          var _this$runController$s, _this$runController$s2;
          this.confirmSettle();
          return {
            coins: (_this$runController$s = (_this$runController$s2 = this.runController.settlement) == null ? void 0 : _this$runController$s2.coins) != null ? _this$runController$s : 0,
            saveCoins: this._save.coins
          };
        };
        _proto.smState = function smState() {
          return this.runController.sm.state;
        }

        /** Q-WD-02：踩格拾取 */;
        _proto.applyPickup = function applyPickup(itemId) {
          var run = this.runController.run;
          if (!run) return;
          if (itemId === 'coin') {
            run.runCoins += 1;
            return;
          }
          var map = {
            item_range_up: 'strawberry',
            item_bomb_up: 'poprocks',
            item_speed_up: 'mint',
            item_damage_up: 'caramel',
            item_heart: 'lollipop'
          };
          var skillId = map[itemId];
          if (!skillId) return;
          var def = findSkillDef(skillId);
          if (!def) return;
          run.skills = applySkillChoice(run.skills, def);
          this.analytics.track('skill_chosen', this.runController.runId || 'run', {
            skillId: skillId,
            source: 'pickup'
          }, "p_" + itemId + "_" + String(run.skills[skillId]));
          this.applyRunBuildToHost();
        }

        /** 把 run.skills + save.meta 合并进 host 的 player/bomb 配置 */;
        _proto.applyRunBuildToHost = function applyRunBuildToHost() {
          var _this$_host$applySkil2, _this$_host3;
          var run = this.runController.run;
          if (!run) return;
          var skillFx = computeSkillEffects(run.skills);
          var basePlayer = {
            baseHp: 3,
            moveSpeed: 4,
            invincibleDuration: 1,
            startCol: this._levelConfig.startCol,
            startRow: this._levelConfig.startRow,
            cellPixelSize: 102,
            maxBombs: 1,
            bombRange: 2,
            bombDamage: 1,
            bombCooldown: 0.3
          };
          var baseBomb = {
            fuseTime: 2,
            baseRange: 2,
            baseDamage: 1,
            maxBombs: 1,
            placeCooldown: 0.3,
            chainDelay: 0.1
          };
          var resolved = resolveRunConfigs(basePlayer, baseBomb, this._save.meta, skillFx, this._metaCfg);
          this._host.onRunStarted(resolved.player, resolved.bomb);
          // 14号：技能效果快照交给爆炸系统
          (_this$_host$applySkil2 = (_this$_host3 = this._host).applySkillEffects) == null || _this$_host$applySkil2.call(_this$_host3, skillFx);
          console.log("[Director] build_stats range=" + resolved.bomb.baseRange + " dmg=" + resolved.bomb.baseDamage + " bombs=" + resolved.bomb.maxBombs + " fuse=" + resolved.bomb.fuseTime + " hp=" + resolved.player.baseHp);
        };
        _proto._showSettle = function _showSettle(settle) {
          var _this$_ui7;
          var run = this.runController.run;
          var s = settle != null ? settle : this.runController.settlement;
          if (!s || !run) {
            var _this$_ui6;
            (_this$_ui6 = this._ui) == null || _this$_ui6.showSettlement({
              coins: 0,
              layerCoins: 0,
              killCoins: 0,
              bossCoins: 0,
              hpCoins: 0,
              cleared: false,
              deaths: 0
            });
            return;
          }
          (_this$_ui7 = this._ui) == null || _this$_ui7.showSettlement({
            coins: s.coins,
            layerCoins: s.breakdown.layerCoins,
            killCoins: s.breakdown.killCoins,
            bossCoins: s.breakdown.bossCoins,
            hpCoins: s.breakdown.hpCoins,
            cleared: run.cleared,
            deaths: run.deaths
          });
        };
        _proto.confirmSettle = function confirmSettle() {
          this._persistSettlementOnce();
          // 仅当状态机处于 SETTLEMENT 时推进 SM；菜单态直接开成长，避免 UI/SM 分裂
          if (this.runController.sm.state === 'SETTLEMENT') {
            this.runController.confirmSettlement();
          }
          console.log('[Director] confirmSettle -> openMeta sm=' + this.runController.sm.state);
          this.openMeta();
        };
        _proto.buyUpgrade = function buyUpgrade(id) {
          var def = this._metaCfg.upgrades.find(function (u) {
            return u.id === id;
          });
          if (!def) return;
          var cost = upgradeCost(def, this._save.meta[def.id]);
          var spent = this.saveSystem.trySpend(this._save, cost);
          if (!spent.ok) return;
          var nextMeta = applyUpgrade(spent.data.meta, def);
          this._save = _extends({}, spent.data, {
            meta: nextMeta
          });
          this.saveSystem.save(this._save);
          var levelAfter = nextMeta[def.id];
          this.analytics.track('meta_upgraded', this.runController.runId || 'menu', {
            upgrade: id,
            level: levelAfter
          }, id + ":" + String(levelAfter));
          this.audio.play('sfx_ui_click', performance.now() / 1000);
          this.openMeta();
        };
        _proto.setBgmMuted = function setBgmMuted(m) {
          this.audio.setBgmMuted(m);
          this._save = _extends({}, this._save, {
            settings: _extends({}, this._save.settings, {
              bgmMuted: m
            })
          });
          this.saveSystem.save(this._save);
        };
        _proto.setSfxMuted = function setSfxMuted(m) {
          this.audio.setSfxMuted(m);
          this._save = _extends({}, this._save, {
            settings: _extends({}, this._save.settings, {
              sfxMuted: m
            })
          });
          this.saveSystem.save(this._save);
        };
        _createClass(GameDirector, [{
          key: "ui",
          get: function get() {
            return this._ui;
          }
        }, {
          key: "save",
          get: function get() {
            return this._save;
          }
        }]);
        return GameDirector;
      }());
      function loadLevelConfigFromJson(json) {
        var _json$layers, _json$enemyBase;
        return _extends({}, DEFAULT_LEVEL_CONFIG, json, {
          layers: (_json$layers = json.layers) != null ? _json$layers : DEFAULT_LEVEL_CONFIG.layers,
          enemyBase: _extends({}, DEFAULT_LEVEL_CONFIG.enemyBase, (_json$enemyBase = json.enemyBase) != null ? _json$enemyBase : {})
        });
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/GameScene.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './GridSystem.ts', './PlayerController.ts', './InputManager.ts', './direction.ts', './BombSystem.ts', './ExplosionEffect.ts', './event-constants.ts', './GameDirector.ts', './wx-bridge.ts', './LevelGenerator.ts', './EnemySystem.ts', './Rng.ts', './VisualTheme.ts', './grid-layout.ts'], function (exports) {
  var _inheritsLoose, _createForOfIteratorHelperLoose, _extends, cclegacy, _decorator, EventTarget, view, Node, UITransform, Graphics, Color, resources, JsonAsset, Vec3, UIOpacity, Label, input, Input, Component, CellType, GridSystem, tick, takeDamage, createPlayerState, discretizeSwipe, SWIPE_THRESHOLD_PX, Direction, BombSystem, ExplosionEffect, EVT_PLAYER_GRID_CHANGED, EVT_PLAYER_DAMAGED, EVT_PLAYER_DIED, EVT_ENEMY_KILLED, EVT_BOMB_PLACED, EVT_BOMB_EXPLODED, EVT_GRID_CELL_DESTROYED, EVT_GRID_ITEM_DROPPED, EVT_BOMB_CHAIN_TRIGGERED, EVT_INPUT_DIRECTION_CHANGED, GameDirector, getSafeInsets, applyLevelToGrid, tickEnemies, applyDamageToEnemy, knockbackEnemy, createEnemyState, Rng, setNodeSize, paintEnemy, paintBackground, C, paintPlayer, breatheScale, SAFE_BOTTOM, paintBombButton, paintJoystickHint, SAFE_TOP, HUD_H, paintHeart, paintBombIcon, paintTutorialBanner, paintBomb, BOMB_BTN, BOMB_BTN_MARGIN, gridCenterY, GRID_COLS, GRID_ROWS, CELL, DESIGN_W, DESIGN_H, GRID_HALF$1, GRID_HALF_Y, GRID_W;
  return {
    setters: [function (module) {
      _inheritsLoose = module.inheritsLoose;
      _createForOfIteratorHelperLoose = module.createForOfIteratorHelperLoose;
      _extends = module.extends;
    }, function (module) {
      cclegacy = module.cclegacy;
      _decorator = module._decorator;
      EventTarget = module.EventTarget;
      view = module.view;
      Node = module.Node;
      UITransform = module.UITransform;
      Graphics = module.Graphics;
      Color = module.Color;
      resources = module.resources;
      JsonAsset = module.JsonAsset;
      Vec3 = module.Vec3;
      UIOpacity = module.UIOpacity;
      Label = module.Label;
      input = module.input;
      Input = module.Input;
      Component = module.Component;
    }, function (module) {
      CellType = module.CellType;
      GridSystem = module.GridSystem;
    }, function (module) {
      tick = module.tick;
      takeDamage = module.takeDamage;
      createPlayerState = module.createPlayerState;
    }, function (module) {
      discretizeSwipe = module.discretizeSwipe;
      SWIPE_THRESHOLD_PX = module.SWIPE_THRESHOLD_PX;
    }, function (module) {
      Direction = module.Direction;
    }, function (module) {
      BombSystem = module.BombSystem;
    }, function (module) {
      ExplosionEffect = module.ExplosionEffect;
    }, function (module) {
      EVT_PLAYER_GRID_CHANGED = module.EVT_PLAYER_GRID_CHANGED;
      EVT_PLAYER_DAMAGED = module.EVT_PLAYER_DAMAGED;
      EVT_PLAYER_DIED = module.EVT_PLAYER_DIED;
      EVT_ENEMY_KILLED = module.EVT_ENEMY_KILLED;
      EVT_BOMB_PLACED = module.EVT_BOMB_PLACED;
      EVT_BOMB_EXPLODED = module.EVT_BOMB_EXPLODED;
      EVT_GRID_CELL_DESTROYED = module.EVT_GRID_CELL_DESTROYED;
      EVT_GRID_ITEM_DROPPED = module.EVT_GRID_ITEM_DROPPED;
      EVT_BOMB_CHAIN_TRIGGERED = module.EVT_BOMB_CHAIN_TRIGGERED;
      EVT_INPUT_DIRECTION_CHANGED = module.EVT_INPUT_DIRECTION_CHANGED;
    }, function (module) {
      GameDirector = module.GameDirector;
    }, function (module) {
      getSafeInsets = module.getSafeInsets;
    }, function (module) {
      applyLevelToGrid = module.applyLevelToGrid;
    }, function (module) {
      tickEnemies = module.tickEnemies;
      applyDamageToEnemy = module.applyDamageToEnemy;
      knockbackEnemy = module.knockbackEnemy;
      createEnemyState = module.createEnemyState;
    }, function (module) {
      Rng = module.Rng;
    }, function (module) {
      setNodeSize = module.setNodeSize;
      paintEnemy = module.paintEnemy;
      paintBackground = module.paintBackground;
      C = module.C;
      paintPlayer = module.paintPlayer;
      breatheScale = module.breatheScale;
      SAFE_BOTTOM = module.SAFE_BOTTOM;
      paintBombButton = module.paintBombButton;
      paintJoystickHint = module.paintJoystickHint;
      SAFE_TOP = module.SAFE_TOP;
      HUD_H = module.HUD_H;
      paintHeart = module.paintHeart;
      paintBombIcon = module.paintBombIcon;
      paintTutorialBanner = module.paintTutorialBanner;
      paintBomb = module.paintBomb;
      BOMB_BTN = module.BOMB_BTN;
      BOMB_BTN_MARGIN = module.BOMB_BTN_MARGIN;
      gridCenterY = module.gridCenterY;
    }, function (module) {
      GRID_COLS = module.GRID_COLS;
      GRID_ROWS = module.GRID_ROWS;
      CELL = module.CELL;
      DESIGN_W = module.DESIGN_W;
      DESIGN_H = module.DESIGN_H;
      GRID_HALF$1 = module.GRID_HALF;
      GRID_HALF_Y = module.GRID_HALF_Y;
      GRID_W = module.GRID_W;
    }],
    execute: function () {
      exports('getGameEventBus', getGameEventBus);
      var _dec, _class;
      cclegacy._RF.push({}, "6b46fRwNAABgAAAAAAAAAAA", "GameScene", undefined);
      var ccclass = _decorator.ccclass;

      // 全局事件总线 (单例) — 整个游戏共享一个 EventTarget
      var gameEventBus = new EventTarget();

      // 兼容旧常量名（新逻辑一律用 VisualTheme）
      var TILE_PIXEL_SIZE = CELL;
      var GRID_HALF = GRID_HALF$1;
      var BOMB_BUTTON_SIZE = BOMB_BTN;
      var BOMB_BUTTON_MARGIN = BOMB_BTN_MARGIN;

      // ==================== 配表文件包装 ====================

      // ==================== 默认值兜底 ====================
      var DEFAULT_BOMB_CONFIG = {
        fuseTime: 2.0,
        baseRange: 2,
        baseDamage: 1,
        maxBombs: 1,
        placeCooldown: 0.3,
        chainDelay: 0.1
      };
      var DEFAULT_DROP_TABLE = {
        none: 0.65,
        item: 0.20,
        coin: 0.15
      };
      var GameScene = exports('GameScene', (_dec = ccclass('GameScene'), _dec(_class = /*#__PURE__*/function (_Component) {
        _inheritsLoose(GameScene, _Component);
        function GameScene() {
          var _this;
          for (var _len = arguments.length, args = new Array(_len), _key = 0; _key < _len; _key++) {
            args[_key] = arguments[_key];
          }
          _this = _Component.call.apply(_Component, [this].concat(args)) || this;
          // ==================== 状态 ====================
          _this._grid = new GridSystem();
          _this._playerState = createPlayerState({
            baseHp: 3,
            moveSpeed: 4.0,
            invincibleDuration: 1.0,
            startCol: 3,
            startRow: 3,
            cellPixelSize: 48
          });
          _this._currentDirection = Direction.NONE;
          // v0.3 新增
          _this._bombSystem = null;
          _this._bombConfig = DEFAULT_BOMB_CONFIG;
          _this._dropTable = DEFAULT_DROP_TABLE;
          // 节点引用
          _this._playerNode = null;
          _this._gridRoot = null;
          // 网格 tile 节点引用 (col,row) → Node, 用于爆炸后重绘格子
          _this._tileNodes = new Map();
          // 放弹按钮
          _this._bombButton = null;
          _this._bombButtonOpacity = null;
          _this._bombButtonGfx = null;
          // v0.3: 炸弹占位节点 (col_row → Node), 独立节点避免和 tile Graphics 混叠
          _this._bombMarkers = new Map();
          // 输入状态
          _this._touchStartX = 0;
          _this._touchStartY = 0;
          _this._touchActive = false;
          _this._lastEmittedDir = Direction.NONE;
          // 防崩守卫:场景构建完成前 update 不推进逻辑
          _this._ready = false;
          // v1.0 产品流程
          _this._director = null;
          _this._battleActive = false;
          _this._enemies = [];
          _this._enemyNodes = new Map();
          _this._enemyGfx = new Map();
          _this._levelSeedShown = '';
          _this._layerClearedNotified = false;
          // 视觉急救状态
          _this._time = 0;
          _this._bgNode = null;
          _this._bgGfx = null;
          _this._hudNode = null;
          _this._hudGfx = null;
          _this._hudLabels = [];
          _this._playerGfx = null;
          _this._bombGfxMap = new Map();
          _this._bombNodeMap = new Map();
          _this._bombBtnGfx2 = null;
          _this._joyNode = null;
          _this._joyGfx = null;
          _this._tutorialNode = null;
          _this._tutorialLabel = null;
          _this._tutorialMode = 'move';
          _this._tutorialMoveDone = false;
          _this._tutorialBombDone = false;
          _this._battleStartMs = 0;
          _this._bombHintPulse = 0;
          _this._enemySway = new Map();
          _this._enemyDying = new Map();
          _this._exitCell = null;
          _this._exitPulseNode = null;
          _this.e2eLastExplosionCells = [];
          _this._btnPressed = false;
          _this._ignoreSwipe = false;
          _this._muteBtn = null;
          _this._muteGfx = null;
          _this._onBombButtonTap = function () {
            var _this$_director;
            if (!_this._ready || _this._bombSystem === null || !_this._battleActive) return;
            if ((_this$_director = _this._director) != null && (_this$_director = _this$_director.ui) != null && _this$_director.isBlockingBattleInput()) return;
            _this._ignoreSwipe = true;
            _this._tryPlaceBomb();
            _this._btnPressed = false;
            _this._syncBombButtonState();
            _this._ignoreSwipe = false;
          };
          return _this;
        }
        var _proto = GameScene.prototype;
        // ==================== 生命周期 ====================
        _proto.onLoad = function onLoad() {
          var _this2 = this;
          // 关掉 cocos 自带 FPS 性能调试面板 — 它会遮挡右下角放弹按钮 (v0.3 真机验证根因)
          // 试两路 API 兜底:cc.debug.setDisplayStats + cc.director._showFPS (cocos 3.x 不同小版本位置不同)

          var ccNS = cc; // ts-strict bypass: cocos 全局命名空间结构在 3.8 类型未声明完整
          try {
            var _ccNS$debug;
            ccNS == null || (_ccNS$debug = ccNS.debug) == null || _ccNS$debug.setDisplayStats == null || _ccNS$debug.setDisplayStats(false);
          } catch (e) {/* ignore */}
          try {
            if (ccNS != null && ccNS.director && typeof ccNS.director._showFPS !== 'undefined') {
              ccNS.director._showFPS = false;
            }
          } catch (e) {/* ignore */}
          this._registerInput();
          // 先建背景与流程 UI，进入主菜单；配表异步就绪后再允许开局
          var design = view.getDesignResolutionSize();
          var W = design.width || 720;
          var H = design.height || 1280;
          this._createBackground(W, H);
          this._director = new GameDirector({
            onLevelLoaded: function onLevelLoaded(level) {
              return _this2._onLevelLoaded(level);
            },
            getPlayerHp: function getPlayerHp() {
              return _this2._playerState.hp;
            },
            onRunStarted: function onRunStarted(playerCfg, bombCfg) {
              return _this2._onRunStarted(playerCfg, bombCfg);
            },
            onRunEnded: function onRunEnded() {
              return _this2._onRunEnded();
            },
            getSave: function getSave() {
              var _this2$_director$save, _this2$_director;
              return (_this2$_director$save = (_this2$_director = _this2._director) == null ? void 0 : _this2$_director.save) != null ? _this2$_director$save : {};
            },
            setSave: function setSave() {/* save handled inside director */},
            applySkillEffects: function applySkillEffects(fx) {
              return _this2._applySkillEffects(fx);
            },
            setDropTable: function setDropTable(d) {
              return _this2._setDropTable(d);
            }
          }, W, H, this.node);
          // e2e/自动化取证钩子（?e2e=1 时暴露，默认关闭）
          try {
            var _globalThis$location$, _globalThis$location;
            if (/[?&]e2e=1/.test((_globalThis$location$ = (_globalThis$location = globalThis.location) == null ? void 0 : _globalThis$location.search) != null ? _globalThis$location$ : '')) {
              globalThis.__game = this._director;
              globalThis.__scene = this;
              console.log('[GameScene] e2e hook enabled');
            }
          } catch (_unused) {/* ignore */}
          this._loadAllConfigs();
        }

        /**
         * 启动后延迟再关一次 — 部分 cocos 3.x 子版本 onLoad 时尚未创建 stats 节点,
         * 会在 start 后延迟创建导致 FPS 重新出现。scheduleOnce 兜底。
         */;
        _proto.start = function start() {
          var _this3 = this;
          if (this.scheduleOnce) {
            this.scheduleOnce(function () {
              var ccNS2 = cc; // ts-strict bypass: 启动后再兜底
              try {
                var _ccNS2$debug;
                ccNS2 == null || (_ccNS2$debug = ccNS2.debug) == null || _ccNS2$debug.setDisplayStats == null || _ccNS2$debug.setDisplayStats(false);
              } catch (e) {/* ignore */}
              try {
                // 兜底:递归把所有 stats 节点从 runtime 场景树里找出来禁用
                if (_this3.node && _this3.node.scene) {
                  _this3.node.scene.walk(function (n) {
                    // ts-strict bypass: cocos Node.name 类型未含 walk 显式回调签名
                    if (n && n.name && /stats/i.test(n.name)) {
                      n.active = false;
                      n.removeFromParent && n.removeFromParent();
                    }
                    return true;
                  });
                }
              } catch (e) {/* ignore */}
            }, 0.1);
          }
        };
        /** e2e：在指定格放弹 */
        _proto.e2eBombAt = function e2eBombAt(col, row) {
          var _this4 = this;
          if (!this._bombSystem) return false;
          var r = this._bombSystem.place(col, row, 'player', this._grid, this._playerState);
          if (r.success && r.bomb) {
            this._createBombMarker(col, row);
            var fuseMs = Math.max(400, this._bombConfig.fuseTime * 1000);
            setTimeout(function () {
              if (!_this4._bombSystem) return;
              var tick = _this4._bombSystem.tick(fuseMs / 1000 + 0.05, _this4._grid, _this4._playerState);
              for (var _iterator = _createForOfIteratorHelperLoose(tick.explosions), _step; !(_step = _iterator()).done;) {
                var ex = _step.value;
                _this4._applyExplosionToEnemies(ex);
                _this4._dispatchExplosion(ex);
                _this4.e2eLastExplosionCells = ex.damagedCells.map(function (d) {
                  return d.col + "," + d.row;
                });
                console.log("[GameScene] explosion feedback n=" + _this4.e2eLastExplosionCells.length + " src=" + ex.sourceCol + "," + ex.sourceRow + " cells=" + _this4.e2eLastExplosionCells.join('|'));
              }
              _this4._syncEnemyNodes();
              _this4._checkLayerProgress();
            }, fuseMs);
            console.log("[GameScene] e2eBombAt " + col + "," + row);
          }
          return r.success;
        };
        _proto._tryPickupAtPlayer = function _tryPickupAtPlayer() {
          var _this$_director2;
          var cell = this._grid.getCell(this._playerState.gridCol, this._playerState.gridRow);
          if (!cell || !cell.hasItem || !cell.itemId) return;
          var id = cell.itemId;
          cell.hasItem = false;
          cell.itemId = null;
          this._repaintTile(this._playerState.gridCol, this._playerState.gridRow);
          (_this$_director2 = this._director) == null || _this$_director2.applyPickup == null || _this$_director2.applyPickup(id);
          console.log("[GameScene] pickup " + id);
        };
        _proto._setDropTable = function _setDropTable(drop) {
          this._dropTable = drop;
        };
        _proto.onDestroy = function onDestroy() {
          this._unregisterInput();
        };
        _proto.update = function update(dt) {
          var _this$_director3;
          if (!this._ready) return;
          var dtSec0 = !Number.isFinite(dt) || dt < 0 ? 0 : dt > 10 ? dt * 0.001 : dt;
          var safeDt0 = Math.min(dtSec0, 0.1);
          this._time += safeDt0;
          this._repaintAmbient();
          var blocked = ((_this$_director3 = this._director) == null || (_this$_director3 = _this$_director3.ui) == null ? void 0 : _this$_director3.isBlockingBattleInput()) === true;
          if (!this._battleActive || this._bombSystem === null || blocked) {
            this._syncBombButtonState();
            return;
          }
          var safeDt = safeDt0;

          // 1. 玩家移动 tick
          var moveResult = tick(this._playerState, safeDt, this._currentDirection, this._grid);
          this._playerState = moveResult.state;
          this._syncPlayerNode();
          if (moveResult.arrivedNewCell) {
            gameEventBus.emit(EVT_PLAYER_GRID_CHANGED, {
              col: this._playerState.gridCol,
              row: this._playerState.gridRow
            });
            this._tutorialMoveDone = true;
            this._refreshTutorial();
          }

          // 2. 敌人 tick
          var enemyRng = new Rng(Date.now() + ":" + safeDt);
          var er = tickEnemies(this._enemies, {
            grid: this._grid,
            playerCol: this._playerState.gridCol,
            playerRow: this._playerState.gridRow,
            dt: safeDt,
            rng: enemyRng,
            cellPixelSize: TILE_PIXEL_SIZE
          });
          this._enemies = er.enemies;
          this._syncEnemyNodes();
          for (var _iterator2 = _createForOfIteratorHelperLoose(er.contactDamages), _step2; !(_step2 = _iterator2()).done;) {
            var _dmg = _step2.value;
            var d = takeDamage(this._playerState, _dmg.damage);
            this._playerState = d.state;
            gameEventBus.emit(EVT_PLAYER_DAMAGED, {
              damage: _dmg.damage,
              currentHp: this._playerState.hp
            });
            if (d.died) {
              var _this$_director5;
              gameEventBus.emit(EVT_PLAYER_DIED, {
                finalCol: this._playerState.gridCol,
                finalRow: this._playerState.gridRow
              });
              this._battleActive = false;
              if (this._tutorialNode) this._tutorialNode.active = false;
              if (this._joyNode) this._joyNode.active = false;
              (_this$_director5 = this._director) == null || _this$_director5.onPlayerDied();
              // 确保结算 UI 出现（防止 host 漏调）
              if (this._director && this._director.ui && this._director.ui.mode !== 'settle') {
                var _s = this._director.runController.settlement;
                if (_s) this._director.ui.showSettlement({
                  coins: _s.coins,
                  layerCoins: _s.breakdown.layerCoins,
                  killCoins: _s.breakdown.killCoins,
                  bossCoins: _s.breakdown.bossCoins,
                  hpCoins: _s.breakdown.hpCoins,
                  cleared: false,
                  deaths: 1
                });
              }
              return;
            }
          }
          // Q-EN-01：远程弹命中（网格化，弹逻辑坐标=发射格；推进 1 格/次向玩家）
          for (var _iterator3 = _createForOfIteratorHelperLoose(er.projectiles), _step3; !(_step3 = _iterator3()).done;) {
            var pr = _step3.value;
            var towardC = pr.col + Math.sign(this._playerState.gridCol - pr.col);
            var towardR = pr.row + Math.sign(this._playerState.gridRow - pr.row);
            var cell = this._grid.getCell(towardC, towardR);
            if (cell && cell.type !== CellType.SOLID_WALL) {
              if (towardC === this._playerState.gridCol && towardR === this._playerState.gridRow) {
                var _d = takeDamage(this._playerState, pr.damage);
                this._playerState = _d.state;
                gameEventBus.emit(EVT_PLAYER_DAMAGED, {
                  damage: pr.damage,
                  currentHp: this._playerState.hp
                });
                if (_d.died) {
                  var _this$_director6;
                  gameEventBus.emit(EVT_PLAYER_DIED, {
                    finalCol: this._playerState.gridCol,
                    finalRow: this._playerState.gridRow
                  });
                  this._battleActive = false;
                  (_this$_director6 = this._director) == null || _this$_director6.onPlayerDied();
                  // 确保结算 UI 出现（防止 host 漏调）
                  if (this._director && this._director.ui && this._director.ui.mode !== 'settle') {
                    var _s2 = this._director.runController.settlement;
                    if (_s2) this._director.ui.showSettlement({
                      coins: _s2.coins,
                      layerCoins: _s2.breakdown.layerCoins,
                      killCoins: _s2.breakdown.killCoins,
                      bossCoins: _s2.breakdown.bossCoins,
                      hpCoins: _s2.breakdown.hpCoins,
                      cleared: false,
                      deaths: 1
                    });
                  }
                  return;
                }
              }
            }
          }
          // Q-EN-02：Boss 逻辑炸弹入场
          if (this._bombSystem) {
            for (var _iterator4 = _createForOfIteratorHelperLoose(er.enemyBombs), _step4; !(_step4 = _iterator4()).done;) {
              var eb = _step4.value;
              this._bombSystem.place(eb.col, eb.row, 'enemy', this._grid, this._playerState);
              this._createBombMarker(eb.col, eb.row);
            }
          }
          // Q-WD-02：踩格拾取
          this._tryPickupAtPlayer();

          // 3. 炸弹系统 tick (引信 + 爆炸) — 必须用 safeDt, 不能用原始 dt
          var bombResult = this._bombSystem.tick(safeDt, this._grid, this._playerState);
          // 3. 应用玩家伤害 (爆炸内 takeDamage 返回的新状态)
          if (bombResult.playerDamageApplied !== null) {
            var dmg = bombResult.playerDamageApplied;
            this._playerState = dmg.newPlayerState;
            if (dmg.didDmg) {
              gameEventBus.emit(EVT_PLAYER_DAMAGED, {
                damage: dmg.amount,
                currentHp: dmg.newPlayerState.hp
              });
            }
            if (dmg.died) {
              var _this$_director4;
              gameEventBus.emit(EVT_PLAYER_DIED, {
                finalCol: this._playerState.gridCol,
                finalRow: this._playerState.gridRow
              });
              this._battleActive = false;
              if (this._tutorialNode) this._tutorialNode.active = false;
              if (this._joyNode) this._joyNode.active = false;
              (_this$_director4 = this._director) == null || _this$_director4.onPlayerDied();
              // 确保结算 UI 出现（防止 host 漏调）
              if (this._director && this._director.ui && this._director.ui.mode !== 'settle') {
                var s = this._director.runController.settlement;
                if (s) this._director.ui.showSettlement({
                  coins: s.coins,
                  layerCoins: s.breakdown.layerCoins,
                  killCoins: s.breakdown.killCoins,
                  bossCoins: s.breakdown.bossCoins,
                  hpCoins: s.breakdown.hpCoins,
                  cleared: false,
                  deaths: 1
                });
              }
              return;
            }
          }
          // 4. 分发爆炸结果（含敌人伤害）
          for (var _iterator5 = _createForOfIteratorHelperLoose(bombResult.explosions), _step5; !(_step5 = _iterator5()).done;) {
            var ex = _step5.value;
            this._applyExplosionToEnemies(ex);
            this._dispatchExplosion(ex);
          }
          this._syncEnemyNodes();
          this._checkLayerProgress();

          // 5. 同步放弹按钮可用态 (冷却中变灰)
          this._syncBombButtonState();
        }

        /** 爆炸范围对敌人造成伤害 */;
        _proto._applyExplosionToEnemies = function _applyExplosionToEnemies(ex) {
          var _this$_bombSystem;
          var hit = new Set(ex.damagedCells.map(function (c) {
            return c.col + "_" + c.row;
          }));
          hit.add(ex.sourceCol + "_" + ex.sourceRow);
          var dmg = ex.playerDamage > 0 ? ex.playerDamage : this._bombConfig.baseDamage;
          var fx = (_this$_bombSystem = this._bombSystem) == null ? void 0 : _this$_bombSystem.skillEffects;
          var next = [];
          for (var _iterator6 = _createForOfIteratorHelperLoose(this._enemies), _step6; !(_step6 = _iterator6()).done;) {
            var e = _step6.value;
            if (!e.alive) continue;
            if (!hit.has(e.col + "_" + e.row)) {
              next.push(e);
              continue;
            }
            var beforeHit = e.col + "," + e.row;
            var damaged = applyDamageToEnemy(e, dmg);
            if (fx != null && fx.knockback) {
              // 先尝试击退（即使即将死亡也记录命中格与爆炸源）
              var moved = knockbackEnemy(damaged.alive ? damaged : _extends({}, damaged, {
                alive: true
              }), ex.sourceCol, ex.sourceRow, this._grid);
              var afterKb = moved.col + "," + moved.row;
              console.log("[GameScene] knockback log " + e.id + " hit=" + beforeHit + " src=" + ex.sourceCol + "," + ex.sourceRow + " after=" + afterKb + " alive=" + damaged.alive);
              if (damaged.alive) damaged = moved;
            }
            if (!damaged.alive) {
              gameEventBus.emit(EVT_ENEMY_KILLED, {
                enemyId: damaged.id
              });
              var n = this._enemyNodes.get(damaged.id);
              if (n) {
                n.destroy();
                this._enemyNodes["delete"](damaged.id);
              }
            } else {
              next.push(damaged);
            }
          }
          this._enemies = next;
        };
        _proto._checkLayerProgress = function _checkLayerProgress() {
          var _this$_director7;
          if (!this._battleActive || this._layerClearedNotified) return;
          var alive = this._enemies.filter(function (e) {
            return e.alive;
          });
          if (alive.length > 0) return;
          this._layerClearedNotified = true;
          // 出口提示：在随机空地画出口占位
          var rng = new Rng(this._levelSeedShown + ":exit");
          this._spawnExitVisual(rng);
          this._battleActive = false;
          (_this$_director7 = this._director) == null || _this$_director7.onBattleCleared();
        };
        _proto._spawnExitVisual = function _spawnExitVisual(rng) {
          var spots = [];
          for (var r = 0; r < this._grid.height; r++) {
            for (var c = 0; c < this._grid.width; c++) {
              var _cell = this._grid.getCell(c, r);
              if (_cell && _cell.type === CellType.EMPTY && !_cell.hasBomb) spots.push({
                c: c,
                r: r
              });
            }
          }
          if (spots.length === 0) return;
          var p = spots[Math.floor(rng.next() * spots.length)];
          var cell = this._grid.getCell(p.c, p.r);
          if (cell) cell.type = CellType.EXIT;
          this._repaintTile(p.c, p.r);
          if (this._gridRoot) {
            var n = new Node('ExitMark');
            var t = n.addComponent(UITransform);
            t.setContentSize(28, 28);
            t.setAnchorPoint(0.5, 0.5);
            n.setPosition(p.c * TILE_PIXEL_SIZE - GRID_HALF + TILE_PIXEL_SIZE / 2, p.r * TILE_PIXEL_SIZE - GRID_HALF + TILE_PIXEL_SIZE / 2, 2);
            var g = n.addComponent(Graphics);
            g.fillColor = new Color(80, 220, 120, 255);
            g.circle(0, 0, 12);
            g.fill();
            this._gridRoot.addChild(n);
          }
        };
        _proto._onLevelLoaded = function _onLevelLoaded(level) {
          var _this$_director8;
          this._grid = new GridSystem({
            width: GRID_COLS,
            height: GRID_ROWS,
            cellPixelSize: CELL
          });
          applyLevelToGrid(this._grid, level);
          this._levelSeedShown = String(level.seed) + ":L" + level.layerIndex + ":" + level.layerSeed;
          this._layerClearedNotified = false;
          this._battleStartMs = Date.now();
          this._tutorialMoveDone = false;
          this._tutorialBombDone = false;
          if (this._gridRoot) {
            this._gridRoot.destroy();
            this._gridRoot = null;
          }
          this._tileNodes.clear();
          this._bombMarkers.clear();
          this._clearEnemyNodes();
          this._enemies = level.enemies.map(function (s) {
            return createEnemyState(s, CELL);
          });
          this._createGridNodes();
          this._createPlayerNode();
          this._createHud();
          this._createMuteButton();
          this._createJoystickHint();
          this._createTutorial();
          var startPixelX = level.startCol * CELL + CELL / 2;
          var startPixelY = level.startRow * CELL + CELL / 2;
          var maxHp = this._playerState.maxHp || 3;
          this._playerState = _extends({}, this._playerState, {
            gridCol: level.startCol,
            gridRow: level.startRow,
            pixelX: startPixelX,
            pixelY: startPixelY,
            targetCol: level.startCol,
            targetRow: level.startRow,
            targetPixelX: startPixelX,
            targetPixelY: startPixelY,
            isMoving: false,
            invincibleRemaining: 0,
            bombCooldownRemaining: 0,
            maxHp: maxHp,
            hp: this._playerState.hp > 0 ? this._playerState.hp : maxHp
          });
          this._syncPlayerNode();
          this._spawnEnemyNodes();
          if (this._bombSystem === null) {
            this._bombSystem = new BombSystem(this._bombConfig, this._dropTable);
          }
          if (this._bombButton === null) {
            this._createBombButton(DESIGN_W, DESIGN_H);
          }
          this._battleActive = true;
          (_this$_director8 = this._director) == null || (_this$_director8 = _this$_director8.ui) == null || _this$_director8.hide();
          var epos = this._enemies.map(function (e) {
            return e.id + "@" + e.col + "," + e.row;
          }).join(' | ');
          console.log("[GameScene] layer loaded seed=" + this._levelSeedShown + " enemies=" + this._enemies.length + " pos=" + epos + " cell=" + CELL);
          this._refreshHud();
          this._refreshTutorial();
        };
        _proto._onRunStarted = function _onRunStarted(playerCfg, bombCfg) {
          var _this$_bombSystem$ski, _this$_bombSystem2;
          this._bombConfig = bombCfg;
          var prevSkills = (_this$_bombSystem$ski = (_this$_bombSystem2 = this._bombSystem) == null ? void 0 : _this$_bombSystem2.skillEffects) != null ? _this$_bombSystem$ski : null;
          this._playerState = createPlayerState(playerCfg);
          this._bombSystem = new BombSystem(bombCfg, this._dropTable);
          if (prevSkills) this._bombSystem.setSkillEffects(prevSkills);
        };
        _proto._applySkillEffects = function _applySkillEffects(fx) {
          if (this._bombSystem) this._bombSystem.setSkillEffects(fx);
        };
        _proto._onRunEnded = function _onRunEnded() {
          this._battleActive = false;
          this._enemies = [];
          this._clearEnemyNodes();
        };
        _proto._spawnEnemyNodes = function _spawnEnemyNodes() {
          if (this._gridRoot === null) return;
          for (var _iterator7 = _createForOfIteratorHelperLoose(this._enemies), _step7; !(_step7 = _iterator7()).done;) {
            var e = _step7.value;
            if (!e.alive) continue;
            var n = new Node("Enemy_" + e.id);
            setNodeSize(n, CELL, CELL);
            var g = n.addComponent(Graphics);
            paintEnemy(g, e.kind, 0, false);
            this._gridRoot.addChild(n);
            this._enemyNodes.set(e.id, n);
            this._enemyGfx.set(e.id, g);
            this._enemySway.set(e.id, Math.random() * 10);
          }
          this._syncEnemyNodes();
        };
        _proto._syncEnemyNodes = function _syncEnemyNodes() {
          for (var _iterator8 = _createForOfIteratorHelperLoose(this._enemies), _step8; !(_step8 = _iterator8()).done;) {
            var e = _step8.value;
            var n = this._enemyNodes.get(e.id);
            if (!n) continue;
            if (!e.alive) {
              if (!this._enemyDying.has(e.id)) {
                this._enemyDying.set(e.id, this._time);
                var g = this._enemyGfx.get(e.id);
                if (g) {
                  g.clear();
                  paintEnemy(g, e.kind, 0, true);
                }
              }
              continue;
            }
            n.setPosition(e.pixelX - GRID_HALF$1, GRID_HALF_Y - e.pixelY, 4);
          }
        };
        _proto._clearEnemyNodes = function _clearEnemyNodes() {
          for (var _iterator9 = _createForOfIteratorHelperLoose(this._enemyNodes.values()), _step9; !(_step9 = _iterator9()).done;) {
            var n = _step9.value;
            n.destroy();
          }
          this._enemyNodes.clear();
          this._enemyGfx.clear();
          this._enemySway.clear();
          this._enemyDying.clear();
        }

        // ==================== 配表加载 ====================

        /**
         * 串行加载三张配表 (player → bomb → drop),失败用默认值兜底
         * Cocos resources.load 是异步串行回调,不能用 Promise.all 在沙箱里稳定跑
         */;
        _proto._loadAllConfigs = function _loadAllConfigs() {
          var _this5 = this;
          this._loadConfig('config/player-config', function (json) {
            var cfg = json.player;
            _this5._playerState = createPlayerState(cfg);
          }, function () {
            _this5._loadConfig('config/bomb-config', function (json) {
              _this5._bombConfig = json.bomb;
            }, function () {
              _this5._loadConfig('config/drop-table', function (json) {
                _this5._dropTable = json.drop;
              }, function () {
                var _this5$_director;
                // 不再自动进入战斗：配置就绪后展示主菜单
                _this5._ready = true;
                (_this5$_director = _this5._director) == null || _this5$_director.boot();
              });
            });
          });
        }

        /**
         * 通用配表加载 (异步,失败用 fallback)
         */;
        _proto._loadConfig = function _loadConfig(path, onSuccess, onFinally) {
          resources.load(path, JsonAsset, function (err, asset) {
            if (err || !asset) {
              console.warn("[GameScene] \u52A0\u8F7D " + path + " \u5931\u8D25,\u4F7F\u7528\u9ED8\u8BA4\u503C", err);
            } else {
              try {
                onSuccess(asset.json);
              } catch (e) {
                console.warn("[GameScene] " + path + " \u89E3\u6790\u5931\u8D25,\u4F7F\u7528\u9ED8\u8BA4\u503C", e);
              }
            }
            onFinally();
          });
        }

        // ==================== 场景构建 ====================
        ;

        _proto._buildScene = function _buildScene() {
          var design = view.getDesignResolutionSize();
          var W = design.width || 720;
          var H = design.height || 1280;
          this._createBackground(W, H);

          // v0.3: 用 initV03Map (含可破坏墙) 而非 v0.2 的 initV02Map
          this._grid = new GridSystem({
            width: GRID_COLS,
            height: GRID_ROWS,
            cellPixelSize: CELL
          });
          this._grid.initV03Map(this._playerState.gridCol, this._playerState.gridRow);
          this._createGridNodes();
          this._createPlayerNode();
          this._syncPlayerNode();

          // v0.3: 实例化 BombSystem + 放弹按钮
          this._bombSystem = new BombSystem(this._bombConfig, this._dropTable);
          this._createBombButton(W, H);
        }

        /** 背景节点（糖果浅色，禁止大面积深紫） */;
        _proto._createBackground = function _createBackground(W, H) {
          if (this._bgNode) this._bgNode.destroy();
          var bg = new Node('Background');
          setNodeSize(bg, DESIGN_W, DESIGN_H);
          bg.setPosition(0, 0, -2);
          var g = bg.addComponent(Graphics);
          paintBackground(g, DESIGN_W, DESIGN_H);
          this.node.addChild(bg);
          this._bgNode = bg;
          this._bgGfx = g;
        }

        /** 创建 49 个 tile，棋盘 85% 屏宽 */;
        _proto._createGridNodes = function _createGridNodes() {
          if (this._gridRoot) this._gridRoot.destroy();
          this._tileNodes.clear();
          var gridRoot = new Node('GridRoot');
          setNodeSize(gridRoot, GRID_W, GRID_W);
          // 棋盘中心：紧贴 HUD 下沿展开，宽度 85% 屏宽
          var gridCy = gridCenterY();
          gridRoot.setPosition(0, gridCy, 0);
          this.node.addChild(gridRoot);
          this._gridRoot = gridRoot;
          for (var r = 0; r < this._grid.height; r++) {
            for (var c = 0; c < this._grid.width; c++) {
              var cell = this._grid.getCell(c, r);
              var tileNode = this._createOneTileNode(c, r, cell.type);
              gridRoot.addChild(tileNode);
              this._tileNodes.set(c + "_" + r, tileNode);
            }
          }
        };
        _proto._createOneTileNode = function _createOneTileNode(c, r, type) {
          var tileNode = new Node("Tile_" + c + "_" + r);
          setNodeSize(tileNode, CELL, CELL);
          // 网格根锚点 0.5，格子本地：左上原点
          tileNode.setPosition(new Vec3(c * CELL - GRID_HALF$1 + CELL / 2, GRID_HALF_Y - r * CELL - CELL / 2, 0));
          var gfx = tileNode.addComponent(Graphics);
          // paintTile 使用左下原点 rect(0,0) — 为中心锚点改为画在 -CELL/2
          this._paintTileCentered(gfx, type, c, r);
          return tileNode;
        };
        _proto._paintTileCentered = function _paintTileCentered(gfx, type, c, r) {
          gfx.clear();
          var w = CELL;
          var half = w / 2;
          var fill = C.floor;
          if (type === CellType.SOLID_WALL) fill = C.solid;else if (type === CellType.BREAKABLE_WALL) fill = C.breakable;else if ((c + r) % 2 === 0) fill = C.floorAlt;
          gfx.fillColor = fill;
          gfx.roundRect(-half + 2, -half + 2, w - 4, w - 4, 10);
          gfx.fill();
          gfx.strokeColor = new Color(93, 58, 26, 70);
          gfx.lineWidth = 2;
          gfx.roundRect(-half + 2, -half + 2, w - 4, w - 4, 10);
          gfx.stroke();
          if (type === CellType.SOLID_WALL) {
            gfx.fillColor = C.solidIn;
            gfx.roundRect(-half + 10, -half + 10, w - 20, w - 20, 8);
            gfx.fill();
          } else if (type === CellType.BREAKABLE_WALL) {
            gfx.fillColor = C.breakableIn;
            gfx.roundRect(-half + 10, -half + 10, w - 20, w - 20, 8);
            gfx.fill();
            gfx.strokeColor = C.stroke;
            gfx.lineWidth = 2;
            gfx.moveTo(-half + 16, half - 16);
            gfx.lineTo(0, 0);
            gfx.lineTo(half - 16, -half + 16);
            gfx.stroke();
          } else if (type === CellType.EXIT) {
            var pulse = 0.7 + 0.3 * Math.sin(this._time * 6);
            gfx.fillColor = new Color(107, 203, 119, Math.floor(200 * pulse));
            gfx.circle(0, 0, w * 0.32);
            gfx.fill();
            gfx.fillColor = C.cream;
            gfx.circle(0, 0, w * 0.16);
            gfx.fill();
          }
        }

        /** 按格子类型画矩形 + 描边（兼容旧调用） */;
        _proto._paintTile = function _paintTile(gfx, type) {
          gfx.clear();
          this._paintTileCentered(gfx, type, 0, 0);
        }

        /** 重绘指定格子 (爆炸销毁可破坏墙后调用) */;
        _proto._repaintTile = function _repaintTile(c, r) {
          var key = c + "_" + r;
          var node = this._tileNodes.get(key);
          if (node === undefined) return;
          var cell = this._grid.getCell(c, r);
          if (cell === null) return;
          var gfx = node.getComponent(Graphics);
          if (gfx === null) return;
          this._paintTileCentered(gfx, cell.type, c, r);
        };
        _proto._createPlayerNode = function _createPlayerNode() {
          if (this._playerNode) this._playerNode.destroy();
          var node = new Node('Player');
          setNodeSize(node, CELL, CELL);
          var gfx = node.addComponent(Graphics);
          paintPlayer(gfx, this._playerState.facing, 1, false);
          if (this._gridRoot) this._gridRoot.addChild(node);else this.node.addChild(node);
          this._playerNode = node;
          this._playerGfx = gfx;
        };
        _proto._syncPlayerNode = function _syncPlayerNode() {
          if (this._playerNode === null || this._gridRoot === null) return;
          this._playerNode.setPosition(new Vec3(this._playerState.pixelX - GRID_HALF$1, GRID_HALF_Y - this._playerState.pixelY, 5));
          if (this._playerGfx) {
            this._playerGfx.clear();
            var inv = this._playerState.invincibleRemaining > 0;
            var flash = inv && Math.floor(this._time * 12) % 2 === 0;
            paintPlayer(this._playerGfx, this._playerState.facing, breatheScale(this._time), flash);
          }
        }

        // ==================== 放弹按钮 (v0.3 新增) ====================
        ;

        _proto._createBombButton = function _createBombButton(W, H) {
          var _this6 = this;
          var ins = getSafeInsets();
          if (this._bombButton) this._bombButton.destroy();
          var btn = new Node('BombButton');
          setNodeSize(btn, BOMB_BUTTON_SIZE, BOMB_BUTTON_SIZE);
          btn.setPosition(DESIGN_W / 2 - BOMB_BUTTON_SIZE / 2 - BOMB_BUTTON_MARGIN - Math.min(20, ins.right * (DESIGN_W / 430)), -DESIGN_H / 2 + BOMB_BUTTON_SIZE / 2 + SAFE_BOTTOM + 12 + Math.min(30, ins.bottom * (DESIGN_H / 932)), 20);
          var g = btn.addComponent(Graphics);
          paintBombButton(g, false, false, 0);
          btn.addComponent(UIOpacity);
          this.node.addChild(btn);
          this._bombButton = btn;
          this._bombButtonOpacity = btn.getComponent(UIOpacity);
          this._bombButtonGfx = g;
          this._bombBtnGfx2 = g;
          btn.on(Node.EventType.TOUCH_START, function () {
            _this6._btnPressed = true;
            _this6._syncBombButtonState();
          }, this);
          btn.on(Node.EventType.TOUCH_END, this._onBombButtonTap, this);
          btn.on(Node.EventType.TOUCH_CANCEL, function () {
            _this6._btnPressed = false;
            _this6._syncBombButtonState();
          }, this);
        };
        _proto._syncBombButtonState = function _syncBombButtonState() {
          if (this._bombBtnGfx2 === null) return;
          var cooling = this._playerState.bombCooldownRemaining > 0;
          this._bombBtnGfx2.clear();
          paintBombButton(this._bombBtnGfx2, this._btnPressed, cooling, this._bombHintPulse);
          if (this._bombButtonOpacity) this._bombButtonOpacity.opacity = cooling ? 160 : 255;
          this._btnPressed = false;
        };
        _proto._createJoystickHint = function _createJoystickHint() {
          if (this._joyNode) this._joyNode.destroy();
          var n = new Node('JoyHint');
          setNodeSize(n, 160, 160);
          n.setPosition(-DESIGN_W / 2 + 100, -DESIGN_H / 2 + 100 + SAFE_BOTTOM, 15);
          var g = n.addComponent(Graphics);
          paintJoystickHint(g);
          this.node.addChild(n);
          this._joyNode = n;
          this._joyGfx = g;
        };
        _proto._createMuteButton = function _createMuteButton() {
          var _this$_director9,
            _this7 = this;
          if (this._muteBtn) this._muteBtn.destroy();
          var n = new Node('MuteBtn');
          setNodeSize(n, 56, 56);
          n.setPosition(DESIGN_W / 2 - 48, DESIGN_H / 2 - SAFE_TOP - 28, 25);
          var g = n.addComponent(Graphics);
          var muted = ((_this$_director9 = this._director) == null ? void 0 : _this$_director9.save.settings.bgmMuted) === true;
          g.fillColor = new Color(255, 255, 255, 160);
          g.circle(0, 0, 26);
          g.fill();
          g.strokeColor = C.stroke;
          g.lineWidth = 2;
          g.circle(0, 0, 26);
          g.stroke();
          g.fillColor = C.text;
          g.circle(0, 0, 10);
          g.fill();
          if (muted) {
            g.strokeColor = C.berry;
            g.lineWidth = 4;
            g.moveTo(-14, -14);
            g.lineTo(14, 14);
            g.stroke();
          }
          n.on(Node.EventType.TOUCH_END, function () {
            var d = _this7._director;
            if (!d) return;
            var cur = d.save.settings.bgmMuted;
            d.setBgmMuted(!cur);
            d.setSfxMuted(!cur);
            _this7._createMuteButton();
            console.log("[GameScene] mute=" + !cur);
          }, this);
          this.node.addChild(n);
          this._muteBtn = n;
          this._muteGfx = g;
        };
        _proto._createHud = function _createHud() {
          var _this8 = this;
          if (this._hudNode) this._hudNode.destroy();
          this._hudLabels = [];
          var n = new Node('HUD');
          setNodeSize(n, DESIGN_W, HUD_H + 20);
          var ins = getSafeInsets();
          var insTop = Math.min(80, ins.top * (DESIGN_H / 932));
          n.setPosition(0, DESIGN_H / 2 - SAFE_TOP - insTop - HUD_H / 2, 20);
          var g = n.addComponent(Graphics);
          this.node.addChild(n);
          this._hudNode = n;
          this._hudGfx = g;
          var mk = function mk(text, x, y, size) {
            var ln = new Node('HL');
            setNodeSize(ln, 200, size + 10);
            ln.setPosition(x, y, 0);
            var lab = ln.addComponent(Label);
            lab.string = text;
            lab.fontSize = size;
            lab.color = C.text;
            lab.lineHeight = size + 4;
            lab.isBold = true;
            lab.horizontalAlign = Label.HorizontalAlign.CENTER;
            lab.verticalAlign = Label.VerticalAlign.CENTER;
            n.addChild(ln);
            _this8._hudLabels.push(lab);
            return lab;
          };
          // 左：生命（图标另画）+ 数字在图标旁
          mk('HP', -DESIGN_W / 2 + 200, -10, 22);
          // 中：炸弹
          mk('💣', -20, -10, 22);
          // 右：层数
          mk('LV.1', DESIGN_W / 2 - 100, -10, 26);
          this._refreshHud();
        };
        _proto._refreshHud = function _refreshHud() {
          if (!this._hudGfx) return;
          this._hudGfx.clear();
          // HUD 背景（相对节点中心）
          this._hudGfx.fillColor = C.hudBg;
          this._hudGfx.roundRect(-DESIGN_W / 2 + 8, -HUD_H / 2 - 4, DESIGN_W - 16, HUD_H - 4, 18);
          this._hudGfx.fill();
          this._hudGfx.strokeColor = C.stroke;
          this._hudGfx.lineWidth = 3;
          this._hudGfx.roundRect(-DESIGN_W / 2 + 8, -HUD_H / 2 - 4, DESIGN_W - 16, HUD_H - 4, 18);
          this._hudGfx.stroke();
          // 生命心
          var hp = this._playerState.hp;
          var maxHp = this._playerState.maxHp;
          for (var i = 0; i < maxHp; i++) {
            paintHeart(this._hudGfx, -DESIGN_W / 2 + 70 + i * 42, 0, 34, i < hp);
          }
          // 炸弹图标
          paintBombIcon(this._hudGfx, -70, 0, 16);
          if (this._hudLabels[0]) this._hudLabels[0].string = hp + "/" + maxHp;
          if (this._hudLabels[1]) {
            this._hudLabels[1].string = "\uD83D\uDCA3" + this._bombConfig.maxBombs + " \u8303\u56F4" + this._bombConfig.baseRange;
          }
          if (this._hudLabels[2]) {
            var _runController$run$la, _this$_director10, _this$_director11;
            var layer = (_runController$run$la = (_this$_director10 = this._director) == null || (_this$_director10 = _this$_director10.runController) == null || (_this$_director10 = _this$_director10.run) == null ? void 0 : _this$_director10.layerIndex) != null ? _runController$run$la : 0;
            var meta = (_this$_director11 = this._director) == null ? void 0 : _this$_director11.save.meta;
            var metaHint = meta ? " HP+" + meta.hpLevel : '';
            this._hudLabels[2].string = "LV." + (layer + 1) + metaHint;
          }
        };
        _proto._createTutorial = function _createTutorial() {
          if (this._tutorialNode) this._tutorialNode.destroy();
          var n = new Node('Tutorial');
          setNodeSize(n, DESIGN_W, 90);
          n.setPosition(0, 40, 30);
          var g = n.addComponent(Graphics);
          paintTutorialBanner(g, 280);
          var ln = new Node('T');
          setNodeSize(ln, DESIGN_W, 72);
          var lab = ln.addComponent(Label);
          lab.string = '滑动移动';
          lab.fontSize = 32;
          lab.color = new Color(255, 248, 231, 255);
          lab.isBold = true;
          lab.horizontalAlign = Label.HorizontalAlign.CENTER;
          lab.verticalAlign = Label.VerticalAlign.CENTER;
          n.addChild(ln);
          this.node.addChild(n);
          this._tutorialNode = n;
          this._tutorialLabel = lab;
          this._refreshTutorial();
        };
        _proto._refreshTutorial = function _refreshTutorial() {
          if (!this._tutorialNode || !this._tutorialLabel) return;
          if (!this._battleActive) {
            this._tutorialNode.active = false;
            return;
          }
          if (!this._tutorialMoveDone) {
            this._tutorialMode = 'move';
            this._tutorialLabel.string = '滑动移动';
            this._tutorialNode.active = true;
          } else if (!this._tutorialBombDone) {
            var elapsed = Date.now() - this._battleStartMs;
            if (elapsed > 800 && !this._tutorialBombDone) {
              this._tutorialMode = 'bomb';
              this._tutorialLabel.string = '点右下按钮放炸弹';
              this._tutorialNode.active = true;
              this._bombHintPulse = 1;
            } else {
              this._tutorialNode.active = false;
            }
          } else {
            this._tutorialNode.active = false;
            this._bombHintPulse = 0;
          }
        }

        /** 每帧重绘氛围：背景/HUD/教程脉冲/炸弹引信/敌人摇摆 */;
        _proto._repaintAmbient = function _repaintAmbient() {
          var _this$_tutorialNode;
          this._bombHintPulse = Math.max(0, this._bombHintPulse - 0.008);
          if ((_this$_tutorialNode = this._tutorialNode) != null && _this$_tutorialNode.active && this._tutorialLabel) {
            if (this._tutorialMode === 'bomb' && !this._tutorialBombDone) {
              if (Date.now() - this._battleStartMs < 15000) {
                this._tutorialLabel.string = '点右下按钮放炸弹';
              }
            }
          }
          this._refreshHud();
          this._syncBombButtonState();
          // 敌人视觉
          for (var _iterator10 = _createForOfIteratorHelperLoose(this._enemies), _step10; !(_step10 = _iterator10()).done;) {
            var _this$_enemySway$get;
            var e = _step10.value;
            var gfx = this._enemyGfx.get(e.id);
            if (!gfx) continue;
            var sway = ((_this$_enemySway$get = this._enemySway.get(e.id)) != null ? _this$_enemySway$get : 0) + 0.08;
            this._enemySway.set(e.id, sway);
            var dying = this._enemyDying.has(e.id);
            gfx.clear();
            paintEnemy(gfx, e.kind, sway, dying);
            var n = this._enemyNodes.get(e.id);
            if (n && this._gridRoot) {
              n.setPosition(e.pixelX - GRID_HALF$1, GRID_HALF_Y - e.pixelY, 4);
            }
          }
          // 炸弹视觉
          for (var _iterator11 = _createForOfIteratorHelperLoose((_this$_bombSystem$bom = (_this$_bombSystem3 = this._bombSystem) == null ? void 0 : _this$_bombSystem3.bombs) != null ? _this$_bombSystem$bom : []), _step11; !(_step11 = _iterator11()).done;) {
            var _this$_bombSystem$bom, _this$_bombSystem3;
            var _b = _step11.value;
            var key = _b.col + "_" + _b.row;
            var _gfx = this._bombGfxMap.get(key);
            var _n = this._bombNodeMap.get(key);
            if (_n && this._gridRoot) {
              _n.setPosition(_b.col * this._grid.cellPixelSize + this._grid.cellPixelSize / 2 - GRID_HALF$1, GRID_HALF_Y - (_b.row * this._grid.cellPixelSize + this._grid.cellPixelSize / 2), 6);
            }
            if (_gfx) {
              _gfx.clear();
              var fuseT = 1 - Math.max(0, Math.min(1, _b.fuseRemaining / (this._bombConfig.fuseTime || 2)));
              paintBomb(_gfx, fuseT);
            }
          }
          this._syncPlayerNode();
          // 出口脉冲已由 tile 绘制
        };
        /** 尝试在玩家当前格放弹 — §3.5 流程 */
        _proto._tryPlaceBomb = function _tryPlaceBomb() {
          var _this9 = this;
          if (this._bombSystem === null) return;
          var result = this._bombSystem.place(this._playerState.gridCol, this._playerState.gridRow, 'player', this._grid, this._playerState);
          if (result.success && result.bomb !== undefined) {
            var bomb = result.bomb;
            this._tutorialBombDone = true;
            this._bombHintPulse = 0;
            this._refreshTutorial();
            this._playerState = _extends({}, this._playerState, {
              bombCooldownRemaining: this._bombConfig.placeCooldown
            });
            // 发事件
            gameEventBus.emit(EVT_BOMB_PLACED, {
              col: bomb.col,
              row: bomb.row,
              owner: bomb.owner
            });
            // 在玩家当前格显示炸弹占位黑点 (独立节点, 方便 zIndex 控制 + 爆炸后销毁)
            this._createBombMarker(bomb.col, bomb.row);
            // 墙钟兜底：页面后台/rAF 停滞时 dt 可能长期为 0，引信不会推进
            var fuseMs = Math.max(400, this._bombConfig.fuseTime * 1000);
            var expectedId = bomb.id;
            setTimeout(function () {
              if (!_this9._ready || !_this9._battleActive || _this9._bombSystem === null) return;
              var still = _this9._bombSystem.bombs.some(function (b) {
                return b.id === expectedId;
              });
              if (!still) return;
              // 用足够大的 dt 触发该炸弹到期爆炸
              var r = _this9._bombSystem.tick(fuseMs / 1000 + 0.05, _this9._grid, _this9._playerState);
              if (r.playerDamageApplied) {
                _this9._playerState = r.playerDamageApplied.newPlayerState;
                if (r.playerDamageApplied.didDmg) {
                  gameEventBus.emit(EVT_PLAYER_DAMAGED, {
                    damage: r.playerDamageApplied.amount,
                    currentHp: _this9._playerState.hp
                  });
                }
                if (r.playerDamageApplied.died) {
                  var _this9$_director;
                  gameEventBus.emit(EVT_PLAYER_DIED, {
                    finalCol: _this9._playerState.gridCol,
                    finalRow: _this9._playerState.gridRow
                  });
                  _this9._battleActive = false;
                  (_this9$_director = _this9._director) == null || _this9$_director.onPlayerDied();
                  // 确保结算 UI 出现（防止 host 漏调）
                  if (_this9._director && _this9._director.ui && _this9._director.ui.mode !== 'settle') {
                    var s = _this9._director.runController.settlement;
                    if (s) _this9._director.ui.showSettlement({
                      coins: s.coins,
                      layerCoins: s.breakdown.layerCoins,
                      killCoins: s.breakdown.killCoins,
                      bossCoins: s.breakdown.bossCoins,
                      hpCoins: s.breakdown.hpCoins,
                      cleared: false,
                      deaths: 1
                    });
                  }
                  return;
                }
              }
              for (var _iterator12 = _createForOfIteratorHelperLoose(r.explosions), _step12; !(_step12 = _iterator12()).done;) {
                var ex = _step12.value;
                _this9._applyExplosionToEnemies(ex);
                _this9._dispatchExplosion(ex);
              }
              _this9._syncEnemyNodes();
              _this9._checkLayerProgress();
              _this9._syncBombButtonState();
            }, fuseMs);
            console.log("[GameScene] bomb placed col=" + bomb.col + " row=" + bomb.row);
          } else if (result.failureReason !== undefined) {
            // 失败: 可加提示 UI (v0.3 留日志,后续接 HUD)
            console.log("[GameScene] \u653E\u5F39\u5931\u8D25: " + result.failureReason);
          }
        }

        /** 创建炸弹占位（引信可视化） */;
        _proto._createBombMarker = function _createBombMarker(col, row) {
          if (this._gridRoot === null) return;
          var key = col + "_" + row;
          if (this._bombMarkers.has(key)) return;
          var marker = new Node("BombMarker_" + col + "_" + row);
          setNodeSize(marker, CELL, CELL);
          var px = col * CELL + CELL / 2;
          var py = row * CELL + CELL / 2;
          marker.setPosition(px - GRID_HALF$1, GRID_HALF_Y - py, 6);
          var g = marker.addComponent(Graphics);
          paintBomb(g, 0);
          this._gridRoot.addChild(marker);
          this._bombMarkers.set(key, marker);
          this._bombNodeMap.set(key, marker);
          this._bombGfxMap.set(key, g);
        }

        /** 移除指定格的炸弹占位 */;
        _proto._clearBombMarker = function _clearBombMarker(col, row) {
          var key = col + "_" + row;
          var marker = this._bombMarkers.get(key);
          if (marker !== undefined) {
            marker.destroy();
            this._bombMarkers["delete"](key);
          }
          this._bombNodeMap["delete"](key);
          this._bombGfxMap["delete"](key);
        }

        // ==================== 爆炸结果分发 ====================

        /** 把 BombTickResult.explosion 转为事件 + 重绘格子 + 实例化特效 */;
        _proto._dispatchExplosion = function _dispatchExplosion(ex) {
          // 1. 发 bomb:exploded 事件 (参数: source + range + damagedCells)
          gameEventBus.emit(EVT_BOMB_EXPLODED, {
            col: ex.sourceCol,
            row: ex.sourceRow,
            range: ex.range,
            damagedCells: ex.damagedCells
          });
          // 2. 实例化火焰十字特效 (GridRoot 下,与格子同坐标系)
          if (this._gridRoot !== null) {
            ExplosionEffect.spawn(this._gridRoot, this._grid, ex.damagedCells);
          }
          // 3. 处理可破坏墙销毁 + 掉落
          for (var _iterator13 = _createForOfIteratorHelperLoose(ex.destroyedWalls), _step13; !(_step13 = _iterator13()).done;) {
            var w = _step13.value;
            this._repaintTile(w.col, w.row);
            gameEventBus.emit(EVT_GRID_CELL_DESTROYED, {
              col: w.col,
              row: w.row,
              droppedKind: this._pickDropKindForCell(w.col, w.row)
            });
          }
          for (var _iterator14 = _createForOfIteratorHelperLoose(ex.droppedItems), _step14; !(_step14 = _iterator14()).done;) {
            var d = _step14.value;
            // 在格子上画掉落物占位色块 (后续版本替换为 sprite)
            this._paintDropIndicator(d.col, d.row, d.kind);
            gameEventBus.emit(EVT_GRID_ITEM_DROPPED, {
              col: d.col,
              row: d.row,
              kind: d.kind,
              itemId: d.itemId
            });
          }
          // 4. 处理连锁事件
          for (var _iterator15 = _createForOfIteratorHelperLoose(ex.chainTriggered), _step15; !(_step15 = _iterator15()).done;) {
            var c = _step15.value;
            gameEventBus.emit(EVT_BOMB_CHAIN_TRIGGERED, {
              sourceCol: c.sourceCol,
              sourceRow: c.sourceRow,
              targetCol: c.targetCol,
              targetRow: c.targetRow
            });
          }
          // 5. 清除中心格的炸弹占位
          //   - 销毁独立节点 (BombSystem 步骤0 已清 grid.hasBomb, 可视化占位需此处销毁, 否则残留)
          //   - 重绘 tile (还原中心格地板 / 若有掉落物补画占位)
          this._clearBombMarker(ex.sourceCol, ex.sourceRow);
          this._clearBombIndicator(ex.sourceCol, ex.sourceRow);
        }

        /** 查 grid cell 的 hasItem/itemId,给出掉落 kind 用于 cell_destroyed 事件 */;
        _proto._pickDropKindForCell = function _pickDropKindForCell(col, row) {
          var cell = this._grid.getCell(col, row);
          if (cell === null || !cell.hasItem || cell.itemId === null) return 'none';
          return cell.itemId === 'coin' ? 'coin' : 'item';
        }

        /** 在 tile 上画掉落物占位色块 */;
        _proto._paintDropIndicator = function _paintDropIndicator(col, row, kind) {
          var tileNode = this._tileNodes.get(col + "_" + row);
          if (tileNode === undefined) return;
          // 复用 tile 已有的 Graphics — 不能重复 addComponent
          var g = tileNode.getComponent(Graphics);
          if (g === null) return;
          g.circle(TILE_PIXEL_SIZE / 2, TILE_PIXEL_SIZE / 2, 10);
          g.fillColor = kind === 'coin' ? new Color(255, 215, 0, 255) : new Color(140, 230, 140, 255);
          g.fill();
        }

        /** 清除格子上的炸弹占位圆 (爆炸后) */;
        _proto._clearBombIndicator = function _clearBombIndicator(col, row) {
          // 简单做法: 重画整个 tile (BombSystem 步骤0 已清 grid.hasBomb)
          this._repaintTile(col, row);
          // 但 hasItem 在重画前要保留 → 用 cell.hasItem 决定是否再叠画掉落物
          var cell = this._grid.getCell(col, row);
          if (cell !== null && cell.hasItem && cell.itemId !== null) {
            var kind = cell.itemId === 'coin' ? 'coin' : 'item';
            this._paintDropIndicator(col, row, kind);
          }
        }

        // ==================== 输入 ====================
        ;

        _proto._registerInput = function _registerInput() {
          input.on(Input.EventType.TOUCH_START, this._onTouchStart, this);
          input.on(Input.EventType.TOUCH_MOVE, this._onTouchMove, this);
          input.on(Input.EventType.TOUCH_END, this._onTouchEnd, this);
          input.on(Input.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
        };
        _proto._unregisterInput = function _unregisterInput() {
          input.off(Input.EventType.TOUCH_START, this._onTouchStart, this);
          input.off(Input.EventType.TOUCH_MOVE, this._onTouchMove, this);
          input.off(Input.EventType.TOUCH_END, this._onTouchEnd, this);
          input.off(Input.EventType.TOUCH_CANCEL, this._onTouchEnd, this);
        };
        _proto._onTouchStart = function _onTouchStart(ev) {
          var _this$_director12;
          if ((_this$_director12 = this._director) != null && (_this$_director12 = _this$_director12.ui) != null && _this$_director12.isBlockingBattleInput()) return;
          if (!this._battleActive) return;
          if (this._btnPressed) {
            this._ignoreSwipe = true;
            return;
          }
          var loc = ev.getUILocation();
          this._touchStartX = loc.x;
          this._touchStartY = loc.y;
          this._touchActive = true;
        };
        _proto._onTouchMove = function _onTouchMove(ev) {
          if (this._ignoreSwipe) return;
          if (!this._touchActive) return;
          var loc = ev.getUILocation();
          var dir = discretizeSwipe(this._touchStartX, this._touchStartY, loc.x, loc.y, SWIPE_THRESHOLD_PX);
          this._emitDirectionIfChanged(dir);
        };
        _proto._onTouchEnd = function _onTouchEnd(_ev) {
          this._touchActive = false;
          this._ignoreSwipe = false;
          this._emitDirectionIfChanged(Direction.NONE);
          // 注: 放弹按钮的点击由按钮自身的 Node.EventType.TOUCH_END 监听 (Cocos UI 节点 hit test)
        };

        _proto._emitDirectionIfChanged = function _emitDirectionIfChanged(dir) {
          if (dir === this._lastEmittedDir) return;
          this._lastEmittedDir = dir;
          this._currentDirection = dir;
          gameEventBus.emit(EVT_INPUT_DIRECTION_CHANGED, dir);
        };
        return GameScene;
      }(Component)) || _class));

      /** 导出全局事件总线,供其他模块监听游戏事件 */
      function getGameEventBus() {
        return gameEventBus;
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/GameStateMachine.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './Idempotency.ts'], function (exports) {
  var _createClass, cclegacy, OnceFlag;
  return {
    setters: [function (module) {
      _createClass = module.createClass;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      OnceFlag = module.OnceFlag;
    }],
    execute: function () {
      exports({
        computeSettlement: computeSettlement,
        createRunState: createRunState,
        resetRunState: resetRunState
      });
      cclegacy._RF.push({}, "d8867SlUdxHF4d/oEP5N+SO", "GameStateMachine", undefined);
      var GameStateMachine = exports('GameStateMachine', /*#__PURE__*/function () {
        function GameStateMachine() {
          this._state = 'BOOT';
          this._settlementOnce = new OnceFlag();
          this._rewardOnce = new OnceFlag();
          this._runActive = false;
        }
        var _proto = GameStateMachine.prototype;
        _proto.resetToMenu = function resetToMenu() {
          this._state = 'MENU';
          this._runActive = false;
          this._settlementOnce.reset();
          this._rewardOnce.reset();
        }

        /** 再开局：局内态由调用方清；此处重置结算幂等与 run 标记 */;
        _proto.beginNewRun = function beginNewRun() {
          if (this._state !== 'MENU' && this._state !== 'SETTLEMENT' && this._state !== 'META_SHOP') {
            return {
              ok: false,
              from: this._state,
              to: this._state,
              reason: 'invalid_from_for_new_run'
            };
          }
          this._runActive = true;
          this._settlementOnce.reset();
          this._rewardOnce.reset();
          return this._go('BATTLE', 'START_NEW_RUN');
        };
        _proto.dispatch = function dispatch(ev) {
          var from = this._state;
          switch (ev.type) {
            case 'BOOT_READY':
              if (from !== 'BOOT') return this._deny(from, 'BOOT', 'already_booted');
              return this._go('MENU', ev.type);
            case 'START_NEW_RUN':
            case 'RETRY':
              return this.beginNewRun();
            case 'ENTER_LAYER':
              if (from !== 'BATTLE' && from !== 'LAYER_TRANSITION' && from !== 'SKILL_PICK') {
                return this._deny(from, 'BATTLE', 'not_in_run');
              }
              return this._go('BATTLE', ev.type);
            case 'LAYER_CLEARED':
              if (from !== 'BATTLE') return this._deny(from, 'SKILL_PICK', 'not_battle');
              // 有技能可选 → SKILL_PICK；无（满级池空）→ LAYER_TRANSITION
              return this._go('SKILL_PICK', ev.type);
            case 'BOSS_DEFEATED':
              if (from !== 'BATTLE') return this._deny(from, 'SETTLEMENT', 'not_battle');
              return this._enterSettlement('BOSS_DEFEATED');
            case 'PLAYER_DIED':
              if (from !== 'BATTLE') return this._deny(from, 'SETTLEMENT', 'not_battle');
              return this._enterSettlement('PLAYER_DIED');
            case 'SKILL_CHOSEN':
              if (from !== 'SKILL_PICK') return this._deny(from, 'LAYER_TRANSITION', 'not_skill_pick');
              return this._go('LAYER_TRANSITION', ev.type);
            case 'SETTLE_CONFIRMED':
              if (from !== 'SETTLEMENT') return this._deny(from, 'META_SHOP', 'not_settlement');
              return this._go('META_SHOP', ev.type);
            case 'OPEN_META_SHOP':
              if (from !== 'MENU' && from !== 'SETTLEMENT' && from !== 'META_SHOP') {
                return this._deny(from, 'META_SHOP', 'invalid_from');
              }
              return this._go('META_SHOP', ev.type);
            case 'BACK_TO_MENU':
              this.resetToMenu();
              return {
                ok: true,
                from: from,
                to: 'MENU',
                reason: ev.type
              };
            default:
              return this._deny(from, from, 'unknown_event');
          }
        }

        /**
         * 结算发奖入口：仅第一次返回 true。
         * 死亡与 Boss 通关都走这里，防止重复发奖。
         */;
        _proto.tryBeginSettlementRewards = function tryBeginSettlementRewards() {
          return this._rewardOnce.tryAcquire();
        };
        _proto._enterSettlement = function _enterSettlement(reason) {
          // 结算状态转移幂等：已在 SETTLEMENT 则拒绝重复
          if (this._state === 'SETTLEMENT') {
            return {
              ok: false,
              from: 'SETTLEMENT',
              to: 'SETTLEMENT',
              reason: 'settlement_already'
            };
          }
          this._settlementOnce.reset();
          this._settlementOnce.tryAcquire();
          this._runActive = false;
          return this._go('SETTLEMENT', reason);
        };
        _proto._go = function _go(to, reason) {
          var from = this._state;
          this._state = to;
          return {
            ok: true,
            from: from,
            to: to,
            reason: reason
          };
        };
        _proto._deny = function _deny(from, to, reason) {
          return {
            ok: false,
            from: from,
            to: to,
            reason: reason
          };
        };
        _createClass(GameStateMachine, [{
          key: "state",
          get: function get() {
            return this._state;
          }
        }, {
          key: "runActive",
          get: function get() {
            return this._runActive;
          }
        }, {
          key: "settlementDone",
          get: function get() {
            return this._settlementOnce.done;
          }
        }]);
        return GameStateMachine;
      }());

      /** 局内 / 局外数据边界 */

      function createRunState(seed) {
        return {
          layerIndex: 0,
          seed: seed,
          runCoins: 0,
          kills: 0,
          deaths: 0,
          skills: {},
          cleared: false
        };
      }

      /** 再开局清理：返回全新 RunState；调用方不得复用旧对象字段 */
      function resetRunState(seed) {
        return createRunState(seed);
      }
      function computeSettlement(input) {
        var layersPlayed = Math.max(0, input.run.layerIndex + 1);
        var layerCoins = layersPlayed * input.economy.coinPerLayer;
        var killCoins = Math.max(0, input.run.kills) * input.economy.coinPerKill;
        var bossCoins = input.bossKilled ? input.economy.bossBonus : 0;
        var hpCoins = Math.max(0, input.playerHpLeft) * input.economy.coinPerHpLeft;
        return {
          coins: layerCoins + killCoins + bossCoins + hpCoins,
          breakdown: {
            layerCoins: layerCoins,
            killCoins: killCoins,
            bossCoins: bossCoins,
            hpCoins: hpCoins
          }
        };
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/grid-layout.ts", ['cc'], function (exports) {
  var cclegacy;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      cclegacy._RF.push({}, "d594e58GcFKK4St3I3PIuJR", "grid-layout", undefined);
      /** grid-layout.ts — 网格布局常量（纯逻辑，无 cc，供测试与关卡生成） */
      var DESIGN_W = exports('DESIGN_W', 720);
      var DESIGN_H = exports('DESIGN_H', 1280);
      var GRID_COLS = exports('GRID_COLS', 7);
      var GRID_ROWS = exports('GRID_ROWS', 12);
      var CELL = exports('CELL', Math.floor(DESIGN_W / GRID_COLS)); // 102
      var GRID_W = exports('GRID_W', CELL * GRID_COLS);
      var GRID_H = exports('GRID_H', CELL * GRID_ROWS);
      var GRID_HALF = exports('GRID_HALF', GRID_W / 2);
      var GRID_HALF_Y = exports('GRID_HALF_Y', GRID_H / 2);
      var BOARD_PAD_Y = exports('BOARD_PAD_Y', 22);
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/GridSystem.ts", ['cc', './direction.ts'], function (exports) {
  var cclegacy, directionToDelta;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      directionToDelta = module.directionToDelta;
    }],
    execute: function () {
      cclegacy._RF.push({}, "a0b0cDQAAMAAAAAAAAAAAAD", "GridSystem", undefined);
      var CellType = exports('CellType', /*#__PURE__*/function (CellType) {
        CellType[CellType["EMPTY"] = 0] = "EMPTY";
        CellType[CellType["BREAKABLE_WALL"] = 1] = "BREAKABLE_WALL";
        CellType[CellType["SOLID_WALL"] = 2] = "SOLID_WALL";
        CellType[CellType["EXIT"] = 3] = "EXIT";
        CellType[CellType["TREASURE"] = 4] = "TREASURE";
        return CellType;
      }({}));
      var DEFAULT_GRID_CONFIG = exports('DEFAULT_GRID_CONFIG', {
        width: 7,
        height: 7,
        cellPixelSize: 48
      });

      /** 内部棋盘墙的固定坐标 (8 个,中心 (3,3) 不在列) */
      var V02_INNER_WALLS = [[1, 1], [3, 1], [5, 1], [1, 3], [5, 3], [1, 5], [3, 5], [5, 5]];

      /** v0.3 第 1 层可破坏墙参数 (设计文档 §1.5 密度表: 71% / 12 个) */
      var V03_LAYER1_BREAKABLE_COUNT = 12;
      var GridSystem = exports('GridSystem', /*#__PURE__*/function () {
        function GridSystem(config) {
          if (config === void 0) {
            config = DEFAULT_GRID_CONFIG;
          }
          this.width = void 0;
          this.height = void 0;
          this.cellPixelSize = void 0;
          this.cells = void 0;
          if (config.width <= 0 || config.height <= 0) {
            throw new Error("GridSystem: \u5BBD\u9AD8\u5FC5\u987B > 0, got " + config.width + "x" + config.height);
          }
          this.width = config.width;
          this.height = config.height;
          this.cellPixelSize = config.cellPixelSize;
          this.cells = [];
          for (var r = 0; r < this.height; r++) {
            var row = [];
            for (var c = 0; c < this.width; c++) {
              row.push({
                col: c,
                row: r,
                type: CellType.EMPTY,
                hasBomb: false,
                hasItem: false,
                itemId: null
              });
            }
            this.cells.push(row);
          }
        }

        /** 边界判定 */
        var _proto = GridSystem.prototype;
        _proto.isInBounds = function isInBounds(col, row) {
          return col >= 0 && col < this.width && row >= 0 && row < this.height;
        }

        /** 取格 (越界返 null) */;
        _proto.getCell = function getCell(col, row) {
          if (!this.isInBounds(col, row)) return null;
          return this.cells[row][col];
        }

        /**
         * 通行性判定 (技术方案 §1.4)
         * 条件: 1) 范围内  2) 类型是空地或出口  3) 无炸弹
         */;
        _proto.isPassable = function isPassable(col, row) {
          var cell = this.getCell(col, row);
          if (cell === null) return false;
          if (cell.hasBomb) return false;
          return cell.type === CellType.EMPTY || cell.type === CellType.EXIT;
        }

        /**
         * 像素坐标 → 网格坐标 (格子中心点)
         * 输入是格中心像素,返回 col,row
         */;
        _proto.pixelToGrid = function pixelToGrid(pixelX, pixelY) {
          var col = Math.floor(pixelX / this.cellPixelSize);
          var row = Math.floor(pixelY / this.cellPixelSize);
          if (!this.isInBounds(col, row)) return null;
          return {
            col: col,
            row: row
          };
        }

        /**
         * 网格坐标 → 像素中心坐标 (用于节点定位)
         */;
        _proto.gridToPixelCenter = function gridToPixelCenter(col, row) {
          return {
            x: col * this.cellPixelSize + this.cellPixelSize / 2,
            y: row * this.cellPixelSize + this.cellPixelSize / 2
          };
        }

        /**
         * 初始化 v0.2 固定地图:
         * 1. 全部清空
         * 2. 四周边框 = SOLID_WALL
         * 3. 内部 8 个棋盘位 = SOLID_WALL (中心 (3,3) 保持空地)
         * 4. 起点 3×3 区域 (中心 9 格) 显式清空 (保险)
         */;
        _proto.initV02Map = function initV02Map(startCol, startRow) {
          if (startCol === void 0) {
            startCol = 3;
          }
          if (startRow === void 0) {
            startRow = 3;
          }
          // 1. 全清
          for (var r = 0; r < this.height; r++) {
            for (var c = 0; c < this.width; c++) {
              var cell = this.cells[r][c];
              cell.type = CellType.EMPTY;
              cell.hasBomb = false;
              cell.hasItem = false;
              cell.itemId = null;
            }
          }

          // 2. 边框
          for (var i = 0; i < this.width; i++) {
            this.cells[0][i].type = CellType.SOLID_WALL;
            this.cells[this.height - 1][i].type = CellType.SOLID_WALL;
          }
          for (var _i = 0; _i < this.height; _i++) {
            this.cells[_i][0].type = CellType.SOLID_WALL;
            this.cells[_i][this.width - 1].type = CellType.SOLID_WALL;
          }

          // 3. 内部棋盘位
          for (var _i2 = 0, _V02_INNER_WALLS = V02_INNER_WALLS; _i2 < _V02_INNER_WALLS.length; _i2++) {
            var _V02_INNER_WALLS$_i = _V02_INNER_WALLS[_i2],
              col = _V02_INNER_WALLS$_i[0],
              row = _V02_INNER_WALLS$_i[1];
            if (this.isInBounds(col, row)) {
              this.cells[row][col].type = CellType.SOLID_WALL;
            }
          }

          // 4. 起点 3×3 显式清空 (v0.2 阶段这 9 格本来就是空地,但显式做一次保证未来 v0.3 不会留墙)
          for (var dr = -1; dr <= 1; dr++) {
            for (var dc = -1; dc <= 1; dc++) {
              var _cell = this.getCell(startCol + dc, startRow + dr);
              if (_cell !== null) {
                _cell.type = CellType.EMPTY;
                _cell.hasBomb = false;
              }
            }
          }
        }

        /**
         * 方向 → 下一格坐标 (基于 from)
         * 越界或不可通行返 null
         */;
        _proto.tryStep = function tryStep(fromCol, fromRow, dir) {
          var _directionToDelta = directionToDelta(dir),
            colDelta = _directionToDelta.colDelta,
            rowDelta = _directionToDelta.rowDelta;
          if (colDelta === 0 && rowDelta === 0) return null;
          var nextCol = fromCol + colDelta;
          var nextRow = fromRow + rowDelta;
          if (!this.isPassable(nextCol, nextRow)) return null;
          return {
            col: nextCol,
            row: nextRow
          };
        }

        /**
         * 初始化 v0.3 第 1 层地图:
         * - 在 v0.2 骨架 (边框 + 内部棋盘 + 起点 3×3 清空) 之上
         * - 按 §1.5 步骤 4-5 散布可破坏墙:
         *   - 候选格 = 范围内 + 当前是空地 + 非起点 3×3 周围
         *   - 起点 3×3 (9 格) 与棋盘 8 个 SOLID_WALL 不重叠 → 实际候选 49 - 32 - 9 = 8 格
         *   - v0.3 第 1 层放 12 个 (文档密度 71%) — 但候选不足 12 时放够为止 (实际 8)
         *
         * 注: §1.5 文档基于"17 格候选"是把起点 3×3 也算入候选池;此处为了"保证开局活动空间"排除起点 3×3,
         *     实际候选 8 格,第 1 层放 8 个 (≈100% 候选密度,文档 71% 数字是按 17 候选计算)
         *
         * @param startCol 起点列 (默认 3)
         * @param startRow 起点行 (默认 3)
         * @param rng 随机数生成器 (默认 Math.random,可注入用于单测)
         */;
        _proto.initV03Map = function initV03Map(startCol, startRow, rng) {
          if (startCol === void 0) {
            startCol = 3;
          }
          if (startRow === void 0) {
            startRow = 3;
          }
          if (rng === void 0) {
            rng = Math.random;
          }
          // 1-3. 先按 v0.2 规则建好骨架 (initV02Map 内部已含起点 3×3 清空)
          this.initV02Map(startCol, startRow);

          // 4. 收集候选格 (§1.5: "剩余空地按密度参数随机放置可破坏墙")
          //    起点 3×3 周围不参与 (保证开局活动空间 — §1.5 步骤 5)
          var candidates = [];
          for (var r = 0; r < this.height; r++) {
            for (var c = 0; c < this.width; c++) {
              var cell = this.cells[r][c];
              if (cell.type !== CellType.EMPTY) continue;
              if (Math.abs(c - startCol) <= 1 && Math.abs(r - startRow) <= 1) continue;
              candidates.push({
                col: c,
                row: r
              });
            }
          }

          // 5. Fisher-Yates 洗牌 + 取前 N 个
          for (var i = candidates.length - 1; i > 0; i--) {
            var j = Math.floor(rng() * (i + 1));
            var tmp = candidates[i];
            candidates[i] = candidates[j];
            candidates[j] = tmp;
          }
          var count = Math.min(V03_LAYER1_BREAKABLE_COUNT, candidates.length);
          for (var _i3 = 0; _i3 < count; _i3++) {
            var _candidates$_i = candidates[_i3],
              col = _candidates$_i.col,
              row = _candidates$_i.row;
            this.cells[row][col].type = CellType.BREAKABLE_WALL;
          }
        };
        return GridSystem;
      }());
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/Idempotency.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc'], function (exports) {
  var _createClass, cclegacy;
  return {
    setters: [function (module) {
      _createClass = module.createClass;
    }, function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      cclegacy._RF.push({}, "c4a401x2iRPPpRZ/6une5Yg", "Idempotency", undefined);
      /**
       * Idempotency.ts — 重复点击 / 重复回调 / 重复结算防护
       */

      var OnceFlag = exports('OnceFlag', /*#__PURE__*/function () {
        function OnceFlag() {
          this._done = false;
        }
        var _proto = OnceFlag.prototype;
        _proto.tryAcquire = function tryAcquire() {
          if (this._done) return false;
          this._done = true;
          return true;
        };
        _proto.reset = function reset() {
          this._done = false;
        };
        _createClass(OnceFlag, [{
          key: "done",
          get: function get() {
            return this._done;
          }
        }]);
        return OnceFlag;
      }());

      /** 按 key 去重的执行器：同一 key 只允许成功执行一次 */
      var OnceMap = exports('OnceMap', /*#__PURE__*/function () {
        function OnceMap() {
          this._map = new Map();
        }
        var _proto2 = OnceMap.prototype;
        _proto2.run = function run(key, fn) {
          if (this._map.has(key)) {
            return {
              executed: false,
              value: this._map.get(key)
            };
          }
          var v = fn();
          this._map.set(key, v);
          return {
            executed: true,
            value: v
          };
        };
        _proto2.get = function get(key) {
          return this._map.get(key);
        };
        _proto2.has = function has(key) {
          return this._map.has(key);
        };
        _proto2.clear = function clear() {
          this._map.clear();
        };
        return OnceMap;
      }());

      /** 防抖窗口（秒）：窗口内重复请求直接拒绝 */
      var CooldownGuard = exports('CooldownGuard', /*#__PURE__*/function () {
        function CooldownGuard(duration) {
          this._until = 0;
          this.duration = duration;
        }
        var _proto3 = CooldownGuard.prototype;
        _proto3.tryConsume = function tryConsume(now) {
          if (now < this._until) return false;
          this._until = now + this.duration;
          return true;
        };
        _proto3.reset = function reset() {
          this._until = 0;
        };
        return CooldownGuard;
      }());
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/InputManager.ts", ['cc', './direction.ts'], function (exports) {
  var cclegacy, Direction;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      Direction = module.Direction;
    }],
    execute: function () {
      exports('discretizeSwipe', discretizeSwipe);
      cclegacy._RF.push({}, "a0b0cDQAAUAAAAAAAAAAAAF", "InputManager", undefined);

      /** 滑动阈值 (像素),低于此视为误触 */
      var SWIPE_THRESHOLD_PX = exports('SWIPE_THRESHOLD_PX', 20);

      /**
       * 核心纯函数: 滑动坐标 → 方向
       *
       * @param startX 手指按下时的 x
       * @param startY 手指按下时的 y
       * @param currentX 当前 x (TOUCH_MOVE 时)
       * @param currentY 当前 y
       * @param threshold 阈值 (像素)
       * @returns 离散后的方向,不足阈值返 NONE
       */
      function discretizeSwipe(startX, startY, currentX, currentY, threshold) {
        if (threshold === void 0) {
          threshold = SWIPE_THRESHOLD_PX;
        }
        var dx = currentX - startX;
        var dy = currentY - startY;
        var absDx = Math.abs(dx);
        var absDy = Math.abs(dy);

        // 两轴都没超阈值 → NONE
        if (absDx < threshold && absDy < threshold) {
          return Direction.NONE;
        }

        // 取更大轴
        if (absDx > absDy) {
          return dx > 0 ? Direction.RIGHT : Direction.LEFT;
        } else if (absDy > absDx) {
          return dy > 0 ? Direction.DOWN : Direction.UP;
        } else {
          // 绝对值相等: 水平优先 (约定,可调)
          return dx > 0 ? Direction.RIGHT : Direction.LEFT;
        }
      }

      // ==================== 引擎组件层 (在 GameScene 中实例化) ====================
      // 引擎层只负责把 cc.Input 的事件转为 discretizeSwipe 调用 + 转发事件
      // 为了保持本文件可单测,不直接 import cc.* — 引擎适配在 GameScene.ts 里写

      /**
       * 引擎组件层接口约定 (实现时见 GameScene.ts):
       *
       * class InputManagerNode extends cc.Component {
       *   onLoad() {
       *     cc.Input.instance.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
       *     cc.Input.instance.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
       *     cc.Input.instance.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
       *   }
       *   onDestroy() {
       *     cc.Input.instance.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
       *     ...
       *   }
       *   onTouchStart(ev: cc.EventTouch) {
       *     this._startX = ev.getLocation().x;
       *     this._startY = ev.getLocation().y;
       *     this._active = true;
       *   }
       *   onTouchMove(ev: cc.EventTouch) {
       *     if (!this._active) return;
       *     const cur = ev.getLocation();
       *     const dir = discretizeSwipe(this._startX, this._startY, cur.x, cur.y);
       *     this._emitIfChanged(dir);
       *   }
       *   onTouchEnd(ev: cc.EventTouch) {
       *     this._active = false;
       *     this._emitIfChanged(Direction.NONE);
       *   }
       *   private _lastDir: Direction = Direction.NONE;
       *   private _emitIfChanged(dir: Direction) {
       *     if (dir === this._lastDir) return;
       *     this._lastDir = dir;
       *     cc.EventTarget.emit(EVT_INPUT_DIRECTION_CHANGED, dir);
       *   }
       * }
       */
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/LevelGenerator.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './GridSystem.ts', './Rng.ts', './grid-layout.ts'], function (exports) {
  var _createForOfIteratorHelperLoose, cclegacy, CellType, GridSystem, makeRunSeed, Rng, GRID_COLS, GRID_ROWS, CELL;
  return {
    setters: [function (module) {
      _createForOfIteratorHelperLoose = module.createForOfIteratorHelperLoose;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      CellType = module.CellType;
      GridSystem = module.GridSystem;
    }, function (module) {
      makeRunSeed = module.makeRunSeed;
      Rng = module.Rng;
    }, function (module) {
      GRID_COLS = module.GRID_COLS;
      GRID_ROWS = module.GRID_ROWS;
      CELL = module.CELL;
    }],
    execute: function () {
      exports({
        applyLevelToGrid: applyLevelToGrid,
        generateLevel: generateLevel,
        reachableCells: reachableCells,
        spawnExit: spawnExit
      });
      cclegacy._RF.push({}, "de2c1fx9sJBOKKOauwpPQRl", "LevelGenerator", undefined);
      function reachableCells(grid, startCol, startRow) {
        var seen = new Set();
        if (!grid.isInBounds(startCol, startRow)) return seen;
        var q = [[startCol, startRow]];
        seen.add(startCol + "_" + startRow);
        while (q.length) {
          var _ref = q.shift(),
            c = _ref[0],
            r = _ref[1];
          for (var _i = 0, _arr = [[0, -1], [0, 1], [-1, 0], [1, 0]]; _i < _arr.length; _i++) {
            var _arr$_i = _arr[_i],
              dc = _arr$_i[0],
              dr = _arr$_i[1];
            var nc = c + dc;
            var nr = r + dr;
            var key = nc + "_" + nr;
            if (seen.has(key)) continue;
            var cell = grid.getCell(nc, nr);
            if (!cell) continue;
            if (cell.type === CellType.EMPTY || cell.type === CellType.EXIT || cell.type === CellType.BREAKABLE_WALL) {
              seen.add(key);
              q.push([nc, nr]);
            }
          }
        }
        return seen;
      }
      function snapshotGrid(grid) {
        return grid.cells.map(function (row) {
          return row.map(function (c) {
            return c.type;
          });
        });
      }
      function emptySpots(grid, rng, avoid) {
        var out = [];
        for (var r = 0; r < grid.height; r++) {
          for (var c = 0; c < grid.width; c++) {
            var cell = grid.getCell(c, r);
            if (!cell) continue;
            if (cell.type !== CellType.EMPTY) continue;
            if (avoid.has(c + "_" + r)) continue;
            out.push({
              col: c,
              row: r
            });
          }
        }
        return rng.shuffle(out);
      }
      function generateLevel(runSeed, layerIndex, config) {
        var layerCfg = config.layers[Math.min(layerIndex, config.layers.length - 1)];
        var layerSeed = makeRunSeed(runSeed, layerIndex);
        var rng = new Rng(layerSeed);
        var grid = new GridSystem({
          width: GRID_COLS,
          height: GRID_ROWS,
          cellPixelSize: CELL
        });
        var startCol = Math.min(config.startCol, GRID_COLS - 2);
        var startRow = Math.min(config.startRow, GRID_ROWS - 2);
        var notes = [];
        var repaired = false;

        // 边框 SOLID
        for (var i = 0; i < grid.width; i++) {
          grid.cells[0][i].type = CellType.SOLID_WALL;
          grid.cells[grid.height - 1][i].type = CellType.SOLID_WALL;
        }
        for (var _i2 = 0; _i2 < grid.height; _i2++) {
          grid.cells[_i2][0].type = CellType.SOLID_WALL;
          grid.cells[_i2][grid.width - 1].type = CellType.SOLID_WALL;
        }

        // 竖长场：不使用 7×7 棋盘格密墙，仅少量内柱（偶数列/偶数行稀疏）
        for (var r = 2; r < grid.height - 2; r += 3) {
          for (var c = 2; c < grid.width - 2; c += 3) {
            if (Math.abs(c - startCol) <= 1 && Math.abs(r - startRow) <= 1) continue;
            if (rng.chance(0.45)) grid.cells[r][c].type = CellType.SOLID_WALL;
          }
        }

        // 出生点 3×3 清空
        for (var dr = -1; dr <= 1; dr++) {
          for (var dc = -1; dc <= 1; dc++) {
            var cell = grid.getCell(startCol + dc, startRow + dr);
            if (cell) cell.type = CellType.EMPTY;
          }
        }
        var avoid = new Set();
        for (var _dr = -1; _dr <= 1; _dr++) {
          for (var _dc = -1; _dc <= 1; _dc++) avoid.add(startCol + _dc + "_" + (startRow + _dr));
        }

        // 可破坏墙：优先分布在上半场
        var wallSpots = emptySpots(grid, rng, avoid).filter(function (p) {
          return p.row < startRow;
        });
        // 7×12 面积 84：可破坏墙数量 = 配表 breakableCount，上限为候选格
        var wallCount = Math.min(Math.max(layerCfg.breakableCount, 8), wallSpots.length);
        for (var _i3 = 0; _i3 < wallCount; _i3++) {
          var _wallSpots$_i = wallSpots[_i3],
            col = _wallSpots$_i.col,
            row = _wallSpots$_i.row;
          grid.cells[row][col].type = CellType.BREAKABLE_WALL;
        }

        // D-GAP-05：L1 必 1 宝箱
        if (layerIndex === 0) {
          var tSpots = emptySpots(grid, rng, avoid).filter(function (p) {
            return p.row < startRow - 2;
          });
          if (tSpots[0]) {
            var tc = grid.getCell(tSpots[0].col, tSpots[0].row);
            if (tc) tc.type = CellType.TREASURE;
          }
        }
        var reach = reachableCells(grid, startCol, startRow);
        if (reach.size < 12) {
          repaired = true;
          notes.push("reach_small:" + reach.size);
          for (var _iterator = _createForOfIteratorHelperLoose(reach), _step; !(_step = _iterator()).done;) {
            var key = _step.value;
            var _key$split$map = key.split('_').map(Number),
              _c = _key$split$map[0],
              _r = _key$split$map[1];
            var _cell = grid.getCell(_c, _r);
            if (_cell && _cell.type === CellType.BREAKABLE_WALL) _cell.type = CellType.EMPTY;
          }
        }
        var enemySpots = emptySpots(grid, rng, avoid).filter(function (p) {
          return reach.has(p.col + "_" + p.row);
        }).filter(function (p) {
          return p.row <= startRow - 2 || layerCfg.isBossLayer;
        });
        var enemies = [];
        var eid = 0;
        if (layerCfg.isBossLayer) {
          var _enemySpots$;
          var spot = (_enemySpots$ = enemySpots[0]) != null ? _enemySpots$ : {
            col: startCol,
            row: 2
          };
          var _cell2 = grid.getCell(spot.col, spot.row);
          if (_cell2 && _cell2.type !== CellType.SOLID_WALL) _cell2.type = CellType.EMPTY;
          var base = config.enemyBase.boss;
          enemies.push({
            id: "boss_" + layerIndex,
            kind: 'boss',
            col: spot.col,
            row: spot.row,
            hp: Math.ceil(base.hp * layerCfg.hpMult),
            moveSpeed: base.speed * layerCfg.speedMult,
            damage: layerCfg.damage
          });
        } else {
          var pool = enemySpots;
          if (layerIndex === 0) {
            // 教学：敌人放在玩家上方 2~3 格
            var prefer = [[startCol, startRow - 2], [startCol, startRow - 3], [startCol - 2, startRow - 2], [startCol + 2, startRow - 2], [startCol, startRow - 4]];
            var forced = [];
            for (var _i4 = 0, _prefer = prefer; _i4 < _prefer.length; _i4++) {
              var _prefer$_i = _prefer[_i4],
                _c2 = _prefer$_i[0],
                _r2 = _prefer$_i[1];
              var _cell3 = grid.getCell(_c2, _r2);
              if (!_cell3 || _cell3.type === CellType.SOLID_WALL) continue;
              if (_cell3.type === CellType.BREAKABLE_WALL) _cell3.type = CellType.EMPTY;
              if (grid.isPassable(_c2, _r2)) forced.push({
                col: _c2,
                row: _r2
              });
              if (forced.length >= 1) break;
            }
            if (forced.length) pool = forced.concat(enemySpots);
          }
          var cursor = 0;
          for (var _iterator2 = _createForOfIteratorHelperLoose(layerCfg.enemies), _step2; !(_step2 = _iterator2()).done;) {
            var spec = _step2.value;
            var _base = config.enemyBase[spec.kind];
            for (var _i5 = 0; _i5 < spec.count && cursor < pool.length; _i5++, cursor++) {
              var _spot = pool[cursor];
              enemies.push({
                id: "e_" + layerIndex + "_" + eid++,
                kind: spec.kind,
                col: _spot.col,
                row: _spot.row,
                hp: Math.max(1, Math.ceil(_base.hp * layerCfg.hpMult)),
                moveSpeed: _base.speed * layerCfg.speedMult,
                patrolSpeed: spec.kind === 'chase' ? 1.5 * layerCfg.speedMult : undefined,
                damage: layerCfg.damage
              });
            }
          }
        }
        var finalReach = reachableCells(grid, startCol, startRow);
        if (finalReach.size < 8) {
          repaired = true;
          notes.push('forced_open_corridor');
          for (var _c3 = 1; _c3 < grid.width - 1; _c3++) {
            var _cell4 = grid.getCell(_c3, startRow);
            if (_cell4 && _cell4.type !== CellType.SOLID_WALL) _cell4.type = CellType.EMPTY;
          }
        }
        return {
          seed: runSeed,
          layerSeed: layerSeed,
          layerIndex: layerIndex,
          gridSnapshot: snapshotGrid(grid),
          enemies: enemies,
          startCol: startCol,
          startRow: startRow,
          isBossLayer: layerCfg.isBossLayer,
          repaired: repaired,
          repairNotes: notes
        };
      }
      function applyLevelToGrid(grid, level) {
        for (var r = 0; r < grid.height; r++) {
          for (var c = 0; c < grid.width; c++) {
            var _level$gridSnapshot$r, _level$gridSnapshot$r2;
            var cell = grid.cells[r][c];
            var t = (_level$gridSnapshot$r = (_level$gridSnapshot$r2 = level.gridSnapshot[r]) == null ? void 0 : _level$gridSnapshot$r2[c]) != null ? _level$gridSnapshot$r : CellType.EMPTY;
            cell.type = t;
            cell.hasBomb = false;
            cell.hasItem = false;
            cell.itemId = null;
          }
        }
      }
      function spawnExit(grid, rng, startCol, startRow) {
        var spots = emptySpots(grid, rng, new Set([startCol + "_" + startRow]));
        var reach = reachableCells(grid, startCol, startRow);
        for (var _iterator3 = _createForOfIteratorHelperLoose(spots), _step3; !(_step3 = _iterator3()).done;) {
          var s = _step3.value;
          if (grid.isPassable(s.col, s.row) && reach.has(s.col + "_" + s.row)) {
            var cell = grid.getCell(s.col, s.row);
            if (cell) cell.type = CellType.EXIT;
            return s;
          }
        }
        // 兜底：任意可达空地
        for (var _iterator4 = _createForOfIteratorHelperLoose(spots), _step4; !(_step4 = _iterator4()).done;) {
          var _s = _step4.value;
          if (reach.has(_s.col + "_" + _s.row)) {
            var _cell5 = grid.getCell(_s.col, _s.row);
            if (_cell5) {
              _cell5.type = CellType.EXIT;
              return _s;
            }
          }
        }
        return null;
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/main", ['./BombSystem.ts', './ExplosionEffect.ts', './GameScene.ts', './GridSystem.ts', './InputManager.ts', './PlayerController.ts', './Analytics.ts', './AudioManager.ts', './EnemySystem.ts', './GameDirector.ts', './GameStateMachine.ts', './Idempotency.ts', './LevelGenerator.ts', './MetaProgression.ts', './PlatformAdapter.ts', './Rng.ts', './RunController.ts', './SaveSystem.ts', './SkillSystem.ts', './grid-layout.ts', './skill-helpers.ts', './wx-bridge.ts', './FlowUI.ts', './VisualTheme.ts', './direction.ts', './event-constants.ts'], function () {
  return {
    setters: [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    execute: function () {}
  };
});

System.register("chunks:///_virtual/MetaProgression.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc'], function (exports) {
  var _extends, cclegacy;
  return {
    setters: [function (module) {
      _extends = module.extends;
    }, function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      exports({
        applyUpgrade: applyUpgrade,
        canUpgrade: canUpgrade,
        defaultMetaConfig: defaultMetaConfig,
        listUpgradeOffers: listUpgradeOffers,
        pushRunRecord: pushRunRecord,
        resolveRunConfigs: resolveRunConfigs,
        upgradeCost: upgradeCost
      });
      cclegacy._RF.push({}, "16d092uS4pLyomxUNhzrigp", "MetaProgression", undefined);
      /**
       * MetaProgression.ts — 局外成长（金币升级 → 影响下一局）
       */
      function defaultMetaConfig() {
        return {
          upgrades: [{
            id: 'hpLevel',
            name: '生命强化',
            maxLevel: 7,
            perLevel: 1,
            costAt: function costAt(l) {
              return 30 + l * 20;
            }
          }, {
            id: 'speedLevel',
            name: '身法强化',
            maxLevel: 7,
            perLevel: 0.2,
            costAt: function costAt(l) {
              return 40 + l * 25;
            }
          }, {
            id: 'maxBombLevel',
            name: '炸弹工坊·上限',
            maxLevel: 3,
            perLevel: 1,
            costAt: function costAt(l) {
              return 80 + l * 60;
            }
          }, {
            id: 'rangeLevel',
            name: '炸弹工坊·范围',
            maxLevel: 3,
            perLevel: 1,
            costAt: function costAt(l) {
              return 70 + l * 50;
            }
          }]
        };
      }
      function upgradeCost(def, currentLevel) {
        return def.costAt(currentLevel);
      }
      function canUpgrade(def, meta, coins) {
        var lv = meta[def.id];
        return lv < def.maxLevel && coins >= def.costAt(lv);
      }
      function applyUpgrade(meta, def) {
        var _extends2;
        if (meta[def.id] >= def.maxLevel) return _extends({}, meta);
        return _extends({}, meta, (_extends2 = {}, _extends2[def.id] = meta[def.id] + 1, _extends2));
      }

      /** 合并 meta + 局内技能 → 开局有效配置 */
      function resolveRunConfigs(basePlayer, baseBomb, meta, skills, metaCfg) {
        var _basePlayer$bombDamag, _basePlayer$bombCoold;
        if (metaCfg === void 0) {
          metaCfg = defaultMetaConfig();
        }
        var byId = new Map(metaCfg.upgrades.map(function (u) {
          return [u.id, u];
        }));
        var hpUp = byId.get('hpLevel');
        var spUp = byId.get('speedLevel');
        var mbUp = byId.get('maxBombLevel');
        var rgUp = byId.get('rangeLevel');
        var hp = basePlayer.baseHp + (hpUp ? hpUp.perLevel * meta.hpLevel : 0) + skills.maxHpBonus;
        var speed = basePlayer.moveSpeed + (spUp ? spUp.perLevel * meta.speedLevel : 0) + skills.moveSpeedBonus;
        var maxBombs = baseBomb.maxBombs + (mbUp ? mbUp.perLevel * meta.maxBombLevel : 0) + skills.maxBombBonus;
        var range = baseBomb.baseRange + (rgUp ? rgUp.perLevel * meta.rangeLevel : 0) + skills.rangeBonus;
        var playerDamage = (_basePlayer$bombDamag = basePlayer.bombDamage) != null ? _basePlayer$bombDamag : baseBomb.baseDamage;
        var playerCd = (_basePlayer$bombCoold = basePlayer.bombCooldown) != null ? _basePlayer$bombCoold : baseBomb.placeCooldown;
        return {
          player: _extends({}, basePlayer, {
            baseHp: hp,
            moveSpeed: speed,
            maxBombs: maxBombs,
            bombRange: range,
            bombDamage: playerDamage + skills.damageBonus,
            // 14号：冷却下限 0.1s
            bombCooldown: Math.max(0.1, playerCd + skills.cooldownBonus)
          }),
          bomb: _extends({}, baseBomb, {
            maxBombs: maxBombs,
            baseRange: range,
            baseDamage: baseBomb.baseDamage + skills.damageBonus,
            // 14号：引信下限 0.8s
            fuseTime: Math.max(0.8, baseBomb.fuseTime + skills.fuseBonus),
            placeCooldown: Math.max(0.1, baseBomb.placeCooldown + skills.cooldownBonus),
            // 连锁立即
            chainDelay: skills.chainInstant ? 0 : baseBomb.chainDelay
          })
        };
      }
      function listUpgradeOffers(meta, coins, cfg) {
        if (cfg === void 0) {
          cfg = defaultMetaConfig();
        }
        return cfg.upgrades.map(function (u) {
          return {
            id: u.id,
            name: u.name,
            level: meta[u.id],
            maxLevel: u.maxLevel,
            cost: u.costAt(meta[u.id]),
            affordable: canUpgrade(u, meta, coins)
          };
        });
      }
      function pushRunRecord(save, record) {
        var recentRuns = [].concat(save.recentRuns, [record]).slice(-20);
        return _extends({}, save, {
          recentRuns: recentRuns
        });
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/PlatformAdapter.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './wx-bridge.ts'], function (exports) {
  var _asyncToGenerator, _regeneratorRuntime, cclegacy, wxAvailable, wxSetStorage, wxGetStorage;
  return {
    setters: [function (module) {
      _asyncToGenerator = module.asyncToGenerator;
      _regeneratorRuntime = module.regeneratorRuntime;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      wxAvailable = module.wxAvailable;
      wxSetStorage = module.wxSetStorage;
      wxGetStorage = module.wxGetStorage;
    }],
    execute: function () {
      exports({
        createPlatformAdapter: createPlatformAdapter,
        tryGrantReward: tryGrantReward
      });
      cclegacy._RF.push({}, "6645cF/jatAZb9B/oVXLEKp", "PlatformAdapter", undefined);
      /**
       * 浏览器/测试用适配器：广告与分享明确不可用，不伪装成功。
       */
      var BrowserPlatformAdapter = exports('BrowserPlatformAdapter', /*#__PURE__*/function () {
        function BrowserPlatformAdapter() {
          this.name = 'browser';
          this._mem = new Map();
          this._rewardKeys = new Set();
        }
        var _proto = BrowserPlatformAdapter.prototype;
        _proto.adsAvailable = function adsAvailable() {
          return false;
        };
        _proto.showRewardedAd = /*#__PURE__*/function () {
          var _showRewardedAd = _asyncToGenerator( /*#__PURE__*/_regeneratorRuntime().mark(function _callee(req) {
            return _regeneratorRuntime().wrap(function _callee$(_context) {
              while (1) switch (_context.prev = _context.next) {
                case 0:
                  if (!this._rewardKeys.has(req.key)) {
                    _context.next = 2;
                    break;
                  }
                  return _context.abrupt("return", {
                    status: 'duplicate',
                    rewardable: false,
                    error: 'duplicate_reward_key'
                  });
                case 2:
                  return _context.abrupt("return", {
                    status: 'unavailable',
                    rewardable: false,
                    error: 'ads_not_configured'
                  });
                case 3:
                case "end":
                  return _context.stop();
              }
            }, _callee, this);
          }));
          function showRewardedAd(_x) {
            return _showRewardedAd.apply(this, arguments);
          }
          return showRewardedAd;
        }();
        _proto.shareAvailable = function shareAvailable() {
          return false;
        };
        _proto.share = /*#__PURE__*/function () {
          var _share = _asyncToGenerator( /*#__PURE__*/_regeneratorRuntime().mark(function _callee2() {
            return _regeneratorRuntime().wrap(function _callee2$(_context2) {
              while (1) switch (_context2.prev = _context2.next) {
                case 0:
                  return _context2.abrupt("return", {
                    status: 'unavailable',
                    rewardable: false,
                    error: 'share_not_available'
                  });
                case 1:
                case "end":
                  return _context2.stop();
              }
            }, _callee2);
          }));
          function share() {
            return _share.apply(this, arguments);
          }
          return share;
        }();
        _proto.leaderboardAvailable = function leaderboardAvailable() {
          return false;
        };
        _proto.setStorage = function setStorage(key, value) {
          this._mem.set(key, value);
          try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
          } catch (_unused) {
            /* ignore */
          }
        };
        _proto.getStorage = function getStorage(key) {
          if (this._mem.has(key)) return this._mem.get(key);
          try {
            if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
          } catch (_unused2) {
            /* ignore */
          }
          return null;
        }

        /** 测试桩：仅测试代码调用，禁止接到正式 UI */;
        _proto.__testOnly_markRewardIssued = function __testOnly_markRewardIssued(key) {
          this._rewardKeys.add(key);
        };
        _proto.__testOnly_isRewardIssued = function __testOnly_isRewardIssued(key) {
          return this._rewardKeys.has(key);
        };
        return BrowserPlatformAdapter;
      }());

      /**
       * 微信适配器骨架：动态 require wx，缺失时全部 unavailable。
       * 真实广告位 ID 未配置时 adsAvailable=false。
       */
      var WeChatPlatformAdapter = exports('WeChatPlatformAdapter', /*#__PURE__*/function () {
        function WeChatPlatformAdapter(adUnitId) {
          if (adUnitId === void 0) {
            adUnitId = null;
          }
          this.name = 'wechat';
          this._rewardKeys = new Set();
          this.adUnitId = adUnitId;
        } // 统一经 wx-bridge 探测，业务不直接摸 globalThis.wx
        var _proto2 = WeChatPlatformAdapter.prototype;
        _proto2.adsAvailable = function adsAvailable() {
          return wxAvailable() && !!this.adUnitId && false; // 真实 createRewardedVideoAd 未配置
        };

        _proto2.showRewardedAd = /*#__PURE__*/function () {
          var _showRewardedAd2 = _asyncToGenerator( /*#__PURE__*/_regeneratorRuntime().mark(function _callee3(req) {
            return _regeneratorRuntime().wrap(function _callee3$(_context3) {
              while (1) switch (_context3.prev = _context3.next) {
                case 0:
                  if (!this._rewardKeys.has(req.key)) {
                    _context3.next = 2;
                    break;
                  }
                  return _context3.abrupt("return", {
                    status: 'duplicate',
                    rewardable: false
                  });
                case 2:
                  if (this.adsAvailable()) {
                    _context3.next = 4;
                    break;
                  }
                  return _context3.abrupt("return", {
                    status: 'unavailable',
                    rewardable: false,
                    error: 'wechat_ads_unavailable'
                  });
                case 4:
                  return _context3.abrupt("return", {
                    status: 'unavailable',
                    rewardable: false,
                    error: 'ad_unit_not_verified'
                  });
                case 5:
                case "end":
                  return _context3.stop();
              }
            }, _callee3, this);
          }));
          function showRewardedAd(_x2) {
            return _showRewardedAd2.apply(this, arguments);
          }
          return showRewardedAd;
        }();
        _proto2.shareAvailable = function shareAvailable() {
          return wxAvailable();
        };
        _proto2.share = /*#__PURE__*/function () {
          var _share2 = _asyncToGenerator( /*#__PURE__*/_regeneratorRuntime().mark(function _callee4() {
            return _regeneratorRuntime().wrap(function _callee4$(_context4) {
              while (1) switch (_context4.prev = _context4.next) {
                case 0:
                  if (this.shareAvailable()) {
                    _context4.next = 2;
                    break;
                  }
                  return _context4.abrupt("return", {
                    status: 'unavailable',
                    rewardable: false
                  });
                case 2:
                  return _context4.abrupt("return", {
                    status: 'unavailable',
                    rewardable: false,
                    error: 'share_requires_login_config'
                  });
                case 3:
                case "end":
                  return _context4.stop();
              }
            }, _callee4, this);
          }));
          function share() {
            return _share2.apply(this, arguments);
          }
          return share;
        }();
        _proto2.leaderboardAvailable = function leaderboardAvailable() {
          return false;
        };
        _proto2.setStorage = function setStorage(key, value) {
          if (wxSetStorage(key, value)) return;
          try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
          } catch (_unused3) {
            /* ignore */
          }
        };
        _proto2.getStorage = function getStorage(key) {
          var fromWx = wxGetStorage(key);
          if (fromWx !== null) return fromWx;
          try {
            if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
          } catch (_unused4) {
            /* ignore */
          }
          return null;
        };
        return WeChatPlatformAdapter;
      }());
      function createPlatformAdapter(prefer) {
        if (prefer === void 0) {
          prefer = 'browser';
        }
        if (prefer === 'wechat') return new WeChatPlatformAdapter(null);
        return new BrowserPlatformAdapter();
      }

      /**
       * 发奖门闩：只有 rewardable 才允许调用 grant，且 key 只成功一次。
       */
      function tryGrantReward(once, result) {
        if (!result.rewardable) return false;
        return once.tryAcquire();
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/PlayerController.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './direction.ts'], function (exports) {
  var _extends, cclegacy, Direction;
  return {
    setters: [function (module) {
      _extends = module.extends;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      Direction = module.Direction;
    }],
    execute: function () {
      exports({
        createPlayerState: createPlayerState,
        takeDamage: takeDamage,
        tick: tick
      });
      cclegacy._RF.push({}, "a0b0cDQAAQAAAAAAAAAAAAE", "PlayerController", undefined);

      /** 角色完整状态 (对外暴露,引擎组件可读) */

      /** 玩家配置 (从 player-config.json 读；炸弹相关字段供局外成长/技能合并) */

      /** 到达阈值 (距离平方小于此值视为到达) */
      var ARRIVAL_DIST_SQ = 0.01;

      /** tick 返回值: 新状态 + 副作用标记 */

      /**
       * 从配置创建初始状态
       */
      function createPlayerState(config) {
        var startPixelX = config.startCol * config.cellPixelSize + config.cellPixelSize / 2;
        var startPixelY = config.startRow * config.cellPixelSize + config.cellPixelSize / 2;
        return {
          gridCol: config.startCol,
          gridRow: config.startRow,
          pixelX: startPixelX,
          pixelY: startPixelY,
          facing: Direction.DOWN,
          isMoving: false,
          targetCol: config.startCol,
          targetRow: config.startRow,
          targetPixelX: startPixelX,
          targetPixelY: startPixelY,
          moveSpeed: config.moveSpeed,
          hp: config.baseHp,
          maxHp: config.baseHp,
          invincibleRemaining: 0,
          invincibleDuration: config.invincibleDuration,
          bombCooldownRemaining: 0
        };
      }

      /**
       * 内部: 推进一帧的像素插值
       * 假设当前 state.pixel 已知,state.isMoving=true,state.targetPixel 已知
       * 返回: { state (可能是已到达/未到达), arrivedThisFrame (是否刚到新格) }
       */
      function advanceInterpolation(state, dt, grid) {
        var speedPerSec = state.moveSpeed * grid.cellPixelSize;
        var dx = state.targetPixelX - state.pixelX;
        var dy = state.targetPixelY - state.pixelY;
        var distSq = dx * dx + dy * dy;

        // 已在目标 (corner case: 设置了 isMoving=true 但 distSq=0)
        if (distSq < ARRIVAL_DIST_SQ) {
          return {
            state: _extends({}, state, {
              pixelX: state.targetPixelX,
              pixelY: state.targetPixelY,
              gridCol: state.targetCol,
              gridRow: state.targetRow,
              isMoving: false
            }),
            arrivedThisFrame: state.gridCol !== state.targetCol || state.gridRow !== state.targetRow
          };
        }
        var dist = Math.sqrt(distSq);
        var stepDist = speedPerSec * dt;
        if (stepDist >= dist) {
          // 这一步会跨过目标 → 强制对齐
          return {
            state: _extends({}, state, {
              pixelX: state.targetPixelX,
              pixelY: state.targetPixelY,
              gridCol: state.targetCol,
              gridRow: state.targetRow,
              isMoving: false
            }),
            arrivedThisFrame: true
          };
        }

        // 正常推进
        var ratio = stepDist / dist;
        return {
          state: _extends({}, state, {
            pixelX: state.pixelX + dx * ratio,
            pixelY: state.pixelY + dy * ratio,
            isMoving: true
          }),
          arrivedThisFrame: false
        };
      }

      /**
       * 角色状态推进一帧 (纯函数)
       *
       * @param state 当前状态
       * @param dt 帧间隔 (秒)
       * @param direction 输入方向 (NONE = 静止)
       * @param grid 网格系统
       */
      function tick(state, dt, direction, grid) {
        // 0. 防御: dt 负数或 NaN → 不动
        if (!Number.isFinite(dt) || dt <= 0) {
          return {
            state: state,
            arrivedNewCell: false
          };
        }
        var next = _extends({}, state, {
          invincibleRemaining: Math.max(0, state.invincibleRemaining - dt),
          bombCooldownRemaining: Math.max(0, state.bombCooldownRemaining - dt)
        });

        // 标记: 第一步插值时是否刚到达新格 (供后续返回值使用)
        var justArrivedInInterpolation = false;

        // 1. 正在移动中 → 推进插值
        if (next.isMoving) {
          var r = advanceInterpolation(next, dt, grid);
          next = r.state;
          if (!next.isMoving) {
            // 刚到达 → 看是否还能立刻走下一格 (实现"长按持续移动")
            justArrivedInInterpolation = r.arrivedThisFrame;
            // 不 return,继续到 step 2
          } else {
            // 还在插值中 → 本帧不接收新方向
            return {
              state: next,
              arrivedNewCell: false
            };
          }
        }

        // 2. 静止 + 方向有效 → 启动移动 (同帧推进 dt 距离,避免 1 帧延迟)
        if (!next.isMoving && direction !== Direction.NONE) {
          // tryStep: 查 grid.isPassable
          var _import_directionDelt = import_directionDelta(direction),
            colDelta = _import_directionDelt.colDelta,
            rowDelta = _import_directionDelt.rowDelta;
          if (colDelta !== 0 || rowDelta !== 0) {
            var nextCol = next.gridCol + colDelta;
            var nextRow = next.gridRow + rowDelta;
            if (grid.isPassable(nextCol, nextRow)) {
              var target = grid.gridToPixelCenter(nextCol, nextRow);
              // 启动移动
              var started = _extends({}, next, {
                isMoving: true,
                targetCol: nextCol,
                targetRow: nextRow,
                targetPixelX: target.x,
                targetPixelY: target.y,
                facing: direction
              });
              // 同帧推进一帧 (保持 4 格/秒)
              var _r = advanceInterpolation(started, dt, grid);
              return {
                state: _r.state,
                arrivedNewCell: _r.arrivedThisFrame
              };
            }
          }
        }

        // 3. 没移动 (原状态保持 / 撞墙 / 方向 NONE)
        // 但如果本帧插值阶段刚到达新格 → 也算 arrived
        return {
          state: next,
          arrivedNewCell: justArrivedInInterpolation
        };
      }

      // 内部辅助: 避免循环依赖,用最简 switch
      function import_directionDelta(dir) {
        switch (dir) {
          case Direction.UP:
            return {
              colDelta: 0,
              rowDelta: -1
            };
          case Direction.DOWN:
            return {
              colDelta: 0,
              rowDelta: 1
            };
          case Direction.LEFT:
            return {
              colDelta: -1,
              rowDelta: 0
            };
          case Direction.RIGHT:
            return {
              colDelta: 1,
              rowDelta: 0
            };
          case Direction.NONE:
          default:
            return {
              colDelta: 0,
              rowDelta: 0
            };
        }
      }

      /**
       * 角色受击 (纯函数)
       *
       * 设计输入: 技术方案 §2.5 自伤判定
       * - 受击无敌期间 (invincibleRemaining > 0) 不扣血,原样返回
       * - 否则扣血,并进入 invincibleDuration 秒受击无敌
       * - hp 归 0 → died = true (触发死亡流程)
       *
       * 事件由调用方 (GameScene) 根据返回值发出,本纯逻辑层不触碰事件总线。
       *
       * @returns 新状态 + 本次是否致死
       */
      function takeDamage(state, amount) {
        if (state.invincibleRemaining > 0) {
          return {
            state: state,
            died: false
          };
        }
        var newHp = state.hp - amount;
        var died = newHp <= 0;
        return {
          state: _extends({}, state, {
            hp: Math.max(0, newHp),
            invincibleRemaining: state.invincibleDuration
          }),
          died: died
        };
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/Rng.ts", ['cc'], function (exports) {
  var cclegacy;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      exports('makeRunSeed', makeRunSeed);
      cclegacy._RF.push({}, "721b0p7OCNOwbgxxI10mR8i", "Rng", undefined);
      /**
       * Rng.ts — 可复现伪随机（关卡 seed）
       * 纯逻辑，无 cc 依赖。
       */
      var Rng = exports('Rng', /*#__PURE__*/function () {
        function Rng(seed) {
          this._s = void 0;
          this._s = typeof seed === 'string' ? Rng.hashString(seed) : seed >>> 0;
          if (this._s === 0) this._s = 0x9e3779b9;
        }
        Rng.hashString = function hashString(s) {
          var h = 2166136261 >>> 0;
          for (var i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
          }
          return h >>> 0;
        }

        /** [0,1) */;
        var _proto = Rng.prototype;
        _proto.next = function next() {
          // mulberry32
          this._s = this._s + 0x6d2b79f5 >>> 0;
          var t = this._s;
          t = Math.imul(t ^ t >>> 15, t | 1);
          t ^= t + Math.imul(t ^ t >>> 7, t | 61);
          return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
        _proto["int"] = function int(minInclusive, maxExclusive) {
          if (maxExclusive <= minInclusive) return minInclusive;
          return minInclusive + Math.floor(this.next() * (maxExclusive - minInclusive));
        };
        _proto.pick = function pick(arr) {
          return arr[this["int"](0, arr.length)];
        };
        _proto.shuffle = function shuffle(arr) {
          for (var i = arr.length - 1; i > 0; i--) {
            var j = this["int"](0, i + 1);
            var t = arr[i];
            arr[i] = arr[j];
            arr[j] = t;
          }
          return arr;
        };
        _proto.chance = function chance(p) {
          return this.next() < p;
        };
        return Rng;
      }());
      function makeRunSeed(baseSeed, layer) {
        return Rng.hashString(String(baseSeed) + ":L" + layer);
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/RunController.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './GameStateMachine.ts', './LevelGenerator.ts', './skill-helpers.ts', './Rng.ts'], function (exports) {
  var _extends, _createClass, cclegacy, createRunState, computeSettlement, GameStateMachine, generateLevel, SkillSystemHelpers, Rng;
  return {
    setters: [function (module) {
      _extends = module.extends;
      _createClass = module.createClass;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      createRunState = module.createRunState;
      computeSettlement = module.computeSettlement;
      GameStateMachine = module.GameStateMachine;
    }, function (module) {
      generateLevel = module.generateLevel;
    }, function (module) {
      SkillSystemHelpers = module.SkillSystemHelpers;
    }, function (module) {
      Rng = module.Rng;
    }],
    execute: function () {
      cclegacy._RF.push({}, "e99018nRp1KZbO+8r6aIZ12", "RunController", undefined);
      var RunController = exports('RunController', /*#__PURE__*/function () {
        function RunController(deps) {
          this.sm = new GameStateMachine();
          this.run = null;
          this.level = null;
          this.settlement = null;
          this._runId = '';
          this._settled = false;
          this.deps = deps;
        }
        var _proto = RunController.prototype;
        _proto.boot = function boot() {
          this.sm.dispatch({
            type: 'BOOT_READY'
          });
        };
        _proto.startNewRun = function startNewRun(seed) {
          var _this$deps$analytics;
          var t = this.sm.beginNewRun();
          if (!t.ok) return false;
          this.run = createRunState(seed);
          this.runId_gen();
          this._settled = false;
          this.settlement = null;
          this.loadLayer(0);
          (_this$deps$analytics = this.deps.analytics) == null || _this$deps$analytics.track('run_start', this._runId, {
            seed: String(seed)
          }, 'start');
          return true;
        };
        _proto.runId_gen = function runId_gen() {
          this._runId = "run_" + Date.now() + "_" + Math.floor(Math.random() * 1e6);
        };
        _proto.loadLayer = function loadLayer(layerIndex) {
          var _this$deps$analytics2;
          if (!this.run) return null;
          this.run.layerIndex = layerIndex;
          this.level = generateLevel(this.run.seed, layerIndex, this.deps.levelConfig);
          this.sm.dispatch({
            type: 'ENTER_LAYER'
          });
          (_this$deps$analytics2 = this.deps.analytics) == null || _this$deps$analytics2.track('layer_enter', this._runId, {
            layer: layerIndex,
            seed: String(this.level.layerSeed)
          }, "L" + layerIndex);
          return this.level;
        };
        _proto.onKills = function onKills(n) {
          if (!this.run) return;
          this.run.kills += n;
        };
        _proto.pickSkill = function pickSkill(skillId) {
          var _this$deps$analytics3;
          if (!this.run) return false;
          var r = this.sm.dispatch({
            type: 'SKILL_CHOSEN'
          });
          if (!r.ok && this.sm.state !== 'SKILL_PICK') return false;
          this.run.skills = SkillSystemHelpers.apply(this.run.skills, skillId);
          (_this$deps$analytics3 = this.deps.analytics) == null || _this$deps$analytics3.track('skill_chosen', this._runId, {
            skillId: skillId,
            layer: this.run.layerIndex
          }, "L" + this.run.layerIndex + ":" + skillId);
          var next = this.run.layerIndex + 1;
          this.loadLayer(next);
          return true;
        }

        /** 清敌后进入技能选择（非 Boss）或结算（Boss） */;
        _proto.onLayerCleared = function onLayerCleared(options) {
          var _this$deps$analytics4;
          if (!this.run || !this.level) return null;
          (_this$deps$analytics4 = this.deps.analytics) == null || _this$deps$analytics4.track('layer_clear', this._runId, {
            layer: this.run.layerIndex
          }, "L" + this.run.layerIndex);
          if (this.level.isBossLayer) {
            this.run.cleared = true;
            return this.enterSettlement({
              bossKilled: true,
              playerHpLeft: options.playerHpLeft
            });
          }
          this.sm.dispatch({
            type: 'LAYER_CLEARED'
          });
          return {
            to: 'skill_pick'
          };
        };
        _proto.onPlayerDied = function onPlayerDied(options) {
          var _this$deps$analytics5, _options$playerHpLeft;
          if (!this.run) return null;
          this.run.deaths += 1;
          (_this$deps$analytics5 = this.deps.analytics) == null || _this$deps$analytics5.track('player_death', this._runId, {
            layer: this.run.layerIndex
          }, "death_" + this.run.layerIndex + "_" + this.run.deaths);
          return this.enterSettlement({
            bossKilled: false,
            playerHpLeft: (_options$playerHpLeft = options.playerHpLeft) != null ? _options$playerHpLeft : 0,
            died: true
          });
        };
        _proto.enterSettlement = function enterSettlement(args) {
          var _this$deps$analytics6;
          if (!this.run) {
            return {
              to: 'settlement'
            };
          }
          // 幂等：只结算一次发奖
          if (this._settled || !this.sm.tryBeginSettlementRewards()) {
            var _this$settlement;
            this.sm.dispatch({
              type: args.bossKilled ? 'BOSS_DEFEATED' : 'PLAYER_DIED'
            });
            return {
              to: 'settlement',
              settle: (_this$settlement = this.settlement) != null ? _this$settlement : undefined
            };
          }
          var result = computeSettlement({
            run: this.run,
            layerCountIncludingBoss: this.deps.levelConfig.layers.length,
            bossKilled: args.bossKilled,
            playerHpLeft: args.playerHpLeft,
            economy: this.deps.economy
          });
          this.settlement = result;
          this._settled = true;
          this.run.runCoins = result.coins;
          this.sm.dispatch({
            type: args.bossKilled ? 'BOSS_DEFEATED' : 'PLAYER_DIED'
          });
          (_this$deps$analytics6 = this.deps.analytics) == null || _this$deps$analytics6.track('run_end', this._runId, {
            coins: result.coins,
            cleared: this.run.cleared
          }, 'end');
          if (args.bossKilled) {
            var _this$deps$analytics7;
            (_this$deps$analytics7 = this.deps.analytics) == null || _this$deps$analytics7.track('run_clear', this._runId, {
              coins: result.coins
            }, 'clear');
          }
          return {
            to: 'settlement',
            settle: result
          };
        }

        /** 把结算金币合并进存档（仅第一次由调用方在 settled 时调用一次） */;
        _proto.applySettlementToSave = function applySettlementToSave(save) {
          if (!this.settlement || !this.run) return save;
          return _extends({}, save, {
            coins: save.coins + this.settlement.coins,
            recentRuns: [].concat(save.recentRuns, [{
              endedAt: Date.now(),
              layer: this.run.layerIndex,
              coins: this.settlement.coins,
              cleared: this.run.cleared,
              deaths: this.run.deaths
            }]).slice(-20)
          });
        };
        _proto.confirmSettlement = function confirmSettlement() {
          return this.sm.dispatch({
            type: 'SETTLE_CONFIRMED'
          }).ok;
        };
        _proto.backToMenu = function backToMenu() {
          this.sm.dispatch({
            type: 'BACK_TO_MENU'
          });
          this.run = null;
          this.level = null;
        }

        /** 再开局：彻底清局内态 */;
        _proto.restart = function restart(seed) {
          var s = seed != null ? seed : new Rng(String(Date.now()))["int"](1, 1e9);
          this.backToMenu();
          return this.startNewRun(s);
        };
        _createClass(RunController, [{
          key: "runId",
          get: function get() {
            return this._runId;
          }
        }, {
          key: "settled",
          get: function get() {
            return this._settled;
          }
        }]);
        return RunController;
      }());
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/SaveSystem.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc'], function (exports) {
  var _extends, _createForOfIteratorHelperLoose, cclegacy;
  return {
    setters: [function (module) {
      _extends = module.extends;
      _createForOfIteratorHelperLoose = module.createForOfIteratorHelperLoose;
    }, function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      exports({
        createDefaultSave: createDefaultSave,
        defaultMeta: defaultMeta,
        migrateToCurrent: migrateToCurrent
      });
      cclegacy._RF.push({}, "2fddfBMaMFIEYLwII5bIuDu", "SaveSystem", undefined);
      /**
       * SaveSystem.ts — 统一存档（schema/version/迁移/损坏降级）
       * 纯逻辑；存储介质可注入（测试用内存，运行时用平台适配层）。
       */

      var SAVE_SCHEMA_VERSION = exports('SAVE_SCHEMA_VERSION', 1);
      var SAVE_KEY = exports('SAVE_KEY', 'bubblegum_save_v');
      function defaultMeta() {
        return {
          hpLevel: 0,
          speedLevel: 0,
          maxBombLevel: 0,
          rangeLevel: 0
        };
      }
      function createDefaultSave() {
        return {
          schemaVersion: SAVE_SCHEMA_VERSION,
          coins: 0,
          meta: defaultMeta(),
          settings: {
            bgmMuted: false,
            sfxMuted: false
          },
          recentRuns: [],
          backupRaw: null
        };
      }
      function isNum(v) {
        return typeof v === 'number' && Number.isFinite(v);
      }
      function sanitizeMeta(raw) {
        var fixed = [];
        var m = raw && typeof raw === 'object' ? raw : {};
        var clampLevel = function clampLevel(k, max) {
          var v = m[k];
          if (!isNum(v) || v < 0) {
            fixed.push(String(k));
            return 0;
          }
          return Math.min(max, Math.floor(v));
        };
        return {
          meta: {
            hpLevel: clampLevel('hpLevel', 7),
            speedLevel: clampLevel('speedLevel', 7),
            maxBombLevel: clampLevel('maxBombLevel', 3),
            rangeLevel: clampLevel('rangeLevel', 3)
          },
          fixed: fixed
        };
      }

      /** 从任意 JSON 派生 v1 SaveData；非法字段纠正并记录 warning */
      function migrateToCurrent(raw) {
        var warnings = [];
        if (raw === null || typeof raw !== 'object') {
          return {
            data: createDefaultSave(),
            migratedFrom: null,
            warnings: ['invalid_root']
          };
        }
        var o = raw;
        var schemaVersion = isNum(o.schemaVersion) ? o.schemaVersion : 0;
        var base = createDefaultSave();
        var coins = isNum(o.coins) && o.coins >= 0 ? Math.floor(o.coins) : (warnings.push('coins'), 0);
        var _sanitizeMeta = sanitizeMeta(o.meta),
          meta = _sanitizeMeta.meta,
          fixed = _sanitizeMeta.fixed;
        if (fixed.length) warnings.push("meta_fixed:" + fixed.join(','));
        var settingsRaw = o.settings && typeof o.settings === 'object' ? o.settings : {};
        var settings = {
          bgmMuted: settingsRaw.bgmMuted === true,
          sfxMuted: settingsRaw.sfxMuted === true
        };
        var recentRuns = Array.isArray(o.recentRuns) ? o.recentRuns.filter(function (r) {
          return !!r && typeof r === 'object';
        }).slice(-20).map(function (r) {
          return {
            endedAt: isNum(r.endedAt) ? r.endedAt : Date.now(),
            layer: isNum(r.layer) ? Math.max(0, Math.floor(r.layer)) : 0,
            coins: isNum(r.coins) ? Math.max(0, Math.floor(r.coins)) : 0,
            cleared: r.cleared === true,
            deaths: isNum(r.deaths) ? Math.max(0, Math.floor(r.deaths)) : 0
          };
        }) : [];
        if (schemaVersion > SAVE_SCHEMA_VERSION) {
          warnings.push("future_schema_" + schemaVersion);
        }
        return {
          data: _extends({}, base, {
            schemaVersion: SAVE_SCHEMA_VERSION,
            coins: coins,
            meta: meta,
            settings: settings,
            recentRuns: recentRuns,
            backupRaw: typeof o.backupRaw === 'string' ? o.backupRaw : null
          }),
          migratedFrom: schemaVersion,
          warnings: warnings
        };
      }
      var SaveSystem = exports('SaveSystem', /*#__PURE__*/function () {
        function SaveSystem(storage, key) {
          if (key === void 0) {
            key = SAVE_KEY;
          }
          this.storage = storage;
          this.key = key;
        }
        var _proto = SaveSystem.prototype;
        _proto.rawKey = function rawKey() {
          return "" + this.key + SAVE_SCHEMA_VERSION;
        };
        _proto.load = function load() {
          var raw = this.storage.getItem(this.rawKey());
          // 兼容未来/旧 key 扫描：任何 bubblegum_save_v* 可读则尝试
          if (raw === null) {
            // injectable storage 无 keys API 时跳过
            var anySt = this.storage;
            if (typeof anySt.keys === 'function') {
              var legacy = anySt.keys().filter(function (k) {
                return k.startsWith('bubblegum_save_v');
              });
              for (var _iterator = _createForOfIteratorHelperLoose(legacy), _step; !(_step = _iterator()).done;) {
                var k = _step.value;
                var v = this.storage.getItem(k);
                if (v) {
                  raw = v;
                  break;
                }
              }
            }
          }
          if (raw === null) {
            return {
              ok: true,
              data: createDefaultSave(),
              migratedFrom: null,
              warnings: ['fresh']
            };
          }
          try {
            var parsed = JSON.parse(raw);
            var _migrateToCurrent = migrateToCurrent(parsed),
              data = _migrateToCurrent.data,
              migratedFrom = _migrateToCurrent.migratedFrom,
              warnings = _migrateToCurrent.warnings;
            // 损坏字段已纠正 → 仍 ok，但写 warning
            this.save(data);
            return {
              ok: true,
              data: data,
              migratedFrom: migratedFrom,
              warnings: warnings
            };
          } catch (_unused) {
            // JSON 解析失败：尝试从 backupRaw 字段外的原始片段恢复；否则空档 + 备份损坏原文
            var fresh = createDefaultSave();
            fresh.backupRaw = raw.slice(0, 4096);
            try {
              this.storage.setItem(this.rawKey() + ".corrupt", raw);
            } catch (_unused2) {
              /* ignore */
            }
            this.save(fresh);
            return {
              ok: false,
              data: fresh,
              reason: 'corrupt_json',
              recovered: false,
              warnings: ['backup_written_corrupt_blob']
            };
          }
        };
        _proto.save = function save(data) {
          var payload = _extends({}, data, {
            schemaVersion: SAVE_SCHEMA_VERSION
          });
          this.storage.setItem(this.rawKey(), JSON.stringify(payload));
        }

        /** 局外金币变动（带 clamp，返回是否实际变更） */;
        _proto.addCoins = function addCoins(data, delta) {
          if (!isNum(delta) || delta === 0) return {
            data: data,
            changed: false
          };
          var next = Math.max(0, Math.floor(data.coins + delta));
          if (next === data.coins) return {
            data: data,
            changed: false
          };
          return {
            data: _extends({}, data, {
              coins: next
            }),
            changed: true
          };
        }

        /**
         * 扣费购买；幂等由调用方 OnceMap 保证。
         * 成功返回新 save，失败 reason。
         */;
        _proto.trySpend = function trySpend(data, cost) {
          if (!isNum(cost) || cost < 0) return {
            ok: false,
            reason: 'invalid_cost'
          };
          if (data.coins < cost) return {
            ok: false,
            reason: 'insufficient_coins'
          };
          return {
            ok: true,
            data: _extends({}, data, {
              coins: data.coins - cost
            })
          };
        };
        return SaveSystem;
      }());

      /** 内存 Storage（单测） */
      var MemoryStorage = exports('MemoryStorage', /*#__PURE__*/function () {
        function MemoryStorage() {
          this.m = new Map();
        }
        var _proto2 = MemoryStorage.prototype;
        _proto2.getItem = function getItem(key) {
          return this.m.has(key) ? this.m.get(key) : null;
        };
        _proto2.setItem = function setItem(key, value) {
          this.m.set(key, value);
        };
        _proto2.removeItem = function removeItem(key) {
          this.m["delete"](key);
        };
        _proto2.keys = function keys() {
          return [].concat(this.m.keys());
        };
        return MemoryStorage;
      }());
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/skill-helpers.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc', './SkillSystem.ts'], function (exports) {
  var _extends, cclegacy, findSkillDef, applySkillChoice;
  return {
    setters: [function (module) {
      _extends = module.extends;
    }, function (module) {
      cclegacy = module.cclegacy;
    }, function (module) {
      findSkillDef = module.findSkillDef;
      applySkillChoice = module.applySkillChoice;
    }],
    execute: function () {
      cclegacy._RF.push({}, "2701e8i8nNLqYeLOVl8atDs", "skill-helpers", undefined);
      var SkillSystemHelpers = exports('SkillSystemHelpers', {
        apply: function apply(levels, skillId) {
          var def = findSkillDef(skillId);
          if (!def) return _extends({}, levels);
          return applySkillChoice(levels, def);
        }
      });
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/SkillSystem.ts", ['./rollupPluginModLoBabelHelpers.js', 'cc'], function (exports) {
  var _createForOfIteratorHelperLoose, _extends, cclegacy;
  return {
    setters: [function (module) {
      _createForOfIteratorHelperLoose = module.createForOfIteratorHelperLoose;
      _extends = module.extends;
    }, function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      exports({
        applySkillChoice: applySkillChoice,
        canGain: canGain,
        computeSkillEffects: computeSkillEffects,
        emptySkillLevels: emptySkillLevels,
        findSkillDef: findSkillDef,
        rollSkillChoices: rollSkillChoices,
        skillLevel: skillLevel
      });
      cclegacy._RF.push({}, "2d5aar+gCFFg7z0UHK4BL6g", "SkillSystem", undefined);
      /**
       * SkillSystem.ts — 技能池 + 3选1 + 效果叠加
       */
      var SKILL_POOL = exports('SKILL_POOL', [{
        id: 'strawberry',
        name: '草莓酱',
        theme: '范围+1',
        rarity: 'common',
        maxLevel: 3,
        desc: '爆炸范围+1格'
      }, {
        id: 'poprocks',
        name: '跳跳糖',
        theme: '炸弹数+1',
        rarity: 'common',
        maxLevel: 3,
        desc: '同时放置上限+1'
      }, {
        id: 'mint',
        name: '薄荷糖',
        theme: '移速+1',
        rarity: 'common',
        maxLevel: 2,
        desc: '移动速度+1格/秒'
      }, {
        id: 'caramel',
        name: '焦糖',
        theme: '伤害+1',
        rarity: 'common',
        maxLevel: 2,
        desc: '爆炸伤害+1'
      }, {
        id: 'lollipop',
        name: '棒棒糖',
        theme: '生命+1',
        rarity: 'rare',
        maxLevel: 2,
        desc: '最大生命+1并回满'
      }, {
        id: 'quickfuse',
        name: '引信缩短',
        theme: '快速焦糖',
        rarity: 'common',
        maxLevel: 2,
        desc: '引信时间-0.2秒'
      }, {
        id: 'cooldown',
        name: '冷却缩短',
        theme: '润滑糖浆',
        rarity: 'common',
        maxLevel: 2,
        desc: '放弹冷却-0.1秒'
      }, {
        id: 'coin_greed',
        name: '金币贪婪',
        theme: '财富糖',
        rarity: 'common',
        maxLevel: 2,
        desc: '金币掉落+50%'
      }, {
        id: 'item_greed',
        name: '道具贪婪',
        theme: '幸运糖',
        rarity: 'common',
        maxLevel: 2,
        desc: '道具掉落率+10%'
      }, {
        id: 'knockback',
        name: '推力增强',
        theme: '砰砰粉',
        rarity: 'rare',
        maxLevel: 1,
        desc: '爆炸可击退敌人1格'
      }, {
        id: 'chain',
        name: '连锁引爆',
        theme: '泡泡共振',
        rarity: 'rare',
        maxLevel: 1,
        desc: '被爆炸触及的炸弹立即引爆'
      }, {
        id: 'pierce',
        name: '穿墙爆炸',
        theme: '糖晶穿透',
        rarity: 'rare',
        maxLevel: 1,
        desc: '爆炸伤害可穿透可破坏墙'
      }, {
        id: 'no_self',
        name: '自伤减免',
        theme: '糖衣护盾',
        rarity: 'epic',
        maxLevel: 1,
        desc: '不受自己炸弹伤害'
      }, {
        id: 'double',
        name: '双重爆炸',
        theme: '双层糖衣',
        rarity: 'epic',
        maxLevel: 1,
        desc: '爆炸后再触发1次范围1格二次爆炸'
      }, {
        id: 'rage',
        name: '满血狂暴',
        theme: '糖力觉醒',
        rarity: 'epic',
        maxLevel: 1,
        desc: '满血时伤害+50%'
      }]);
      var RARITY_WEIGHT = {
        common: 70,
        rare: 25,
        epic: 5
      };
      function emptySkillLevels() {
        return {};
      }
      function skillLevel(levels, id) {
        var _levels$id;
        return (_levels$id = levels[id]) != null ? _levels$id : 0;
      }
      function canGain(def, levels) {
        return skillLevel(levels, def.id) < def.maxLevel;
      }

      /** 抽取 3 个可选项；至少 1 个 common；已满级排除 */
      function rollSkillChoices(levels, rng, count) {
        if (count === void 0) {
          count = 3;
        }
        var available = SKILL_POOL.filter(function (s) {
          return canGain(s, levels);
        });
        if (available.length === 0) return [];
        var byRarity = {
          common: [],
          rare: [],
          epic: []
        };
        for (var _iterator = _createForOfIteratorHelperLoose(available), _step; !(_step = _iterator()).done;) {
          var _s = _step.value;
          byRarity[_s.rarity].push(_s);
        }
        var picked = [];
        var used = new Set();
        var pickWeighted = function pickWeighted(forceCommon) {
          var pool = forceCommon ? byRarity.common.length ? byRarity.common : available : available;
          var candidates = pool.filter(function (s) {
            return !used.has(s.id);
          });
          if (!candidates.length) return null;
          if (forceCommon) {
            return rng.pick(candidates);
          }
          // 按稀有度权重
          var groups = ['common', 'rare', 'epic'].map(function (r) {
            return {
              list: candidates.filter(function (c) {
                return c.rarity === r;
              }),
              w: RARITY_WEIGHT[r]
            };
          }).filter(function (g) {
            return g.list.length > 0;
          });
          var total = groups.reduce(function (a, g) {
            return a + g.w;
          }, 0);
          var t = rng.next() * total;
          for (var _iterator2 = _createForOfIteratorHelperLoose(groups), _step2; !(_step2 = _iterator2()).done;) {
            var g = _step2.value;
            t -= g.w;
            if (t <= 0) return rng.pick(g.list);
          }
          return rng.pick(candidates);
        };
        var first = pickWeighted(true);
        if (first) {
          picked.push(first);
          used.add(first.id);
        }
        while (picked.length < count) {
          var s = pickWeighted(false);
          if (!s) break;
          picked.push(s);
          used.add(s.id);
        }
        return picked;
      }

      /** 应用选择，返回新 levels（immutable） */
      function applySkillChoice(levels, def) {
        var _extends2;
        if (!canGain(def, levels)) return _extends({}, levels);
        return _extends({}, levels, (_extends2 = {}, _extends2[def.id] = skillLevel(levels, def.id) + 1, _extends2));
      }
      function computeSkillEffects(levels) {
        var lv = function lv(id) {
          return skillLevel(levels, id);
        };
        return {
          rangeBonus: lv('strawberry'),
          maxBombBonus: lv('poprocks'),
          moveSpeedBonus: lv('mint'),
          damageBonus: lv('caramel'),
          maxHpBonus: lv('lollipop'),
          fuseBonus: -0.2 * lv('quickfuse'),
          cooldownBonus: -0.1 * lv('cooldown'),
          coinDropMult: 1 + 0.5 * lv('coin_greed'),
          itemDropBonus: 0.1 * lv('item_greed'),
          knockback: lv('knockback') > 0,
          chainInstant: lv('chain') > 0,
          pierceBreakable: lv('pierce') > 0,
          noSelfDamage: lv('no_self') > 0,
          doubleExplosion: lv('double') > 0,
          rageWhenFullHp: lv('rage') > 0
        };
      }
      function findSkillDef(id) {
        var _SKILL_POOL$find;
        return (_SKILL_POOL$find = SKILL_POOL.find(function (s) {
          return s.id === id;
        })) != null ? _SKILL_POOL$find : null;
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/VisualTheme.ts", ['cc', './direction.ts', './grid-layout.ts'], function (exports) {
  var cclegacy, Color, UITransform, Direction, DESIGN_W, DESIGN_H, BOARD_PAD_Y, GRID_HALF_Y, GRID_HALF, CELL;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
      Color = module.Color;
      UITransform = module.UITransform;
    }, function (module) {
      Direction = module.Direction;
    }, function (module) {
      DESIGN_W = module.DESIGN_W;
      DESIGN_H = module.DESIGN_H;
      BOARD_PAD_Y = module.BOARD_PAD_Y;
      GRID_HALF_Y = module.GRID_HALF_Y;
      GRID_HALF = module.GRID_HALF;
      CELL = module.CELL;
      var _setter = {};
      _setter.BOARD_PAD_Y = module.BOARD_PAD_Y;
      _setter.CELL = module.CELL;
      _setter.DESIGN_H = module.DESIGN_H;
      _setter.DESIGN_W = module.DESIGN_W;
      _setter.GRID_COLS = module.GRID_COLS;
      _setter.GRID_H = module.GRID_H;
      _setter.GRID_HALF = module.GRID_HALF;
      _setter.GRID_HALF_Y = module.GRID_HALF_Y;
      _setter.GRID_ROWS = module.GRID_ROWS;
      _setter.GRID_W = module.GRID_W;
      exports(_setter);
    }],
    execute: function () {
      exports({
        breatheScale: breatheScale,
        cellToWorld: cellToWorld,
        clearGfx: clearGfx,
        gridCenterX: gridCenterX,
        gridCenterY: gridCenterY,
        gridOriginTopY: gridOriginTopY,
        paintBackground: paintBackground,
        paintBomb: paintBomb,
        paintBombButton: paintBombButton,
        paintBombIcon: paintBombIcon,
        paintEnemy: paintEnemy,
        paintHeart: paintHeart,
        paintHudFrame: paintHudFrame,
        paintJoystickHint: paintJoystickHint,
        paintPlayer: paintPlayer,
        paintTile: paintTile,
        paintTutorialBanner: paintTutorialBanner,
        pulseColor: pulseColor,
        setNodeSize: setNodeSize
      });
      cclegacy._RF.push({}, "7512d+s2udNgp3+fjAReiRJ", "VisualTheme", undefined);

      /** HUD 悬浮高度，半透明压在场上 */
      var HUD_H = exports('HUD_H', 88);
      var BOMB_BTN = exports('BOMB_BTN', Math.round(DESIGN_W * 0.22));
      var BOMB_BTN_MARGIN = exports('BOMB_BTN_MARGIN', 24);
      var SAFE_BOTTOM = exports('SAFE_BOTTOM', 22);
      var SAFE_TOP = exports('SAFE_TOP', 22);
      var C = exports('C', {
        bgTop: new Color(255, 224, 236, 255),
        bgBottom: new Color(255, 248, 231, 255),
        panel: new Color(255, 248, 231, 245),
        hudBg: new Color(255, 236, 244, 180),
        stroke: new Color(93, 58, 26, 255),
        text: new Color(93, 58, 26, 255),
        textSub: new Color(64, 64, 64, 255),
        candyPink: new Color(255, 107, 157, 255),
        sky: new Color(77, 150, 255, 255),
        grape: new Color(155, 89, 182, 255),
        lemon: new Color(255, 217, 61, 255),
        berry: new Color(232, 67, 74, 255),
        mint: new Color(107, 203, 119, 255),
        cream: new Color(255, 248, 231, 255),
        floor: new Color(255, 250, 240, 255),
        floorAlt: new Color(255, 242, 230, 255),
        breakable: new Color(255, 180, 120, 255),
        breakableIn: new Color(255, 200, 140, 255),
        solid: new Color(180, 140, 100, 255),
        solidIn: new Color(160, 120, 80, 255),
        exitGlow: new Color(107, 203, 119, 255),
        bombBody: new Color(40, 40, 55, 255),
        fuse: new Color(243, 156, 18, 255),
        playerBody: new Color(94, 199, 160, 255),
        playerCloth: new Color(74, 144, 217, 255),
        enemyBody: new Color(180, 230, 80, 255),
        eyeWhite: new Color(255, 255, 255, 255),
        eyeBlack: new Color(30, 24, 20, 255),
        blush: new Color(255, 150, 170, 180),
        bombBtn: new Color(255, 107, 157, 255),
        bombBtnDown: new Color(220, 80, 130, 255),
        bombBtnCool: new Color(200, 160, 180, 200),
        joyBase: new Color(255, 210, 230, 160),
        joyKnob: new Color(255, 140, 180, 220),
        tutorialBg: new Color(40, 30, 40, 140)
      });

      /** 棋盘顶边 y（Cocos 中心原点）— 顶/底各留 BOARD_PAD_Y，整场铺满安全区 */
      function gridOriginTopY() {
        return DESIGN_H / 2 - BOARD_PAD_Y;
      }
      function gridCenterY() {
        return gridOriginTopY() - GRID_HALF_Y;
      }
      function gridCenterX() {
        return 0;
      }

      /** 格中心 → 世界（Canvas 中心原点） */
      function cellToWorld(col, row) {
        return {
          x: gridCenterX() - GRID_HALF + col * CELL + CELL / 2,
          y: gridCenterY() + GRID_HALF_Y - row * CELL - CELL / 2
        };
      }
      function paintBackground(g, w, h) {
        if (w === void 0) {
          w = DESIGN_W;
        }
        if (h === void 0) {
          h = DESIGN_H;
        }
        // 上浅粉 → 下奶油（用横向色带近似渐变）
        var steps = 16;
        for (var i = 0; i < steps; i++) {
          var t = i / (steps - 1);
          var r = C.bgTop.r + (C.bgBottom.r - C.bgTop.r) * t;
          var gg = C.bgTop.g + (C.bgBottom.g - C.bgTop.g) * t;
          var b = C.bgTop.b + (C.bgBottom.b - C.bgTop.b) * t;
          g.fillColor = new Color(r, gg, b, 255);
          var y0 = h / 2 - h * (i + 1) / steps;
          g.rect(-w / 2, y0, w, h / steps + 1);
          g.fill();
        }
        // 顶部装饰圆点
        g.fillColor = new Color(255, 182, 210, 90);
        for (var _i = 0, _arr = [[-280, 520, 40], [-120, 560, 24], [200, 540, 36], [300, 480, 20]]; _i < _arr.length; _i++) {
          var _arr$_i = _arr[_i],
            x = _arr$_i[0],
            y = _arr$_i[1],
            _r = _arr$_i[2];
          g.circle(x, y, _r);
          g.fill();
        }
      }
      function paintHudFrame(g) {
        // 悬浮半透明条，不占固定高度黑带
        var yTop = DESIGN_H / 2 - SAFE_TOP - 4;
        var h = HUD_H;
        g.fillColor = new Color(255, 236, 244, 150);
        g.roundRect(-DESIGN_W / 2 + 8, yTop - h, DESIGN_W - 16, h - 6, 16);
        g.fill();
        g.strokeColor = new Color(93, 58, 26, 120);
        g.lineWidth = 2;
        g.roundRect(-DESIGN_W / 2 + 8, yTop - h, DESIGN_W - 16, h - 6, 16);
        g.stroke();
      }
      function paintHeart(g, x, y, size, filled) {
        var s = size / 2;
        g.fillColor = filled ? C.berry : new Color(176, 176, 176, 100);
        g.circle(x - s * 0.35, y + s * 0.15, s * 0.38);
        g.fill();
        g.circle(x + s * 0.35, y + s * 0.15, s * 0.38);
        g.fill();
        g.moveTo(x - s * 0.7, y + s * 0.05);
        g.lineTo(x, y - s * 0.75);
        g.lineTo(x + s * 0.7, y + s * 0.05);
        g.lineTo(x, y + s * 0.55);
        g.close();
        g.fill();
        g.strokeColor = C.stroke;
        g.lineWidth = 1.5;
        g.circle(x - s * 0.35, y + s * 0.15, s * 0.38);
        g.stroke();
        g.circle(x + s * 0.35, y + s * 0.15, s * 0.38);
        g.stroke();
      }
      function paintBombIcon(g, x, y, r) {
        g.fillColor = C.bombBody;
        g.circle(x, y, r);
        g.fill();
        g.fillColor = new Color(255, 255, 255, 70);
        g.circle(x - r * 0.3, y + r * 0.3, r * 0.22);
        g.fill();
        g.strokeColor = C.fuse;
        g.lineWidth = 3;
        g.moveTo(x + r * 0.2, y + r * 0.85);
        g.quadraticCurveTo(x + r * 0.9, y + r * 1.3, x + r * 0.55, y + r * 1.7);
        g.stroke();
        g.fillColor = C.lemon;
        g.circle(x + r * 0.55, y + r * 1.75, r * 0.18);
        g.fill();
      }
      function paintTile(g, col, row, type, time) {
        if (time === void 0) {
          time = 0;
        }
        // 在格子本地坐标原点=左下 (Cocos Graphics rect)
        var x = 0;
        var y = 0;
        var w = CELL;
        var h = CELL;
        var fill = C.floor;
        if (type === 2) fill = C.solid; // SOLID
        else if (type === 1) fill = C.breakable;else if (type === 3) fill = C.floor;else if ((col + row) % 2 === 0) fill = C.floorAlt;
        g.fillColor = fill;
        g.roundRect(x + 2, y + 2, w - 4, h - 4, 10);
        g.fill();
        g.strokeColor = new Color(93, 58, 26, 60);
        g.lineWidth = 2;
        g.roundRect(x + 2, y + 2, w - 4, h - 4, 10);
        g.stroke();
        if (type === 2) {
          g.fillColor = C.solidIn;
          g.roundRect(x + 10, y + 10, w - 20, h - 28, 8);
          g.fill();
        } else if (type === 1) {
          g.fillColor = C.breakableIn;
          g.roundRect(x + 10, y + 10, w - 20, h - 20, 8);
          g.fill();
          g.strokeColor = C.stroke;
          g.lineWidth = 2;
          g.moveTo(x + 14, y + h - 14);
          g.lineTo(x + w / 2, y + h / 2);
          g.lineTo(x + w - 14, y + 14);
          g.stroke();
        } else if (type === 3) {
          // 出口发光
          var pulse = 0.7 + 0.3 * Math.sin(time * 6);
          g.fillColor = new Color(C.exitGlow.r, C.exitGlow.g, C.exitGlow.b, Math.floor(180 * pulse));
          g.circle(x + w / 2, y + h / 2, w * 0.32);
          g.fill();
          g.fillColor = C.cream;
          g.circle(x + w / 2, y + h / 2, w * 0.18);
          g.fill();
        }
      }

      /** 泡泡糖小子：果冻身体 + 眼睛 + 腮红 + 帽子 */
      function paintPlayer(g, facing, breathe, hurtFlash) {
        var r = CELL * 0.28 * breathe;
        var body = hurtFlash ? new Color(255, 80, 80, 255) : C.playerBody;
        g.fillColor = body;
        g.circle(0, 0, r);
        g.fill();
        g.strokeColor = C.stroke;
        g.lineWidth = 2.5;
        g.circle(0, 0, r);
        g.stroke();
        // 高光
        g.fillColor = new Color(255, 255, 255, 90);
        g.circle(-r * 0.28, r * 0.28, r * 0.22);
        g.fill();
        // 背带裤
        g.fillColor = C.playerCloth;
        g.roundRect(-r * 0.45, -r * 0.85, r * 0.9, r * 0.55, 6);
        g.fill();
        // 帽子
        g.fillColor = C.eyeWhite;
        g.roundRect(-r * 0.55, r * 0.45, r * 1.1, r * 0.35, 8);
        g.fill();
        g.strokeColor = C.stroke;
        g.lineWidth = 1.5;
        g.roundRect(-r * 0.55, r * 0.45, r * 1.1, r * 0.35, 8);
        g.stroke();

        // 眼睛（按朝向偏移）
        var ex = 0;
        var ey = 0.05;
        if (facing === Direction.LEFT) ex = -r * 0.12;
        if (facing === Direction.RIGHT) ex = r * 0.12;
        if (facing === Direction.UP) ey = -r * 0.1;
        var eyeR = r * 0.18;
        g.fillColor = C.eyeWhite;
        g.circle(-r * 0.22 + ex, ey * r + r * 0.12, eyeR);
        g.fill();
        g.circle(r * 0.22 + ex, ey * r + r * 0.12, eyeR);
        g.fill();
        g.fillColor = C.eyeBlack;
        g.circle(-r * 0.22 + ex + r * 0.04, ey * r + r * 0.12, eyeR * 0.55);
        g.fill();
        g.circle(r * 0.22 + ex + r * 0.04, ey * r + r * 0.12, eyeR * 0.55);
        g.fill();
        // 腮红
        g.fillColor = C.blush;
        g.circle(-r * 0.48 + ex, -r * 0.08, r * 0.14);
        g.fill();
        g.circle(r * 0.48 + ex, -r * 0.08, r * 0.14);
        g.fill();
        // 微笑
        g.strokeColor = C.stroke;
        g.lineWidth = 2;
        g.moveTo(-r * 0.12 + ex, -r * 0.28);
        g.quadraticCurveTo(ex, -r * 0.42, r * 0.12 + ex, -r * 0.28);
        g.stroke();
      }

      /** Q 版小怪 */
      function paintEnemy(g, kind, sway, dying) {
        var r = CELL * (kind === 'boss' ? 0.34 : 0.26);
        var body = kind === 'chase' ? new Color(255, 120, 100, 255) : kind === 'ranged' ? new Color(170, 120, 220, 255) : kind === 'boss' ? new Color(200, 80, 60, 255) : C.enemyBody;
        var sc = dying ? 1.25 : 1;
        g.fillColor = body;
        g.ellipse(-r * sc, -r * sc, r * 2 * sc, r * 1.7 * sc);
        g.fill();
        g.strokeColor = C.stroke;
        g.lineWidth = 2;
        g.ellipse(-r * sc, -r * sc, r * 2 * sc, r * 1.7 * sc);
        g.stroke();
        // 眼睛 + 摇摆
        var sx = Math.sin(sway) * r * 0.08;
        g.fillColor = C.eyeWhite;
        g.circle(-r * 0.28 + sx, r * 0.15, r * 0.2);
        g.fill();
        g.circle(r * 0.28 + sx, r * 0.15, r * 0.2);
        g.fill();
        g.fillColor = C.eyeBlack;
        g.circle(-r * 0.28 + sx, r * 0.12, r * 0.1);
        g.fill();
        g.circle(r * 0.28 + sx, r * 0.12, r * 0.1);
        g.fill();
        g.strokeColor = C.stroke;
        g.lineWidth = 2;
        g.moveTo(-r * 0.15 + sx, -r * 0.2);
        g.quadraticCurveTo(sx, -r * 0.35, r * 0.15 + sx, -r * 0.2);
        g.stroke();
      }

      /** 炸弹 + 引信火花（0→1 引信进度） */
      function paintBomb(g, fuseT) {
        var r = CELL * 0.22 * (1 + 0.08 * Math.sin(fuseT * Math.PI * 8));
        g.fillColor = C.bombBody;
        g.circle(0, 0, r);
        g.fill();
        g.fillColor = new Color(255, 255, 255, 80);
        g.circle(-r * 0.3, r * 0.3, r * 0.2);
        g.fill();
        g.strokeColor = C.fuse;
        g.lineWidth = 3;
        g.moveTo(0, r * 0.85);
        g.quadraticCurveTo(r * 0.7, r * 1.2, r * 0.4, r * 1.55);
        g.stroke();
        var spark = r * (0.2 + 0.15 * (1 - fuseT));
        g.fillColor = fuseT > 0.7 ? new Color(255, 120, 40, 255) : C.lemon;
        g.circle(r * 0.4, r * 1.6, spark);
        g.fill();
        // 闪烁
        if (fuseT > 0.5) {
          g.fillColor = new Color(255, 255, 255, Math.floor(80 * fuseT));
          g.circle(0, 0, r * 1.05);
          g.fill();
        }
      }
      function paintBombButton(g, pressed, cooling, hintPulse) {
        var r = BOMB_BTN / 2;
        var fill = cooling ? C.bombBtnCool : pressed ? C.bombBtnDown : C.bombBtn;
        if (hintPulse > 0) {
          g.fillColor = new Color(255, 217, 61, Math.floor(80 * hintPulse));
          g.circle(0, 0, r * (1.2 + 0.08 * hintPulse));
          g.fill();
        }
        g.fillColor = fill;
        g.circle(0, 0, r);
        g.fill();
        g.strokeColor = C.stroke;
        g.lineWidth = 4;
        g.circle(0, 0, r);
        g.stroke();
        paintBombIcon(g, 0, -4, r * 0.28);
      }
      function paintJoystickHint(g) {
        var r = 70;
        g.fillColor = C.joyBase;
        g.circle(0, 0, r);
        g.fill();
        g.strokeColor = new Color(255, 140, 180, 200);
        g.lineWidth = 3;
        g.circle(0, 0, r);
        g.stroke();
        g.fillColor = C.joyKnob;
        g.circle(0, 0, r * 0.38);
        g.fill();
        // 方向箭头提示
        g.strokeColor = new Color(255, 255, 255, 200);
        g.lineWidth = 3;
        for (var _i2 = 0, _arr2 = [[0, r * 0.7], [0, -r * 0.7], [r * 0.7, 0], [-r * 0.7, 0]]; _i2 < _arr2.length; _i2++) {
          var _arr2$_i = _arr2[_i2],
            dx = _arr2$_i[0],
            dy = _arr2$_i[1];
          g.moveTo(dx * 0.55, dy * 0.55);
          g.lineTo(dx, dy);
          g.stroke();
        }
      }
      function paintTutorialBanner(g, textWidth) {
        g.fillColor = new Color(93, 58, 26, 200);
        g.roundRect(-textWidth / 2 - 24, -40, textWidth + 48, 80, 18);
        g.fill();
        g.strokeColor = new Color(255, 248, 231, 255);
        g.lineWidth = 3;
        g.roundRect(-textWidth / 2 - 24, -40, textWidth + 48, 80, 18);
        g.stroke();
      }
      function setNodeSize(n, w, h) {
        var t = n.getComponent(UITransform);
        if (!t) t = n.addComponent(UITransform);
        t.setContentSize(w, h);
        t.setAnchorPoint(0.5, 0.5);
      }
      function clearGfx(g) {
        if (g) g.clear();
      }
      function pulseColor(base, t, amp) {
        if (amp === void 0) {
          amp = 40;
        }
        var k = Math.sin(t * 8) * amp;
        return new Color(Math.max(0, Math.min(255, base.r + k)), Math.max(0, Math.min(255, base.g + k)), Math.max(0, Math.min(255, base.b + k)), base.a);
      }
      function breatheScale(t) {
        return 1 + 0.04 * Math.sin(t * 3);
      }
      cclegacy._RF.pop();
    }
  };
});

System.register("chunks:///_virtual/wx-bridge.ts", ['cc'], function (exports) {
  var cclegacy;
  return {
    setters: [function (module) {
      cclegacy = module.cclegacy;
    }],
    execute: function () {
      exports({
        getSafeInsets: getSafeInsets,
        wxAvailable: wxAvailable,
        wxGetStorage: wxGetStorage,
        wxSetStorage: wxSetStorage
      });
      cclegacy._RF.push({}, "1cf8a1k6LhEVblRe2lKjWPb", "wx-bridge", undefined);
      /**
       * wx-bridge.ts — 微信小游戏 API 统一桥接
       * 规范要求：业务禁止散落 wx.*，一律经本文件。
       */
      function getWx() {
        try {
          var g = globalThis;
          var wx = g['wx'];
          return wx && typeof wx === 'object' ? wx : null;
        } catch (_unused) {
          return null;
        }
      }
      function wxAvailable() {
        return getWx() !== null;
      }
      function wxSetStorage(key, value) {
        var wx = getWx();
        if (!wx || typeof wx.setStorageSync !== 'function') return false;
        try {
          wx.setStorageSync(key, value);
          return true;
        } catch (_unused2) {
          return false;
        }
      }
      function wxGetStorage(key) {
        var wx = getWx();
        if (!wx || typeof wx.getStorageSync !== 'function') return null;
        try {
          var _v = wx.getStorageSync(key);
          if (typeof _v === 'string') return _v;
          if (_v === undefined || _v === null) return null;
          return JSON.stringify(_v);
        } catch (_unused3) {
          return null;
        }
      }
      /** 微信安全区（逻辑像素）；非微信返回 0 */
      function getSafeInsets() {
        var wx = getWx();
        if (!wx || typeof wx.getSystemInfoSync !== 'function') return {
          top: 0,
          bottom: 0,
          left: 0,
          right: 0
        };
        try {
          var _sa$top, _sa$left;
          var info = wx.getSystemInfoSync();
          var sa = info.safeArea;
          if (!sa) return {
            top: 0,
            bottom: 0,
            left: 0,
            right: 0
          };
          var h = info.screenHeight || 0;
          return {
            top: (_sa$top = sa.top) != null ? _sa$top : 0,
            bottom: h > 0 && sa.bottom !== undefined ? Math.max(0, h - sa.bottom) : 0,
            left: (_sa$left = sa.left) != null ? _sa$left : 0,
            right: sa.right !== undefined && info.windowWidth ? Math.max(0, info.windowWidth - sa.right) : 0
          };
        } catch (_unused4) {
          return {
            top: 0,
            bottom: 0,
            left: 0,
            right: 0
          };
        }
      }
      cclegacy._RF.pop();
    }
  };
});

(function(r) {
  r('virtual:///prerequisite-imports/main', 'chunks:///_virtual/main'); 
})(function(mid, cid) {
    System.register(mid, [cid], function (_export, _context) {
    return {
        setters: [function(_m) {
            var _exportObj = {};

            for (var _key in _m) {
              if (_key !== "default" && _key !== "__esModule") _exportObj[_key] = _m[_key];
            }
      
            _export(_exportObj);
        }],
        execute: function () { }
    };
    });
});