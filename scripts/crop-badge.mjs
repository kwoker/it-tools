// 裁剪 kwoker 徽章：找亮色（徽章）包围盒，外扩 6% 取正方形，让圆形裁切正好框住徽章
import sharp from 'sharp';

const SRC = 'public/kwoker-badge.png';
const img = sharp(SRC);
const { width: W, height: H } = await img.metadata();
const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });

const px = (x, y) => {
  const i = (y * info.width + x) * info.channels;
  return (data[i] + data[i + 1] + data[i + 2]) / 3; // 亮度
};

// 徽章是亮色（金/米白），背景是深色方格：亮度阈值 70 以上算「徽章区域」
let minX = W, minY = H, maxX = 0, maxY = 0;
const STEP = 2;
for (let y = 0; y < H; y += STEP) {
  for (let x = 0; x < W; x += STEP) {
    if (px(x, y) > 70) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}
// 噪点保护：包围盒太小说明没检测到，退化为居中裁切
if (maxX - minX < W * 0.3 || maxY - minY < H * 0.3) {
  minX = W * 0.15; maxX = W * 0.85; minY = H * 0.15; maxY = H * 0.85;
}

const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.06);
const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
const side = Math.min(Math.round(Math.max(maxX - minX, maxY - minY) + pad * 2), W, H);
const left = Math.max(0, Math.min(W - side, Math.round(cx - side / 2)));
const top = Math.max(0, Math.min(H - side, Math.round(cy - side / 2)));

await sharp(SRC)
  .extract({ left, top, width: side, height: side })
  .resize(320, 320)
  .png()
  .toFile('public/kwoker-badge-sq.png');

console.log(`bbox=(${minX},${minY})-(${maxX},${maxY}) crop ${side}px at (${left},${top}) -> 320x320`);
