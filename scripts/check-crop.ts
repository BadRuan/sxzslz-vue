/**
 * 回归检查：头像裁剪框的几何计算（纯函数，不依赖 DOM）。
 *
 * 这里查两件容易出错、但肉眼很难在组件里看出来的事：
 * 1. 极小图（如 50×50）——裁剪框下限不能大于图片本身，否则框比图大、钳制失效；
 * 2. 极端宽高比（如 4000×200）——初始正方形框要能放进短边，且钳制后仍可拖动。
 *
 * 运行：node --experimental-strip-types scripts/check-crop.ts
 */
import assert from 'node:assert/strict';
import { type CropRect, clamp_crop, initial_crop, crop_min_size } from '../src/utils/crop.ts';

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

console.log('check-crop: 11 条几何断言全部通过');
