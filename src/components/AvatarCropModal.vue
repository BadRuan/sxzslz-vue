<script setup lang="ts">
/**
 * 更换头像弹窗：选图 → 在预览区拖动方框选取区域（方向键微调）→ 正方形裁剪导出 256×256
 * → POST /image/ → PUT /users/me/avatar。
 * 上传成功后同步 auth 与 baseinfo store（顶栏/个人页即时更新）；「删除头像」恢复默认 SVG。
 * 裁剪框默认取图片居中正方形、完全不拖动直接保存即改动前的效果；坐标系一律是图片原始像素，
 * 屏幕像素与图片像素之间用 scale 换算。
 */
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import AppModal from '@/components/AppModal.vue';
import UserAvatar from '@/components/UserAvatar.vue';
import { useAuthStore } from '@/store/auth';
import { useBaseinfoStore } from '@/store/base';
import apiService, { type UploadPhase, type UploadResult } from '@/utils/apiService';
import { api_error_detail } from '@/utils/apiError';
import { IMAGE_ACCEPT, validate_images } from '@/utils/upload';
import { type CropRect, clamp_crop, crop_min_size, initial_crop } from '@/utils/crop';

const props = withDefaults(defineProps<{
    modelValue: boolean,
    /** 当前头像 URL（无头像为 null），用于展示与「删除头像」入口 */
    currentUrl?: string | null,
}>(), { currentUrl: null });

const emit = defineEmits<{
    'update:modelValue': [value: boolean],
}>();

const auth_store = useAuthStore();
const baseinfo_store = useBaseinfoStore();

/** 拖拽模式：移动整个框，或拖动四角改大小 */
type DragMode = 'move' | 'tl' | 'tr' | 'bl' | 'br';
type DragState = { mode: DragMode, start_x: number, start_y: number, origin: CropRect };

const file_input = ref<HTMLInputElement | null>(null);
const canvas_el = ref<HTMLCanvasElement | null>(null);
const selected_file = ref<File | null>(null);
const preview_url = ref<string | null>(null);
/** 已加载的预览图，只在绘制时使用；随预览 URL 一起释放 */
const preview_img = ref<HTMLImageElement | null>(null);
/** 裁剪框，图片原始像素坐标；未选图时为 null */
const crop = ref<CropRect | null>(null);
const drag = ref<DragState | null>(null);
const busy = ref(false);
const error = ref('');
const percent = ref(0);
const phase = ref<UploadPhase>('uploading');
/** 图片像素 → CSS 像素比例，随容器宽度重算 */
let scale = 1;
/** 画布内框外遮罩，代替外层圆角容器（canvas 方角无法直接圆角裁剪） */
let mask_layer: HTMLCanvasElement | null = null;
/** 预览区可用宽度（父容器宽度），作为画布尺寸的唯一基准，不受画布自身 style 影响 */
let base_w = 0;

/** 预览高度上限：竖长图不撑爆弹窗 */
const MAX_PREVIEW_H = 320;

/** 圆角矩形路径：roundRect 不可用时用 arcTo 手写，兼容老浏览器 */
const draw_rounded_rect = (
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number, r: number,
): void => {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, r);
        return;
    }
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
};

/** 重算预览区基准宽度：父容器宽度，画布宽度为 auto 时回退到自身宽度 */
const measure_base = (): void => {
    const canvas = canvas_el.value;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    base_w = host.clientWidth || canvas.clientWidth;
};

/** 窗口尺寸变化是按内容渲染的，弹窗宽度随之改变：重取基准并重绘 */
const on_resize = (): void => {
    measure_base();
    draw();
};

const close = () => emit('update:modelValue', false);

/** 每次打开重置状态；关闭时清理预览 URL（此时画布已卸载，不会有进行中的绘制） */
watch(() => props.modelValue, (open) => {
    if (open) {
        selected_file.value = null;
        error.value = '';
        percent.value = 0;
        reset_preview();
    } else {
        reset_preview();
    }
});

window.addEventListener('resize', on_resize);
onBeforeUnmount(() => window.removeEventListener('resize', on_resize));

/** 释放预览资源：先清空引用再 revoke，保证不会在绘制中途被回收 */
const reset_preview = () => {
    drag.value = null;
    crop.value = null;
    preview_img.value = null;
    if (preview_url.value) URL.revokeObjectURL(preview_url.value);
    preview_url.value = null;
};

const pick = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // 允许连续选择同一文件
    if (!file) return;
    const invalid = validate_images([file]);
    if (invalid) {
        error.value = invalid;
        return;
    }
    error.value = '';
    reset_preview();
    selected_file.value = file;
    preview_url.value = URL.createObjectURL(file);
    void prepare_crop();
};

const load_image = (src: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败，请换一张重试'));
    img.src = src;
});

/** 载入预览图、算初始居中裁剪框，等 DOM 更新后按容器尺寸绘制 */
const prepare_crop = async (): Promise<void> => {
    const url = preview_url.value;
    if (!url) return;
    try {
        const img = await load_image(url);
        if (preview_url.value !== url) return; // 期间又换了图
        preview_img.value = img;
        crop.value = initial_crop(img.naturalWidth, img.naturalHeight);
        await nextTick();
        measure_base();
        draw();
    } catch (e) {
        error.value = api_error_detail(e, '图片加载失败，请换一张重试');
    }
};

/**
 * 按画布实际显示尺寸绘制：原图铺满 → 生成框外遮罩（destination-out 抠洞，保持圆角）
 * → 清空 → 遮罩上屏 → 框内重画原图 → 白框与四角控制点。
 */
const draw = (): void => {
    const canvas = canvas_el.value;
    const img = preview_img.value;
    const rect = crop.value;
    if (!canvas || !img || !rect) return;

    // 宽度基准取父容器（base_w），不读 canvas.clientWidth：后者改过 style 后就不再等于容器宽度
    const base = base_w || 0;
    if (!base) return;
    const dpr = window.devicePixelRatio || 1;
    // 高度封顶 320，超限时按高度反算宽度，避免竖长图撑爆弹窗
    const css_h = Math.min(MAX_PREVIEW_H, Math.round(base * img.naturalHeight / img.naturalWidth));
    const css_w = Math.round(css_h * img.naturalWidth / img.naturalHeight);
    canvas.style.width = `${css_w}px`;
    canvas.style.height = `${css_h}px`;
    canvas.width = Math.round(css_w * dpr);
    canvas.height = Math.round(css_h * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
        error.value = '当前浏览器不支持图片裁剪，请更换浏览器后重试';
        return;
    }
    scale = css_w / img.naturalWidth;
    const w = css_w;
    const h = css_h;
    const rx = rect.x * scale;
    const ry = rect.y * scale;
    const rs = rect.size * scale;
    const radius = Math.min(rs / 2, w / 2, h / 2); // 框居中时与旧圆形预览一致

    if (!mask_layer) mask_layer = document.createElement('canvas');
    mask_layer.width = canvas.width;
    mask_layer.height = canvas.height;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // 平铺原图：圆角外自然被清空，无需额外裁切路径
    ctx.drawImage(img, 0, 0, w, h);

    // 遮罩：整块半透明黑，中间按圆角框抠掉
    const mask_ctx = mask_layer.getContext('2d');
    if (mask_ctx) {
        mask_ctx.setTransform(1, 0, 0, 1, 0, 0);
        mask_ctx.clearRect(0, 0, mask_layer.width, mask_layer.height);
        mask_ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        mask_ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        mask_ctx.fillRect(0, 0, css_w, css_h);
        mask_ctx.globalCompositeOperation = 'destination-out';
        draw_rounded_rect(mask_ctx, rx, ry, rs, rs, radius);
        mask_ctx.fill();
        ctx.drawImage(mask_layer, 0, 0, css_w, css_h);
    }

    // 框内不受遮罩影响，重画一遍原图
    ctx.drawImage(img, rect.x, rect.y, rect.size, rect.size, rx, ry, rs, rs);

    // 白色细框 + 四角实心圆点（深色描边，深色图片上也可见）
    draw_rounded_rect(ctx, rx, ry, rs, rs, radius);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 2;
    for (const [cx, cy] of corner_points(rx, ry, rs)) {
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }
};

/** 四角控制点屏幕坐标（左上、右上、左下、右下） */
const corner_points = (rx: number, ry: number, rs: number): [number, number][] =>
    [[rx, ry], [rx + rs, ry], [rx, ry + rs], [rx + rs, ry + rs]];

/** 指针的图片坐标 */
const to_image_xy = (event: PointerEvent): { x: number, y: number } | null => {
    const canvas = canvas_el.value;
    if (!canvas) return null;
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
};

const on_pointer_down = (event: PointerEvent): void => {
    const rect = crop.value;
    const img = preview_img.value;
    if (!rect || !img || busy.value) return;
    const point = to_image_xy(event);
    if (!point) return;
    // 命中判定在屏幕像素里算：20px 屏幕半径听起来才一致
    const hit = 20 / scale;
    const right = rect.x + rect.size;
    const bottom = rect.y + rect.size;
    let mode: DragMode | null = null;
    if (Math.hypot(point.x - rect.x, point.y - rect.y) <= hit) mode = 'tl';
    else if (Math.hypot(point.x - right, point.y - rect.y) <= hit) mode = 'tr';
    else if (Math.hypot(point.x - rect.x, point.y - bottom) <= hit) mode = 'bl';
    else if (Math.hypot(point.x - right, point.y - bottom) <= hit) mode = 'br';
    else if (point.x >= rect.x && point.x <= right && point.y >= rect.y && point.y <= bottom) mode = 'move';
    if (!mode) return;

    canvas_el.value?.focus(); // 让方向键微调即刻可用
    event.preventDefault();
    event.currentTarget instanceof HTMLElement && event.currentTarget.setPointerCapture(event.pointerId);
    drag.value = {
        mode,
        start_x: event.clientX,
        start_y: event.clientY,
        origin: { ...rect },
    };
};

const on_pointer_move = (event: PointerEvent): void => {
    const state = drag.value;
    const img = preview_img.value;
    if (!state || !img) return;
    event.preventDefault();
    const dx = (event.clientX - state.start_x) / scale;
    const dy = (event.clientY - state.start_y) / scale;
    const o = state.origin;
    let next: CropRect;

    if (state.mode === 'move') {
        next = { x: o.x + dx, y: o.y + dy, size: o.size };
    } else {
        // 角模式以对角为锚点，边长取指针到锚点的较小跨度，保证正方形
        const anchor_x = state.mode === 'tl' || state.mode === 'bl' ? o.x + o.size : o.x;
        const anchor_y = state.mode === 'tl' || state.mode === 'tr' ? o.y + o.size : o.y;
        const span_x = Math.abs(point_span(anchor_x, o.x + dx, state.mode === 'tl' || state.mode === 'bl'));
        const span_y = Math.abs(point_span(anchor_y, o.y + dy, state.mode === 'tl' || state.mode === 'tr'));
        const size = Math.min(
            Math.max(Math.min(span_x, span_y), crop_min_size(scale)),
            img.naturalWidth, img.naturalHeight,
        );
        next = {
            size,
            x: state.mode === 'tl' || state.mode === 'bl' ? anchor_x - size : anchor_x,
            y: state.mode === 'tl' || state.mode === 'tr' ? anchor_y - size : anchor_y,
        };
    }

    crop.value = clamp_crop(next, img.naturalWidth, img.naturalHeight);
    draw();
};

/** 从锚点指向指针一侧的跨度；拖过锚点反向时不产生负边长 */
const point_span = (anchor: number, pointer: number, negative: boolean): number =>
    negative ? anchor - pointer : pointer - anchor;

const end_drag = (event: PointerEvent): void => {
    const el = event.currentTarget;
    if (el instanceof HTMLElement && el.hasPointerCapture(event.pointerId)) {
        el.releasePointerCapture(event.pointerId);
    }
    drag.value = null;
};

/** 方向键微调：步进是图片像素（不乘 scale），Shift 加速到 10px */
const on_keydown = (event: KeyboardEvent): void => {
    const rect = crop.value;
    const img = preview_img.value;
    if (!rect || !img) return;
    const step = event.shiftKey ? 10 : 1;
    let dx = 0;
    let dy = 0;
    if (event.key === 'ArrowLeft') dx = -step;
    else if (event.key === 'ArrowRight') dx = step;
    else if (event.key === 'ArrowUp') dy = -step;
    else if (event.key === 'ArrowDown') dy = step;
    else return;
    event.preventDefault(); // 防页面滚动
    crop.value = clamp_crop({ x: rect.x + dx, y: rect.y + dy, size: rect.size }, img.naturalWidth, img.naturalHeight);
    draw();
};

/** 正方形裁剪（rect 为图片像素坐标）并缩放到 256×256（行业通用头像尺寸） */
const crop_square = (img: HTMLImageElement, mime: string, rect: CropRect): Promise<Blob> =>
    new Promise((resolve, reject) => {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            reject(new Error('当前浏览器不支持图片裁剪，请更换浏览器后重试'));
            return;
        }
        // rect 取值保留小数：奇偶差为奇数时居中位置是 .5，取整会偏半像素
        ctx.drawImage(img, rect.x, rect.y, rect.size, rect.size, 0, 0, 256, 256);
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('图片处理失败，请换一张重试'))),
            mime, 0.92,
        );
    });

const save_avatar = async () => {
    const file = selected_file.value;
    const img = preview_img.value;
    if (!file || !img || busy.value) return;
    busy.value = true;
    error.value = '';
    try {
        const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/png';
        const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
        const rect = crop.value ?? initial_crop(img.naturalWidth, img.naturalHeight);
        const blob = await crop_square(img, mime, rect);
        const avatar_file = new File([blob], `avatar-${Date.now()}.${ext}`, { type: mime });
        const uploaded = await apiService.uploadWithProgress<UploadResult>('/image/', avatar_file, {
            on_progress: (p) => { percent.value = p; },
            on_phase: (ph) => { phase.value = ph; },
        });
        const avatar_url = await auth_store.set_avatar(uploaded.slug);
        sync_baseinfo(avatar_url);
        close();
    } catch (e) {
        error.value = api_error_detail(e, '头像保存失败，请稍后重试');
    } finally {
        busy.value = false;
    }
};

const delete_avatar = async () => {
    if (busy.value) return;
    busy.value = true;
    error.value = '';
    try {
        const avatar_url = await auth_store.clear_avatar();
        sync_baseinfo(avatar_url);
        close();
    } catch (e) {
        error.value = api_error_detail(e, '头像删除失败，请稍后重试');
    } finally {
        busy.value = false;
    }
};

/** 同步基础信息用户列表（个人页头像数据源），本人行即时更新，无需重新拉取 */
const sync_baseinfo = (avatar_url: string | null) => {
    const me = auth_store.user;
    if (!me) return;
    const row = baseinfo_store.users.find(u => u.id === me.id);
    if (row) row.avatar_url = avatar_url;
};
</script>

<template>
    <AppModal :model-value="modelValue" max-width="max-w-sm" title="更换头像"
        @update:model-value="(v) => emit('update:modelValue', v)">
        <div class="flex flex-col items-center gap-4">
            <!-- 选中图片后显示可拖动裁剪框；未选择时展示当前头像（无则默认 SVG）。
                 预览区宽度由 JS 显式控制，容器用 flex 居中，窄画布（竖长图）不会贴左 -->
            <div v-if="preview_url" class="flex w-full justify-center">
                <canvas ref="canvas_el" class="block touch-none cursor-move rounded-full"
                    tabindex="0" role="img" aria-label="头像裁剪预览，可拖动方框或四角选择区域" @pointerdown="on_pointer_down"
                    @pointermove="on_pointer_move" @pointerup="end_drag" @pointercancel="end_drag"
                    @keydown="on_keydown" @dragstart.prevent></canvas>
            </div>
            <UserAvatar v-else :url="currentUrl" :nickname="auth_store.user?.nickname"
                size-class="h-28 w-28" />

            <p class="text-center text-xs text-base-content/55">
                支持 JPG / PNG / WebP / GIF / BMP 等常见图片。拖动方框选择头像区域，拖动四角调整大小；
                选中后按方向键可微调。将导出 256×256 正方形头像。
            </p>
            <p v-if="error" role="alert" class="w-full text-center text-sm text-error">{{ error }}</p>

            <div class="flex w-full flex-col gap-2">
                <button type="button" class="btn btn-ghost w-full" :disabled="busy"
                    @click="file_input?.click()">
                    {{ preview_url ? '重新选择图片' : '选择图片' }}
                </button>
                <button v-if="preview_url" type="button" class="btn btn-primary w-full" :disabled="busy"
                    @click="save_avatar">
                    {{ busy ? (phase === 'processing' ? '处理中...' : '上传中...') : '保存头像' }}
                </button>
                <button v-if="currentUrl" type="button" class="btn btn-ghost w-full text-error"
                    :disabled="busy" @click="delete_avatar">
                    删除头像（恢复默认）
                </button>
            </div>

            <progress v-if="busy" class="progress progress-primary w-full" :value="percent" max="100"></progress>

            <input ref="file_input" type="file" class="hidden" :accept="IMAGE_ACCEPT" @change="pick" />
        </div>

        <template #footer>
            <button type="button" class="btn" :disabled="busy" @click="close">取消</button>
        </template>
    </AppModal>
</template>
