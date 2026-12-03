# 261203 跳格子蓄力跳游戏（网页试水 + 后续小程序复刻）

## 定位与玩法

- 玩具箱新游戏：**跳格子**，跳一跳血缘的蓄力跳距离玩法 + 码得清程序员人格换皮
- **无尽模式**：没有关卡概念，一直跳下去直到死亡（用户拍板 2026-12-03）
- 核心循环：小人站在格子上 → 按住蓄力、松手起跳 → 落点必须在下一块格子内；跳中格子中心给连击翻倍（2/4/8/16/32），普通落点连击清零；落空即死
- 差异化：格子做成代码块样式、毒舌死亡文案、连击是「连续 perfect commit」

## 架构（照接水管/割草固定管线）

- 逻辑层 `src/games/jump/`：纯 TS 零 DOM/BOM，整目录可拷贝复刻小程序
  - `types.ts` 类型 + KeyValueStore 注入式存储接口
  - `rng.ts` xorshift32（从 connect 复制保持自包含）
  - `config.ts` 全部手感参数集中（蓄力曲线/重力/格子宽窄/中心容差/得分），调手感只动这里
  - `engine.ts` 状态机（ready/charging/flying/dead）+ 物理推进 + 无尽格子生成 + 判定，`tick()` 返回事件给渲染层
  - `progress.ts` 最高分/局数/跳数统计（KeyValueStore）
  - `storage.ts` 网页端 localStorage 适配器
- 渲染层 `src/pages/toys/jump.astro`：全屏舞台 Canvas（fixed z-9999、ESC 收工），动态 DOM 样式一律 `:global()`
- 自测 `scripts/test-jump.mjs`：esbuild 打包逻辑层 + 随机模拟 + 不变量断言，不引入测试框架

## 物理与判定设计

- y 轴向上：格子顶面 top ∈ [0..8]，重力 g=100 单位/s²
- 蓄力 p ∈ [0,1]（按住时长 / MAX_CHARGE），跳距 L = MIN + p*(MAX-MIN)（MIN=8, MAX=110）
- 飞行时间 T = 0.5 + 0.25p，起跳 vy0 = g·T/2 + Δh/T（Δh 为目标格顶相对高差）——抛物线保证精确落到目标高度平面
- 判定只看**下一块格子**（经典跳一跳规则，跳过头越过不算落点）：下降穿过目标格顶平面时，横向落点在格内 → 落地；不在 → 死亡（short/overshoot）；y < -6 兜底死
- 无尽生成：gap 随分数 18→46 递增、宽 30→14 递减、高度 ±3 随机步进；构造上保证任意分数段「中心点距离 ∈ (MIN_JUMP, MAX_JUMP)」恒可达
- 得分：普通落 +1 连击清零；中心落连击+1 得 2^combo（封顶 32）

## TODO

- [x] 逻辑层五件套（types/rng/config/engine/progress/storage）
- [x] 网页渲染层 jump.astro（Canvas + 全屏舞台 + 死亡结算层）
- [x] 自测 scripts/test-jump.mjs（完美玩法不死不变量 + 随机模拟不变量断言）
- [x] 玩具箱列表入口 + `.agentdocs/index.md` 登记
- [x] `npm run build` 通过
- [ ] 小程序复刻（阶段三，网页试水后再启动，届时补 `frontend/jump-miniapp-contract.md`）

## 踩坑记录

- **`display:flex` 会盖掉 `[hidden]` 属性的 UA `display:none`**：结算层 `.jp-over` 带了 `hidden` 属性却始终显示，进页面直接弹「再来一局」，原因是作者样式 `.jp-over{display:flex}` 优先级高于 UA 的 `[hidden]{display:none}`。修法：显式写 `.jp-over[hidden]{display:none}`。站内其它用 `hidden` + 自定义 display 的元素同理
