// 向量加载接口：页面层 fetch 静态数据后在此组装成 VectorData
// 逻辑层只认 VectorData（words + data + dim），不关心是 fetch 还是小程序读缓存
// 二进制格式：vectors.bin 是 words.length × dim 的 uint8 矩阵（行主序，值 = 真实 int8 + 128）

import type { VectorData } from './types';

/** 从词表 + 二进制向量字节组装 VectorData */
export function assembleVectors(words: string[], bytes: Uint8Array, dim: number): VectorData {
  if (bytes.length !== words.length * dim) {
    throw new Error(`向量数据体积不符：期望 ${words.length * dim}，实际 ${bytes.length}`);
  }
  return { words, data: bytes, dim };
}

/** fetch 词表 JSON + 向量二进制（网页端用，base 路径由调用方传）
 * 文件名约定：${name}.json + vectors.bin（构建脚本产物固定叫 vectors.bin） */
export async function fetchVectors(base: string, name: string, dim: number): Promise<VectorData> {
  const [wordsRes, binRes] = await Promise.all([
    fetch(`${base}/${name}.json`),
    fetch(`${base}/vectors.bin`),
  ]);
  if (!wordsRes.ok || !binRes.ok) throw new Error(`词向量加载失败：${name}`);
  const words: string[] = await wordsRes.json();
  const bytes = new Uint8Array(await binRes.arrayBuffer());
  return assembleVectors(words, bytes, dim);
}
