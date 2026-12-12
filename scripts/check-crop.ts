/**
 * 回归检查：头像裁剪框的几何计算（纯函数，不依赖 DOM）。
 *
 * 这里查三件容易出错、但肉眼很难在组件里看出来的事：
 * 1. 极小图（如 50×50）——裁剪框下限不能大于图片本身，否则框比图大、钳制失效；
 * 2. 极端宽高比（如 4000×200）——初始正方形框要能放进短边，且钳制后仍可拖动；
 * 3. 预览尺寸（preview_size）——方图不能被高度上限压小，宽图也不能溢出容器。
 *
 * 运行：node --experimental-strip-types scripts/check-crop.ts
 */
import assert from 'node:assert/strict';
import { type CropRect, clamp_crop, initial_crop, crop_min_size, preview_size } from '../src/utils/crop.ts';

// 极小图：50×50，框不能比图大
assert.deepEqual(initial_crop(50, 50), { x: 0, y: 0, size: 50 });
// 极端宽高比：4000×200，初始框 200，水平居中
assert.deepEqual(initial_crop(4000, 200), { x: 1900, y: 0, size: 200 });
// 拖出左上边界被夹回
assert.deepEqual(clamp_crop({ x: -50, y: -50, size: 200 }, 4000, 200), { x: 0, y: 0, size: 200 });
// 拖出右下边界被夹回
assert.deepEqual(clamp_crop({ x: 9999, y: 9999, size: 200 }, 4000, 200), { x: 3800, y: 0, size: 200 });
// size 超短边被夹
assert.deepEqual(clamp_crop({ x: 0, y: 0, size: 999 }, 4000, 200), { x: 0, y: 0, size: 200 });
// 可拖拽下限：屏幕 32px 换算到图像坐标
assert.equal(crop_min_size(1), 32);
assert.equal(crop_min_size(0.01), 3200);
assert.equal(crop_min_size(1e9), 1, '比例极大时下限兜底为 1，不能为 0');

// 钳制后的框必须落在图内，且拖到边缘仍是合法框（Review Focus 第 2 条）
const inside = (r: CropRect, w: number, h: number): boolean =>
    r.size > 0 && r.x >= 0 && r.y >= 0 && r.x + r.size <= w && r.y + r.size <= h;
assert.ok(inside(clamp_crop({ x: 9999, y: 9999, size: 200 }, 4000, 200), 4000, 200));
assert.ok(inside(initial_crop(4000, 200), 4000, 200));
assert.ok(inside(initial_crop(50, 50), 50, 50));

// 预览尺寸：方图必须铺满容器宽度，不能被高度上限压小（否则方图观感退化）
assert.deepEqual(preview_size(352, 1500, 1500, 320), { width: 352, height: 352 }, '方图宽度必须等于容器宽度');
// 普通横图：按宽度 contain
assert.deepEqual(preview_size(352, 2000, 500, 320), { width: 352, height: 88 });
// 竖长图：高度封顶，宽度按比例反算，且不越过容器
const tall = preview_size(352, 800, 2400, 320);
assert.deepEqual(tall, { width: 107, height: 320 }, '竖长图必须封顶到 320 高');
assert.ok(tall.width <= 352, '反算宽度不能溢出容器');
// 竖图按宽度铺满后仍在上限内：不封顶（800×2400 @352 宽 → 1056 高）
assert.deepEqual(preview_size(352, 800, 2400, 1600), { width: 352, height: 1056 }, '天然高度未超上限时不封顶');
// 刚过上限的竖图也要封顶（边界）
assert.equal(preview_size(352, 300, 900, 320).height, 320);
// 极扁图：宽度不越过容器
const flat = preview_size(352, 4000, 200, 320);
assert.ok(flat.width <= 352, '极扁图宽度不能溢出容器');
assert.ok(flat.height >= 1, '高度不能为 0');
// 退化的容器宽度也不能产生 0 尺寸画布
const tiny = preview_size(0, 100, 100, 320);
assert.ok(tiny.width >= 1 && tiny.height >= 1);

console.log('check-crop: 19 条几何断言全部通过');
