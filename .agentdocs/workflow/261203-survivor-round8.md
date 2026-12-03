# 261203 割草幸存者 · 八轮迭代（拾取圈 / 弹卡张数 / 强化展示 / 关卡技能分化 / 激光光束）

## 任务背景

八轮用户试玩反馈（2026-12-03）：

1. **拾取圈 bug**：没选磁力核心，拾取圈也会随人物等级自涨变大——拾取圈变大应该只由磁力核心技能（和磁感词条）驱动。
2. **弹卡太多**：技能位没定满前弹 5 张，手机上挤出屏幕，最多 4 张。
3. **强化展示多余**：HUD「强化 LV.5」、设置弹窗「下次强化」不该暴露给用户，每 5 级弹卡的机制内部保留即可。
4. **关卡技能分化**：每一关的小兵和 Boss 技能都应有变化，Boss 攻击方式要随关卡难度演进。
5. **激光束无表现**：激光弹复用飞刀的小菱形渲染，一闪而过看不出是激光；同时自查其余技能，未发现其它逻辑缺陷。

## 关键设计决策

### 1. 拾取圈只随磁力核心变大
- `pickupRadius(magnetLv, mul)` 签名去掉 `level`：基础半径恒定 46，`magnetLv>0` 时 `+30+magnetLv×34`，词条 `pickupMul` 仍乘算。
- 调用点：`engine.updateOrbs`、`render` 拾取圈绘制、测试同步改。

### 2. 弹卡 4 张
- `rollUpgrades`：技能位没定满前取前 4 张（原 5 张），定满后仍 3 张。

### 3. 删强化 UI，留内部机制
- HUD 删「· 强化 LV.5」，设置弹窗删「下次强化」，页面 `UPGRADE_EVERY` import 随之移除。
- 每 5 级弹卡的内部逻辑不动；文案改为「吃经验升级会弹卡强化」，不暴露 5 级节奏。

### 4. 关卡技能分化（数据驱动、同关恒定）
- **Boss 技能包 `bossKitOf(levelId)`** 递进解锁：第 1 关只有环形弹幕 ring；第 2 关 +瞄准扇形弹 aim；第 3 关 +蓄力冲撞 charge；第 4 关起 +召唤小怪 summon。弹幕数量/速度随关卡 n 增长，伤害乘 `damageMul`（原写死 10 不随关卡涨，一并修掉）。
- **小兵特性 `enemyTraitOf(levelId)`**：第 2 关起每关固定 1 条（确定性散列同关恒定），池 4 条轮换——疾行(小怪移速+25%)/突进(runner 周期冲刺)/再生(tank 缓慢回血)/裂殖(tank 死亡分裂 2 只 grunt)。第 1 关教学关无特性。
- Enemy 新增可选行动字段（dashT/dashCd/chargeT/chargeCd/aimCd/summonCd），trait 不落实体——引擎按 `levelConfig` 现取，避免手搓实体处全要补字段。
- charge 一段式：chargeT 0.9s，前 0.35s 停顿蓄力（红粒子聚集预警），后 0.55s ×6 速追踪冲撞。
- summon 发 `bossSummon` 帧事件（测试断言用，渲染不消费）。

### 5. 激光改瞬发光束
- `fireLaser` 不再发飞行弹：从玩家向目标方向打 720 长光束，点线距命中沿途敌人，按距玩家排序取 `laserPierce` 个结算伤害，发 `laserBeam` 帧事件。
- 渲染层 `fx.beams`（0.22s 渐隐）：外辉光粗线 + 白芯细线，激光终于「看得见」。

## 实施阶段

- [x] 阶段一：config（pickupRadius 改签名、bossKitOf/enemyTraitOf、LevelConfig 扩展）+ types（Enemy 行动字段、laserBeam/bossSummon 事件）
- [x] 阶段二：engine（updateOrbs/rollUpgrades 4 张/fireLaser 光束重写/Boss 四技能/小兵四特性）+ render（拾取圈调用、beams 特效）
- [x] 阶段三：survivor.astro（删强化展示、文案改）+ 测试更新（拾取圈/4 张断言、Boss kit 与特性、激光光束命中、Boss 行为验证）
- [x] 阶段四：`node scripts/test-survivor.mjs`（全部通过，含多关卡整局标定 120s/164s/224s、Boss 战 8.7~9.7s）+ `npm run build` 通过 + 产物确认强化展示已删

## 踩坑与备注

- **小兵特性散列不能用正弦散列**：`sin(levelId×k)` 在整数点上分布极不均匀（第 2~6 关连中三次「裂殖」），轮换制 `pool[(levelId-2) % 4]` 才能保证相邻关必不同。词条 mutationsOf 的散列是既有上线行为，未动。
- **Boss 技能不落实体字段**：trait/kit 不存进 Enemy，引擎每帧从 `levelConfig(s.levelId)` 现取——手搓实体的测试用例无需补字段。
- **Boss 弹幕伤害原写死 10 不随关卡涨**，与怪血增长脱节，本轮乘上 `damageMul` 一并修掉。
- 激光光束 `fx.beams` 生命周期 0.22s，渲染复用 hexA/lineCap 模式；`bossSummon` 事件只为测试断言服务，渲染层不消费。
- 提交/发版待用户要求。
