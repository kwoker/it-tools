// 存档适配层：网页传 localStorage 适配器，小程序传 wx 适配器
// 逻辑层不直接碰任何平台 API（与站内 connect/survivor 同约定）

import type { KeyValueStore } from './types';

/** 网页端适配器 */
export const webStore: KeyValueStore = {
  get(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); } catch { /* 隐私模式忽略 */ }
  },
};
