<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import apiService from '@/utils/apiService';
import { api_error_detail } from '@/utils/apiError';
import { render_markdown } from '@/utils/markdown';
import { doc_icon_for } from '@/utils/docIcon';
import { url_prefix } from '@/utils/baseInfo';
import {
    IMAGE_ACCEPT,
    DOCUMENT_ACCEPT,
    DOCUMENT_LIMIT_HINT,
    validate_images,
    validate_documents,
    format_bytes,
} from '@/utils/upload';
import {
    build_editor_extensions,
    insert_text as editor_insert_text,
    prefix_line as editor_prefix_line,
    wrap_selection as editor_wrap_selection,
} from '@/utils/mdEditor';

/**
 * Markdown 编辑器（新增/编辑文章共用）：
 * - 编辑区：CodeMirror 6（补全/回车续列表/==高亮==，内核配置见 src/utils/mdEditor.ts）
 * - 左侧编辑、右侧实时预览（预览走 src/utils/markdown.ts，与文章详情页同一条渲染管线，
 *   站内相对路径图片/附件会自动补前缀，已上传图片可直接显示）
 * - 工具栏：加粗/斜体/标题/列表/引用/链接/高亮包裹选区
 * - 图片库：选择站内已上传图片或直接上传，插入 ![原文件名](slug)
 * - 附件库：选择站内已上传文档或直接上传，插入 [原文件名](slug)（详情页会带类型图标）
 * - 拖拽上传：拖图片/文档到组件内校验后上传，按落点插入 ![原文件名](slug) / [原文件名](slug)
 */
const props = defineProps<{
    /** v-model：Markdown 原文 */
    modelValue: string;
}>();
const emit = defineEmits<{
    'update:modelValue': [value: string];
}>();

/** edit = 只看编辑；split = 左右分栏（默认）；preview = 只看预览 */
const mode = ref<'edit' | 'split' | 'preview'>('split');

/** 空文档提示语（原 textarea placeholder，迁移 CodeMirror 时曾丢失） */
const PLACEHOLDER = '在此输入 Markdown 正文，右侧实时预览；相对路径图片/附件会自动补全为站内地址';
const editor_host = ref<HTMLDivElement | null>(null);
/** CodeMirror 编辑器实例：onMounted 创建挂入 host，onBeforeUnmount 销毁 */
let view: EditorView | null = null;

/** 当前 Markdown 原文（只读镜像；写回走 on_doc_change 的 emit） */
const content = computed((): string => props.modelValue);

/** 实时预览：与文章详情页同一渲染管线（含文档类型图标与 XSS 消毒） */
const preview_html = computed((): string => render_markdown(content.value));

// —— 状态栏数据：随编辑器文档/光标回调实时更新 ——
const char_count = ref(props.modelValue.length);
const line_count = ref(props.modelValue.split('\n').length);
const cursor_line = ref(1);
const cursor_col = ref(1);

// —— 光标处插入 / 包裹选区（改接 mdEditor.ts，直接操作 CodeMirror view）——
/** 把焦点交回编辑器（工具栏点击后调用，光标停在插入/包裹位置） */
const focus_editor = (): void => {
    view?.focus();
};

/** 在光标/选区处插入文本（替换选区），随后聚焦编辑器 */
const insert_text = (text: string): void => {
    if (!view) return;
    editor_insert_text(view, text);
    focus_editor();
};

/** 用 before/after 包裹选区；无选区时插入 placeholder 并选中它 */
const wrap_selection = (before: string, after: string, placeholder: string): void => {
    if (!view) return;
    editor_wrap_selection(view, before, after, placeholder);
    focus_editor();
};

/** 给光标所在行加前缀（标题/列表/引用） */
const prefix_line = (prefix: string): void => {
    if (!view) return;
    editor_prefix_line(view, prefix);
    focus_editor();
};

// —— 编辑区内核：CodeMirror 6 挂载 / v-model 防回环同步 / 销毁 ——
/** 文档变化回调（仅 docChanged 触发）：回写 v-model 并同步状态栏统计 */
const on_doc_change = (doc: string): void => {
    char_count.value = doc.length;
    line_count.value = doc.split('\n').length;
    emit('update:modelValue', doc);
};

/** 光标/选区变化回调：同步状态栏行、列（1-based） */
const on_cursor_change = (line: number, column: number): void => {
    cursor_line.value = line;
    cursor_col.value = column;
};

// —— 分栏双向同步滚动：编辑区 scrollDOM ↔ 预览容器按滚动比例映射，仅 mode === 'split' 生效 ——
const preview_box = ref<HTMLDivElement | null>(null);
/** 方向锁：程序化写对方 scrollTop 前置位、requestAnimationFrame 后解除；锁内忽略 scroll 事件防回环 */
let scroll_lock = false;
/** rAF 节流句柄（0 = 无待执行同步）：同一帧多次 scroll 只在帧末按最新位置同步一次 */
let editor_scroll_raf = 0;
let preview_scroll_raf = 0;

/** 按滚动比例把 from 位置映射写入 to（ratio = scrollTop/(scrollHeight-clientHeight)）；任一端无滚动余量不动作 */
const sync_scroll_ratio = (from: HTMLElement, to: HTMLElement): void => {
    const from_span = from.scrollHeight - from.clientHeight;
    const to_span = to.scrollHeight - to.clientHeight;
    if (from_span <= 0 || to_span <= 0) return;
    scroll_lock = true;
    to.scrollTop = (from.scrollTop / from_span) * to_span;
    requestAnimationFrame((): void => {
        scroll_lock = false;
    });
};

const on_editor_scroll = (): void => {
    if (scroll_lock || mode.value !== 'split' || editor_scroll_raf) return;
    editor_scroll_raf = requestAnimationFrame((): void => {
        editor_scroll_raf = 0;
        if (view && preview_box.value) sync_scroll_ratio(view.scrollDOM, preview_box.value);
    });
};

const on_preview_scroll = (): void => {
    if (scroll_lock || mode.value !== 'split' || preview_scroll_raf) return;
    preview_scroll_raf = requestAnimationFrame((): void => {
        preview_scroll_raf = 0;
        if (view && preview_box.value) sync_scroll_ratio(preview_box.value, view.scrollDOM);
    });
};

/** 挂载 CodeMirror：文档初值取 v-model，扩展来自 mdEditor.ts（补全/按键/主题） */
onMounted((): void => {
    if (!editor_host.value) return;
    view = new EditorView({
        state: EditorState.create({
            doc: props.modelValue,
            extensions: build_editor_extensions({ on_doc_change, on_cursor_change }, PLACEHOLDER),
        }),
        parent: editor_host.value,
    });
    // 同步滚动监听：挂载成对添加（passive），onBeforeUnmount 成对移除
    view.scrollDOM.addEventListener('scroll', on_editor_scroll, { passive: true });
    preview_box.value?.addEventListener('scroll', on_preview_scroll, { passive: true });
});

onBeforeUnmount((): void => {
    if (editor_scroll_raf) cancelAnimationFrame(editor_scroll_raf);
    if (preview_scroll_raf) cancelAnimationFrame(preview_scroll_raf);
    view?.scrollDOM.removeEventListener('scroll', on_editor_scroll);
    preview_box.value?.removeEventListener('scroll', on_preview_scroll);
    view?.destroy();
    view = null;
});

// 防回环：仅外部 v-model 与编辑器文档不一致时才全文替换；emit 回写触发的 watch 因相等直接跳过，
// 连续输入不抖动、光标不跳
watch(() => props.modelValue, (value: string): void => {
    if (view && value !== view.state.doc.toString()) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
    }
});

// v-show 切模式反复隐藏/显示后让 CM 重新测量，避免行号/光标错位（内容不受影响）
watch(mode, (): void => {
    nextTick(() => view?.requestMeasure());
});

// —— 素材面板：图片库 / 附件库（同一面板，按类型切换）——
const panel_kind = ref<'image' | 'document' | null>(null);

const image_list = ref<{ slug: string, raw_filename: string }[]>([]);
const image_loading = ref(false);
const image_uploading = ref(false);

const document_list = ref<{ slug: string, raw_filename: string, size_bytes?: number }[]>([]);
const document_loading = ref(false);
const document_uploading = ref(false);

const panel_error = ref('');
let list_seq = 0;

const is_image = computed((): boolean => panel_kind.value === 'image');

const toggle_panel = (kind: 'image' | 'document'): void => {
    panel_kind.value = panel_kind.value === kind ? null : kind;
    panel_error.value = '';
    if (panel_kind.value === 'image' && image_list.value.length === 0) fetch_list();
    if (panel_kind.value === 'document' && document_list.value.length === 0) fetch_list();
};

/** 按当前面板类型拉取素材列表（GET /image/ 或 /document/，均为上传时间倒序） */
const fetch_list = async (): Promise<void> => {
    const kind = panel_kind.value;
    if (!kind) return;
    const request_seq = ++list_seq;
    panel_error.value = '';
    if (kind === 'image') image_loading.value = true;
    else document_loading.value = true;
    try {
        const res = await apiService.get(kind === 'image' ? '/image/' : '/document/', { page: 1, page_size: 48 });
        if (request_seq !== list_seq || panel_kind.value !== kind) return;
        if (kind === 'image') image_list.value = res.data ?? [];
        else document_list.value = res.data ?? [];
    } catch (error) {
        if (request_seq !== list_seq || panel_kind.value !== kind) return;
        panel_error.value = api_error_detail(error, kind === 'image' ? '获取图库失败' : '获取附件列表失败');
    } finally {
        if (request_seq === list_seq) {
            if (kind === 'image') image_loading.value = false;
            else document_loading.value = false;
        }
    }
};

/** 插入 `![原文件名](slug)`：预览与详情页都会补成 /api/image/slug 直接显示 */
const insert_image = (image: { slug: string, raw_filename: string }): void => {
    insert_text(`![${image.raw_filename}](${image.slug})`);
};

/** 插入 `[原文件名](slug)`：预览与详情页补成 /api/document/slug，详情页自动带类型图标 */
const insert_document = (doc: { slug: string, raw_filename: string }): void => {
    insert_text(`[${doc.raw_filename}](${doc.slug})`);
};

/** 面板内上传：图片与文档走各自接口，成功后插入并刷新列表 */
const pick_upload = async (event: Event): Promise<void> => {
    const kind = panel_kind.value;
    if (!kind) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    const validation_error = kind === 'image' ? validate_images([file]) : validate_documents([file]);
    if (validation_error) {
        panel_error.value = validation_error;
        return;
    }

    if (kind === 'image') image_uploading.value = true;
    else document_uploading.value = true;
    panel_error.value = '';
    try {
        const url = kind === 'image' ? '/image/' : '/document/';
        const res = await apiService.uploadWithProgress(url, file, {});
        if (kind === 'image') insert_image({ slug: res.slug, raw_filename: file.name });
        else insert_document({ slug: res.slug, raw_filename: file.name });
        await fetch_list();
    } catch (error) {
        panel_error.value = api_error_detail(error, kind === 'image' ? '图片上传失败' : '文档上传失败');
    } finally {
        if (kind === 'image') image_uploading.value = false;
        else document_uploading.value = false;
    }
};

// —— 拖拽上传：拖文件进组件校验后上传，在落点插入 ![文件名](slug) / [文件名](slug) ——
/** 拖拽悬停深度：dragenter/dragleave 在子元素间穿梭也成对触发，计数器防遮罩闪烁 */
let drag_depth = 0;
/** 编辑区拖拽高亮遮罩（仅拖文件时显示，拖动文字不显示） */
const dragging = ref(false);
/** 拖拽上传失败提示（行内展示；多条失败用分号合并，不互相覆盖） */
const drop_error = ref('');
/** 上传进度（状态栏显示「上传中 n/m」）；空闲时 upload_total 为 0 */
const upload_total = ref(0);
const upload_index = ref(0);

/** 是否为文件拖拽（编辑器内部拖动文字不触发上传遮罩与拦截） */
const is_file_drag = (event: DragEvent): boolean =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

/**
 * 拖过：仅文件拖拽取消默认动作（表示接受拖放）；非文件拖拽（网页链接/元素）不拦截，
 * 否则整个组件都会接受 drop，落点在编辑区外时 drop 默认动作会导航到被拖 URL 丢失未保存内容
 */
const on_drag_over = (event: DragEvent): void => {
    if (!is_file_drag(event)) return;
    event.preventDefault();
};

/** 拖入：文件拖拽计数 +1 并点亮高亮遮罩 */
const on_drag_enter = (event: DragEvent): void => {
    if (!is_file_drag(event)) return;
    event.preventDefault();
    drag_depth += 1;
    dragging.value = true;
};

/** 拖离：计数归零才熄灭遮罩（子元素 dragleave 不会误灭） */
const on_drag_leave = (event: DragEvent): void => {
    if (!is_file_drag(event)) return;
    drag_depth = Math.max(0, drag_depth - 1);
    if (drag_depth === 0) dragging.value = false;
};

/** 追加一条拖拽失败提示（分号连接，保留同批所有失败原因） */
const append_drop_error = (message: string): void => {
    drop_error.value = drop_error.value ? `${drop_error.value}；${message}` : message;
};

/**
 * 单文件拖拽上传：validate_images 通过走 /image/，否则 validate_documents 通过走 /document/，
 * 两者都不通过记 drop_error。成功在 pos 处插入并返回插入文本（调用方据此顺延下一插入点），
 * 失败返回 null；上传/校验失败均不影响同批其余文件。
 */
const upload_dropped_file = async (file: File, pos: number): Promise<string | null> => {
    const image_error = validate_images([file]);
    const document_error = validate_documents([file]);
    let kind: 'image' | 'document';
    if (image_error === null) kind = 'image';
    else if (document_error === null) kind = 'document';
    else {
        // 两个白名单都不通过：图片类文件展示图片规则文案，其余展示文档规则文案
        append_drop_error(file.type.startsWith('image/') ? image_error : document_error);
        return null;
    }
    try {
        const res = await apiService.uploadWithProgress(kind === 'image' ? '/image/' : '/document/', file, {});
        const text = kind === 'image' ? `![${file.name}](${res.slug})` : `[${file.name}](${res.slug})`;
        if (!view) return null;
        // 上传耗时期间用户继续编辑可能缩短文档，pos 超出末尾时 insert_text 会抛 RangeError
        pos = Math.min(pos, view.state.doc.length);
        editor_insert_text(view, text, pos);
        return text;
    } catch (error) {
        append_drop_error(api_error_detail(error, kind === 'image' ? '图片上传失败' : '文档上传失败'));
        return null;
    }
};

/**
 * 拖放处理：落点取坐标命中的文档位置，命不中（预览区等）回退当前选区 head；
 * 逐文件顺序上传，插入位置顺延到上一次插入末尾（含 Markdown 文本长度偏移）。
 * 仅拦截文件拖拽；编辑器内拖动文字仍走 CodeMirror 默认行为
 * （其内置 drop 会把文件当文本读入，故文件拖拽须在捕获阶段 stopPropagation）。
 */
const on_drop = async (event: DragEvent): Promise<void> => {
    const files = Array.from(event.dataTransfer?.files ?? []);
    drag_depth = 0;
    dragging.value = false;
    if (files.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (!view) return;

    let pos = view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;
    drop_error.value = '';
    upload_total.value = files.length;
    try {
        let index = 0;
        for (const file of files) {
            if (!view) break; // 组件已卸载（view 销毁置空），停止后续文件上传
            index += 1;
            upload_index.value = index;
            const inserted = await upload_dropped_file(file, pos);
            if (inserted !== null) pos += inserted.length;
        }
    } finally {
        upload_total.value = 0;
        upload_index.value = 0;
    }
};
</script>

<template>
    <div class="flex flex-col gap-3" @dragenter="on_drag_enter" @dragover="on_drag_over"
        @dragleave="on_drag_leave" @drop.capture="on_drop">
        <!-- 工具栏：编辑/分栏/预览 切换 + 快捷操作 + 素材入口 -->
        <div class="flex flex-wrap items-center gap-2">
            <div class="join">
                <button type="button" class="btn btn-xs join-item"
                    :class="mode === 'edit' ? 'btn-primary' : 'btn-outline'"
                    @click="mode = 'edit'">编辑</button>
                <button type="button" class="btn btn-xs join-item"
                    :class="mode === 'split' ? 'btn-primary' : 'btn-outline'"
                    @click="mode = 'split'">分栏</button>
                <button type="button" class="btn btn-xs join-item"
                    :class="mode === 'preview' ? 'btn-primary' : 'btn-outline'"
                    @click="mode = 'preview'">预览</button>
            </div>

            <div class="divider divider-horizontal m-0"></div>

            <button type="button" class="btn btn-ghost btn-xs font-bold"
                title="加粗" @click="wrap_selection('**', '**', '加粗文本')">B</button>
            <button type="button" class="btn btn-ghost btn-xs italic"
                title="斜体" @click="wrap_selection('_', '_', '斜体文本')">I</button>
            <button type="button" class="btn btn-ghost btn-xs" title="二级标题"
                @click="prefix_line('## ')">H2</button>
            <button type="button" class="btn btn-ghost btn-xs" title="无序列表"
                @click="prefix_line('- ')">列表</button>
            <button type="button" class="btn btn-ghost btn-xs" title="引用"
                @click="prefix_line('> ')">引用</button>
            <button type="button" class="btn btn-ghost btn-xs" title="链接"
                @click="wrap_selection('[', '](https://)', '链接文字')">链接</button>
            <button type="button" class="btn btn-ghost btn-xs" title="高亮"
                @click="wrap_selection('==', '==', '高亮文本')">高亮</button>

            <div class="divider divider-horizontal m-0"></div>

            <button type="button" class="btn btn-ghost btn-xs"
                :class="panel_kind === 'image' ? 'btn-primary btn-soft' : ''"
                title="从本站图库插入图片，或直接上传" @click="toggle_panel('image')">图片</button>
            <button type="button" class="btn btn-ghost btn-xs"
                :class="panel_kind === 'document' ? 'btn-primary btn-soft' : ''"
                title="从本站附件库插入文档，或直接上传" @click="toggle_panel('document')">文档</button>
        </div>

        <!-- 素材面板：点击条目插入到光标处，或直接上传新素材 -->
        <div v-if="panel_kind" class="rounded-lg border border-base-300 bg-base-200/40 p-3">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span class="text-xs text-base-content/60">
                    {{ is_image
                        ? '点击图片插入到光标处（已上传图片，预览与详情页均可直接显示）'
                        : '点击附件插入到光标处（详情页文件名前自动显示类型图标）' }}
                </span>
                <div class="flex items-center gap-2">
                    <label class="btn btn-xs"
                        :class="(is_image ? image_uploading : document_uploading) ? 'btn-disabled opacity-60' : 'btn-outline'">
                        {{ (is_image ? image_uploading : document_uploading) ? '上传中...' : (is_image ? '上传图片' : '上传文档') }}
                        <input type="file" class="hidden"
                            :accept="is_image ? IMAGE_ACCEPT : DOCUMENT_ACCEPT"
                            :disabled="is_image ? image_uploading : document_uploading"
                            @change="pick_upload" />
                    </label>
                    <button type="button" class="btn btn-ghost btn-xs" @click="fetch_list">刷新</button>
                    <button type="button" class="btn btn-ghost btn-xs" @click="panel_kind = null">收起</button>
                </div>
            </div>

            <p v-if="panel_error" class="text-xs text-error mb-2">{{ panel_error }}</p>
            <p v-if="!is_image" class="text-[11px] text-base-content/55 mb-2">{{ DOCUMENT_LIMIT_HINT }}</p>

            <div v-if="is_image ? image_loading : document_loading"
                class="flex items-center gap-2 text-xs text-base-content/60 py-4">
                <span class="loading loading-spinner loading-xs"></span> 加载中...
            </div>

            <!-- 图片库：缩略图网格 -->
            <template v-else-if="is_image">
                <p v-if="image_list.length === 0" class="text-xs text-base-content/55 py-4 text-center">
                    暂无已上传图片，可点右上角「上传图片」。
                </p>
                <div v-else class="grid grid-cols-6 sm:grid-cols-8 gap-2 max-h-48 overflow-y-auto pr-1">
                    <button v-for="image in image_list" :key="image.slug" type="button"
                        class="group relative aspect-square overflow-hidden rounded-md border border-base-300 bg-base-200"
                        :title="image.raw_filename" @click="insert_image(image)">
                        <img :src="url_prefix.pic_prefix + image.slug" alt="" loading="lazy" decoding="async"
                            class="h-full w-full object-cover transition-all duration-200 ease-out group-hover:scale-110" />
                        <span class="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/50 px-1 py-0.5 text-[10px] text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                            {{ image.raw_filename }}
                        </span>
                    </button>
                </div>
            </template>

            <!-- 附件库：文件条目列表（图标 + 文件名 + 大小） -->
            <template v-else>
                <p v-if="document_list.length === 0" class="text-xs text-base-content/55 py-4 text-center">
                    暂无已上传文档，可点右上角「上传文档」。
                </p>
                <ul v-else class="max-h-48 overflow-y-auto pr-1 divide-y divide-base-300/60">
                    <li v-for="doc in document_list" :key="doc.slug">
                        <button type="button"
                            class="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left link-transition hover:bg-base-300/40"
                            :title="`插入 ${doc.raw_filename}`" @click="insert_document(doc)">
                            <img :src="doc_icon_for(doc.raw_filename)" alt="" class="h-4 w-4 shrink-0" />
                            <span class="truncate text-sm text-base-content/80">{{ doc.raw_filename }}</span>
                            <span v-if="typeof doc.size_bytes === 'number'"
                                class="ml-auto shrink-0 text-xs text-base-content/55">
                                {{ format_bytes(doc.size_bytes) }}
                            </span>
                            <span class="shrink-0 text-xs text-primary/80">插入</span>
                        </button>
                    </li>
                </ul>
            </template>
        </div>

        <!-- 编辑 / 预览区 -->
        <div class="relative grid gap-3" :class="mode === 'split' ? 'md:grid-cols-2' : 'grid-cols-1'">
            <!-- 拖拽高亮遮罩：拖文件进入组件期间提示松开位置，松开即消失 -->
            <div v-if="dragging"
                class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/5">
                <span class="rounded-md bg-base-100/90 px-3 py-1.5 text-sm text-primary shadow">
                    松开鼠标，上传图片/文档到此处
                </span>
            </div>
            <!-- 编辑区：CodeMirror 6 + 状态栏；v-show 保挂载，切模式不丢内容 -->
            <div v-show="mode !== 'preview'"
                class="flex flex-col rounded-lg border border-base-300 bg-base-100">
                <div ref="editor_host" class="editor-host flex min-h-[260px] max-h-[60vh] flex-col"></div>
                <div class="flex justify-between border-t border-base-300 px-1 py-1 text-xs text-base-content/55">
                    <span>
                        {{ char_count }} 字符 · {{ line_count }} 行<template
                            v-if="upload_total > 0"> · 上传中 {{ upload_index }}/{{ upload_total }}</template>
                    </span>
                    <span>行 {{ cursor_line }}，列 {{ cursor_col }}</span>
                </div>
            </div>

            <div v-show="mode !== 'edit'" ref="preview_box"
                class="h-[360px] overflow-y-auto rounded-lg border border-base-300 bg-base-100 px-4 py-3">
                <p v-if="!content.trim()" class="text-sm text-base-content/55">暂无内容，输入 Markdown 后此处实时预览。</p>
                <div v-else class="prose prose-sm max-w-none
                        prose-headings:font-bold prose-headings:mt-5 prose-headings:mb-2
                        prose-h2:text-xl prose-h3:text-base
                        prose-p:leading-relaxed prose-p:my-2
                        prose-a:text-primary prose-a:underline prose-a:underline-offset-2
                        prose-img:max-w-full prose-img:rounded-sm prose-img:my-3
                        prose-blockquote:border-l-primary prose-blockquote:bg-base-200 prose-blockquote:px-3 prose-blockquote:py-1 prose-blockquote:rounded-lg
                        prose-ul:list-disc prose-ol:list-decimal"
                    v-html="preview_html"></div>
            </div>
        </div>

        <!-- 拖拽上传失败提示（行内） -->
        <p v-if="drop_error" class="text-xs text-error">{{ drop_error }}</p>
    </div>
</template>

<style scoped>
/* 自适应高度链：editor-host 的 min-h/max-h 经 flex 传给 .cm-editor/.cm-scroller，
   内容增长到上限后由 .cm-scroller（mdEditor.ts 主题 overflow:auto）内部滚动 */
.editor-host :deep(.cm-editor),
.editor-host :deep(.cm-scroller) {
    flex: 1 1 auto;
    min-height: 0;
}

/* 预览里的文档类型图标：prose-img 会把 img 压成块级，这里强制行内贴合文件名 */
:deep(.prose img.doc-icon) {
    display: inline-block;
    width: 1.125rem;
    height: 1.125rem;
    margin: 0 0.25rem 0 0;
    vertical-align: -0.15em;
    border: none;
    border-radius: 0.25rem;
}
</style>
