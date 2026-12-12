/**
 * 头像裁剪框的几何计算（纯函数，不依赖 DOM）。
 *
 * 单独成文件是因为这些是本次唯一有真实算法的地方：组件只负责事件与渲染，
 * 坐标换算、边界钳制、尺寸下限都在这里。日后有测试基建时可直接单测。
 *
 * 坐标系一律是「图片原始像素」，不是屏幕像素；屏幕与图片之间用调用方传入的 scale 换算。
 */
export interface CropRect {
    x: number;
    y: number;
    size: number;
}

/** 把裁剪框夹回图片内：size 不超过短边，x/y 不超过右下边界（负值时归 0）。 */
export const clamp_crop = (rect: CropRect, img_w: number, img_h: number): CropRect => {
    const size = Math.min(rect.size, img_w, img_h);
    const max_x = img_w - size;
    const max_y = img_h - size;
    return {
        size,
        x: max_x < 0 ? 0 : Math.min(Math.max(rect.x, 0), max_x),
        y: max_y < 0 ? 0 : Math.min(Math.max(rect.y, 0), max_y),
    };
};

/** 初始裁剪框：边长取图片短边，居中。极端宽高比时也能完整放进图内。 */
export const initial_crop = (img_w: number, img_h: number): CropRect => {
    const size = Math.min(img_w, img_h);
    return clamp_crop({ x: (img_w - size) / 2, y: (img_h - size) / 2, size }, img_w, img_h);
};

/** 可拖拽下限：屏幕上约 32px，换算回图片像素；1 兜底防止 scale 极大时缩成 0。 */
export const crop_min_size = (scale: number): number => Math.max(1, Math.round(32 / scale));
