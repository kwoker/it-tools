# 码得清摸鱼起始页 · 浏览器扩展

新标签页直达 [摸鱼起始页](https://it.kwoker.com/start/)，并把**浏览器的书签和历史记录**接给起始页
（浏览器安全沙箱不允许网页直接读这两样，必须由扩展代劳转交）。

## 安装（Chrome / Edge 通用，加载未打包）

1. 打开扩展管理页：Chrome 地址栏输 `chrome://extensions`（Edge 输 `edge://extensions`）
2. 打开右上角（Edge 在左侧）的 **开发者模式**
3. 点 **加载已解压的扩展程序**，选本文件夹（`extension/`）
4. 完成：新标签页会直达摸鱼起始页；起始页上的「📑 浏览器书签」「🕘 历史记录」按钮从此显示**真实数据**

> 起始页本身也可以继续用浏览器「设置 → 启动页」指过去，扩展只负责新标签页 + 数据桥。

## 文件说明

| 文件 | 作用 |
|------|------|
| `manifest.json` | MV3 清单：新标签页接管、书签/历史权限、内容脚本注入 it.kwoker.com |
| `newtab.html/js` | 新标签页 → `location.replace` 跳起始页（不留历史记录） |
| `background.js` | 服务工人：真正调用 `chrome.bookmarks` / `chrome.history` 的地方 |
| `bridge.js` | 内容脚本：页面 `postMessage` ↔ 扩展 `runtime` 消息的信使 |

## 数据与隐私

书签、历史**全程留在你浏览器本地**：页面 → 内容脚本 → 后台工人查询 → 原路返回，
没有任何网络请求，不上传任何数据。网页侧代码在 [src/pages/start.astro](../src/pages/start.astro)。

## 改了代码怎么更新

扩展管理页里点该扩展卡片上的 **刷新（↻）** 按钮，再刷新起始页即可。
