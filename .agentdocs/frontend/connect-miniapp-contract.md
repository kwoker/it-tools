# 接水管通电 · 小程序适配契约

网页试水版的核心逻辑在 `src/games/connect/`，**零 DOM/BOM 依赖**。复刻到微信小程序时，逻辑文件原样拷贝，**只写渲染层与平台适配层**。

## 一、必须原样复用的文件（不要改一行）

| 文件 | 职责 |
|---|---|
| `types.ts` | 方向掩码、Level/GameState/KeyValueStore 类型 |
| `rng.ts` | 确定性随机、日期种子（北京时间） |
| `level.ts` | 无限关卡生成（逆向生成树保证有解） |
| `engine.ts` | 状态机：旋转、通电 BFS、通关判定、提示、结算星级 |
| `progress.ts` | 进度/段位/打卡/道具（依赖 KeyValueStore 接口） |

这些文件不含 `localStorage`、`navigator`、`window`、`document` 等任何平台 API。

## 二、小程序需要写的适配层

### 1. 存储适配器（替代 `storage.ts` 的 `webStore`）

```ts
import type { KeyValueStore } from './types';

// 小程序：用 wx 同步存储，接口与网页版一致
export const miniStore: KeyValueStore = {
  get: (key) => {
    try { return wx.getStorageSync(key) || null; } catch { return null; }
  },
  set: (key, value) => {
    try { wx.setStorageSync(key, value); } catch { /* 存储满/禁用时忽略 */ }
  },
};
```

`progress.ts` 的四个函数签名不变：`loadProgress(store)` / `saveProgress(store, p)` / `completeLevel(p, id, stars)` / `completeDaily(p, date, stars)`。

### 2. 分享适配器（替代网页 `navigator.share` 分支）

网页版在 `src/pages/toys/connect.astro` 的 `cn-share` 点击回调里内联了分享逻辑；小程序端改为：

```ts
// 分享成功后调用 grantShareReward(progress) 加 1 个提示，与网页版规则一致
// 用 <button open-type="share"> 或 wx.showShareMenu + onShareAppMessage
onShareAppMessage() {
  return {
    title: `我在接水管通电闯到第 ${p.maxLevel} 关，段位：${rankOf(p.stars)}`,
    path: '/pages/index/index?from=share',
  };
}
// 在 onShareAppMessage 的 success 回调里：progress = grantShareReward(progress); saveProgress(miniStore, progress);
```

规则层 `grantShareReward(p)` 在 `progress.ts` 中已实现，无需改逻辑。

### 3. 渲染层（WXML + WXSS + 页面 TS）

数据契约（页面 `setData` 的形状）：

```ts
interface PipeVM {
  idx: number;
  mask: number;        // 当前朝向，决定画哪几条管段
  on: boolean;         // 是否通电（energized(state).has(idx)）
  isStart: boolean;
  isEnd: boolean;
  cls: string;         // 'cn-cell on src' 这类组合
}
```

渲染流程（与网页脚本一一对应）：

1. `setData` 时调 `startLevel(id)` 或 `startDaily(dateKey)` 得到 `GameState`
2. 用户点格子 → `rotateCell(state, idx)` → `checkWin(state)` → 重新计算 `energized(state)` → 生成 `PipeVM[]` → `setData`
3. 通关 → `result(state)` 拿星级 → `completeLevel`/`completeDaily` → `saveProgress`
4. 提示按钮 → 检查 `progress.hints > 0` → 扣 1 → `useHint(state)` → 同上重渲染

管道图形：网页用内联 SVG，小程序可用 `<canvas type="2d">` 或 WXML 里用多个 `<view class="pipe-seg">` 绝对定位拼管段（4 个方向的线段 + 中心圆点），按 `mask` 的 4 个位决定哪些段可见。

## 三、API 速查（逻辑层导出的函数）

```ts
// level.ts
generateLevel(id: number): Level
generateDaily(dateKey: string): Level
gridSizeForLevel(id: number): number

// engine.ts
startLevel(id): GameState
startDaily(dateKey): GameState
rotateCell(state, idx): GameState        // 纯函数，返回新 state
energized(state): Set<number>            // 通电格子集合
checkWin(state): GameState               // 终点通电即 won=true
useHint(state): GameState                // 摆正主干上第一个未对的格子
result(state): { stars, seconds, moves, hintsUsed }

// progress.ts（传入 store 调用）
loadProgress(store): Progress
saveProgress(store, p): void
completeLevel(p, levelId, stars): Progress
completeDaily(p, dateKey, stars): Progress
rankOf(stars): string
grantShareReward(p): Progress
```

## 四、验证要求

复刻后跑与 `scripts/test-connect.mjs` 等价的小程序逻辑自测（可直接把逻辑文件用 esbuild 打包成 node 脚本跑）：
- 200 关 + 10 个日期关卡摆正后必须通关
- 同一关两次生成完全一致
- 开局不能已通关
- 进度存档写入生效

## 五、已知网页版交互约定（小程序要对齐）

- 点击格子旋转 90°（小程序建议用 `bindtap`，不用长按）
- 直线管（N+S / E+W）旋转后图形对称，网页版加了偏心小圆点标记，小程序渲染时也要给对称管道一个朝向提示，否则用户以为点击无效
- 起点 🔌、终点 💡 图标覆盖在管道中心之上
- 分享是"得提示"而非"强制复活"，符合平滑递增的难度定位
