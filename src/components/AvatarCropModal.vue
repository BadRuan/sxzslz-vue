<script setup lang="ts">
/**
 * 更换头像弹窗：选图 → 正方形 1:1 居中裁剪导出 256×256 → POST /image/ → PUT /users/me/avatar。
 * 上传成功后同步 auth 与 baseinfo store（顶栏/个人页即时更新）；「删除头像」恢复默认 SVG。
 * 裁剪为固定比例居中（无拖拽/缩放/旋转），与预览的 object-fit: cover 口径一致。
 */
import { ref, watch } from 'vue';
import AppModal from '@/components/AppModal.vue';
import UserAvatar from '@/components/UserAvatar.vue';
import { useAuthStore } from '@/store/auth';
import { useBaseinfoStore } from '@/store/base';
import apiService, { type UploadPhase, type UploadResult } from '@/utils/apiService';
import { api_error_detail } from '@/utils/apiError';
import { IMAGE_ACCEPT, validate_images } from '@/utils/upload';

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

const file_input = ref<HTMLInputElement | null>(null);
const selected_file = ref<File | null>(null);
const preview_url = ref<string | null>(null);
const busy = ref(false);
const error = ref('');
const percent = ref(0);
const phase = ref<UploadPhase>('uploading');

const close = () => emit('update:modelValue', false);

/** 每次打开重置状态；关闭时清理预览 URL */
watch(() => props.modelValue, (open) => {
    if (open) {
        selected_file.value = null;
        error.value = '';
        percent.value = 0;
    } else if (preview_url.value) {
        URL.revokeObjectURL(preview_url.value);
        preview_url.value = null;
    }
});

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
    selected_file.value = file;
    if (preview_url.value) URL.revokeObjectURL(preview_url.value);
    preview_url.value = URL.createObjectURL(file);
};

const load_image = (src: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败，请换一张重试'));
    img.src = src;
});

/** 正方形 1:1 居中裁剪并缩放到 256×256（行业通用头像尺寸） */
const crop_square = (img: HTMLImageElement, mime: string): Promise<Blob> =>
    new Promise((resolve, reject) => {
        const size = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = (img.naturalWidth - size) / 2;
        const sy = (img.naturalHeight - size) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            reject(new Error('当前浏览器不支持图片裁剪，请更换浏览器后重试'));
            return;
        }
        ctx.drawImage(img, sx, sy, size, size, 0, 0, 256, 256);
        canvas.toBlob(
            (blob) => (blob ? resolve(blob) : reject(new Error('图片处理失败，请换一张重试'))),
            mime, 0.92,
        );
    });

const save_avatar = async () => {
    const file = selected_file.value;
    const preview = preview_url.value;
    if (!file || !preview || busy.value) return;
    busy.value = true;
    error.value = '';
    try {
        const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/png';
        const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
        const blob = await crop_square(await load_image(preview), mime);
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
            <!-- 选中图片后显示正方形裁剪预览；未选择时展示当前头像（无则默认 SVG） -->
            <div v-if="preview_url" class="avatar">
                <div class="h-28 w-28 overflow-hidden rounded-full">
                    <img :src="preview_url" class="h-full w-full object-cover" alt="头像预览" />
                </div>
            </div>
            <UserAvatar v-else :url="currentUrl" :nickname="auth_store.user?.nickname"
                size-class="h-28 w-28" />

            <p class="text-center text-xs text-base-content/55">
                支持 JPG / PNG / WebP / GIF / BMP 等常见图片；将按正方形 1:1 居中裁剪，导出 256×256。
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
