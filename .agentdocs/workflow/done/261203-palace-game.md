# 妃子晋升宫斗游戏（/toys/palace/）

## 需求

一介凡人宫斗晋升游戏：从秀女一步步走到皇后（或止步各品级），过程有晋升动画、选择分支，不同选择到达不同高度与结局。

## 玩法设计

- 开局出身 4 种：官家千金/商贾之女/寒门秀女/罪臣之女，决定初始属性与隐藏资源
- 五维属性：容貌 / 心机 / 圣宠 / 人脉 / 威望 + 隐藏好感（皇帝/太后/派系）
- 品级阶梯 9 级：秀女→答应→常在→贵人→嫔→妃→贵妃→皇贵妃→皇后，每级属性门槛+圣宠/子嗣条件
- 回合推进：一回合一段时日，从当前品级事件池抽 3 张事件卡选 1（请安/争宠/构陷/危机/机缘/子嗣/太后线）
- 堕落值：失宠/被陷害/危机失败累积，满则跌级或坏结局
- 结局映射：最终品级 × 关键选择 × 堕落值 → 十余种结局（君临后宫/宠冠六宫/高位善终/打入冷宫/赐死/自请出宫/太后线彩蛋…）
- 动画：册封全屏转场（圣旨展开/凤冠加冕）、属性飘字、事件卡翻转、坏结局暗场；纯 CSS+DOM，无 canvas

## 架构约定

- `src/games/palace/` 自包含（types/rng/config/engine/progress），逻辑层纯零 DOM
- 事件数据按品级阶段拆文件，遵守单文件 1000 行红线
- 页面 `/toys/palace/`，Astro scoped CSS 对 JS 动态插入 DOM 无效，样式必须 `:global()`

## 文件规划

- `src/games/palace/types.ts` / `rng.ts`
- `src/games/palace/config.ts` — 出身/属性/品级/结局表
- `src/games/palace/events-*.ts` — 分品级事件数据（秀女-低位/中位/高位）
- `src/games/palace/engine.ts` — 回合推进/事件抽取/晋升判定/结局
- `src/games/palace/progress.ts` — localStorage 结局图鉴存档
- `src/pages/toys/palace.astro` + `scripts/test-palace.mjs`

## TODO

- [x] 全部完成（2026-12-03 提交 ebf6eb8）

## 实测记录

- 引擎 API：`startPalace(originId, seed)` / `pickCard(state, cardIdx, choiceIdx)` 返回 `{ feedback, promotion }` / `drawCards(state)` 已导出（测试可强制重发牌）/ `endPalace(state, endingId?)`
- 300 局随机模拟不变量全绿；初版「自请出宫」结局占 192/300——已加门槛：圣心>30 且堕落<40 时不发 s-leave 事件
- 测试坑：startPalace 在开局品级时已发好手牌，事后改 rank 不会重发，须再调 `drawCards`
- 立即结局约定：事件 effect.flags 里写 `ending:xxx` 标记，引擎结算后自动剔除；太后线 s-emperor-death 仅 rank≥6 发牌时出现
- 数值平衡：晋升考核每 5 回合一次，门槛梯度 PROMOTE_REQS 0→7；堕落值 85 降位、100 赐死；圣心≤5 连续两次考核进冷宫；60 回合按位分结算
