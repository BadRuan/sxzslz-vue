<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import dayjs from 'dayjs';
import AppModal from '@/components/AppModal.vue';
import AppPagination from '@/components/AppPagination.vue';
import EmptyState from '@/components/EmptyState.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import { useStationStore } from '@/store/station';
import { useAuthStore } from '@/store/auth';
import { usePermissions } from '@/composables/usePermissions';
import { api_error_detail, api_error_detail_async } from '@/utils/apiError';
import {
    RUN_STATUSES,
    createRecord,
    deleteRecord,
    downloadTemplate,
    exportRecords,
    getRecords,
    importRecords,
    updateRecord,
    type ImportReport,
    type RunStatus,
    type StationRecord,
} from '@/api/stationRecord';
import { number_text, optional_number } from '@/utils/formValue';

const PAGE_SIZE = 20;

/** 删除仅超管可见；普通账号的记录列表由后端强制收敛为本人 */
const { is_superuser } = usePermissions();
const auth_store = useAuthStore();
const station_store = useStationStore();
const { station_array } = storeToRefs(station_store);

const page = ref(1);
const total = ref(0);
const rows = ref<StationRecord[]>([]);
const has_next = ref(false);
const loading = ref(false);
const list_error = ref('');
const filters = ref<{ station_name: string; run_status: RunStatus | '' }>({ station_name: '', run_status: '' });

const fetch_records = async () => {
    loading.value = true;
    list_error.value = '';
    try {
        const params = {
            ...(filters.value.station_name ? { station_name: filters.value.station_name } : {}),
            ...(filters.value.run_status ? { run_status: filters.value.run_status } : {}),
            page: page.value,
            page_size: PAGE_SIZE,
        };
        const res = await getRecords(params);
        rows.value = res.data ?? [];
        total.value = res.total ?? 0;
        has_next.value = res.has_next ?? false;
        // 页码越界（删除末页最后一条）：回退一页重查
        if (rows.value.length === 0 && page.value > 1) {
            page.value -= 1;
            await fetch_records();
        }
    } catch (error) {
        rows.value = [];
        list_error.value = api_error_detail(error, '运行记录加载失败');
    } finally {
        loading.value = false;
    }
};

const apply_filters = () => {
    page.value = 1;
    fetch_records();
};

const reset_filters = () => {
    filters.value = { station_name: '', run_status: '' };
    apply_filters();
};

const go_page = (target: number) => {
    if (loading.value) return;
    page.value = target;
    fetch_records();
};

const row_index = (index: number) => (page.value - 1) * PAGE_SIZE + index + 1;

const num_text = (value: number | null | undefined): string =>
    value === null || value === undefined ? '—' : String(value);

const status_badge = (status: RunStatus): string => {
    if (status === '正常') return 'badge-success';
    if (status === '异常') return 'badge-error';
    return 'badge-neutral';
};

// —— 操作反馈 ——
const action_error = ref('');
const action_success = ref('');
let flash_timer: ReturnType<typeof setTimeout> | null = null;
const flash_success = (message: string) => {
    action_success.value = message;
    if (flash_timer) clearTimeout(flash_timer);
    flash_timer = setTimeout(() => { action_success.value = ''; }, 4000);
};

// —— 新增 / 编辑 ——
interface FormState {
    station_name: string;
    started_at: string;
    ended_at: string;
    voltage: string | number;
    current: string | number;
    operator: string;
    run_status: RunStatus;
    inflow_level: string | number;
    outflow_level: string | number;
    net_head: string | number;
    machine_temp: string | number;
    flow_rate: string | number;
}

const empty_form = (): FormState => ({
    station_name: '',
    started_at: '',
    ended_at: '',
    voltage: '',
    current: '',
    operator: auth_store.user?.nickname ?? '',
    run_status: '正常',
    inflow_level: '',
    outflow_level: '',
    net_head: '',
    machine_temp: '',
    flow_rate: '',
});

const show_modal = ref(false);
const editing_id = ref<number | null>(null);
const form = ref<FormState>(empty_form());
const modal_error = ref('');
const saving = ref(false);

const modal_title = computed(() => (editing_id.value === null ? '新增运行记录' : '编辑运行记录'));

/** 后端存 YYYY-MM-DD HH:MM:SS；datetime-local 可能缺秒，统一补齐后再格式化 */
const to_backend_time = (value: string): string => {
    if (!value) return '';
    const normalized = value.length === 16 ? `${value}:00` : value;
    return dayjs(normalized).format('YYYY-MM-DD HH:mm:ss');
};

/** 后端时间字符串 → datetime-local 值 */
const to_input_time = (value: string): string => {
    if (!value) return '';
    return `${value.slice(0, 10)}T${value.slice(11, 19)}`;
};

/** 运行小时只读预览：两个时间都填了才计算，否则 — */
const run_hours_preview = computed(() => {
    if (!form.value.started_at || !form.value.ended_at) return '—';
    const hours = dayjs(form.value.ended_at).diff(dayjs(form.value.started_at), 'hour', true);
    return hours.toFixed(2);
});

const open_create = () => {
    editing_id.value = null;
    form.value = empty_form();
    modal_error.value = '';
    show_modal.value = true;
};

const open_edit = (row: StationRecord) => {
    editing_id.value = row.id;
    form.value = {
        station_name: row.station_name,
        started_at: to_input_time(row.started_at),
        ended_at: to_input_time(row.ended_at),
        voltage: String(row.voltage),
        current: String(row.current),
        operator: row.operator ?? '',
        run_status: row.run_status,
        inflow_level: row.inflow_level === null ? '' : String(row.inflow_level),
        outflow_level: row.outflow_level === null ? '' : String(row.outflow_level),
        net_head: row.net_head === null ? '' : String(row.net_head),
        machine_temp: row.machine_temp === null ? '' : String(row.machine_temp),
        flow_rate: row.flow_rate === null ? '' : String(row.flow_rate),
    };
    modal_error.value = '';
    show_modal.value = true;
};

/** 可选数值：空串 → null（显式 null 才会清空字段） */
const submit_form = async () => {
    const f = form.value;
    modal_error.value = '';

    if (!f.station_name || !f.started_at || !f.ended_at || !f.operator) {
        modal_error.value = '请填写全部必填项（收益单位、运行起讫时间、值班人员）';
        return;
    }
    // number 输入框的 v-model 会给出数字，先归一化为文本再校验（不能直接 .trim()）
    const voltage = optional_number(f.voltage);
    const current = optional_number(f.current);
    if (voltage === null || current === null) {
        modal_error.value = '请填写电压与电流';
        return;
    }
    const numeric_fields: [string, string | number][] = [
        ['电压', f.voltage],
        ['电流', f.current],
        ['进水池水位', f.inflow_level],
        ['出水池水位', f.outflow_level],
        ['净扬程', f.net_head],
        ['机温', f.machine_temp],
        ['水泵流量', f.flow_rate],
    ];
    for (const [label, value] of numeric_fields) {
        if (number_text(value) !== '' && !Number.isFinite(optional_number(value))) {
            modal_error.value = `${label}需填写有效数字`;
            return;
        }
    }
    const started_at = to_backend_time(f.started_at);
    const ended_at = to_backend_time(f.ended_at);
    if (!dayjs(ended_at).isAfter(dayjs(started_at))) {
        modal_error.value = '运行结束时间必须晚于开始时间';
        return;
    }

    const payload = {
        station_name: f.station_name,
        started_at,
        ended_at,
        voltage,
        current,
        operator: f.operator.trim(),
        run_status: f.run_status,
        inflow_level: optional_number(f.inflow_level),
        outflow_level: optional_number(f.outflow_level),
        net_head: optional_number(f.net_head),
        machine_temp: optional_number(f.machine_temp),
        flow_rate: optional_number(f.flow_rate),
    };

    saving.value = true;
    try {
        if (editing_id.value === null) {
            await createRecord(payload);
            flash_success('运行记录已新增');
        } else {
            await updateRecord(editing_id.value, payload);
            flash_success('运行记录已更新');
        }
        show_modal.value = false;
        await fetch_records();
    } catch (error) {
        modal_error.value = api_error_detail(error, '保存失败，请稍后重试');
    } finally {
        saving.value = false;
    }
};

// —— 删除（仅超管）——
const confirm_state = ref<{ show: boolean; target: StationRecord | null }>({ show: false, target: null });
const deleting = ref(false);

const ask_delete = (row: StationRecord) => {
    confirm_state.value = { show: true, target: row };
};

const run_delete = async () => {
    const target = confirm_state.value.target;
    if (!target) return;
    action_error.value = '';
    deleting.value = true;
    try {
        await deleteRecord(target.id);
        confirm_state.value = { show: false, target: null };
        flash_success('运行记录已删除');
        await fetch_records();
    } catch (error) {
        action_error.value = api_error_detail(error, '删除失败，请稍后重试');
    } finally {
        deleting.value = false;
    }
};

// —— 导入 / 导出（R7：GET /export、GET /template、POST /import，均需登录） ——
const exporting = ref(false);

/** Blob 触发浏览器下载（axios 已带 JWT；文件名后端 Content-Disposition 给出，前端兜底默认名） */
const save_blob = (blob: Blob, fallback_name: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fallback_name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
};

/** 导出：按当前筛选条件（泵站 / 运行情况）下载 xlsx */
const run_export = async () => {
    if (exporting.value) return;
    action_error.value = '';
    exporting.value = true;
    try {
        const params = {
            ...(filters.value.station_name ? { station_name: filters.value.station_name } : {}),
            ...(filters.value.run_status ? { run_status: filters.value.run_status } : {}),
        };
        const blob = await exportRecords(params);
        save_blob(blob, `运行记录-${dayjs().format('YYYYMMDD')}.xlsx`);
        flash_success('运行记录已导出');
    } catch (error) {
        action_error.value = await api_error_detail_async(error, '导出失败，请稍后重试');
    } finally {
        exporting.value = false;
    }
};

/** 下载导入模板（13 列中文表头 + 示例行，运行小时列标注自动计算） */
const run_download_template = async () => {
    action_error.value = '';
    try {
        const blob = await downloadTemplate();
        save_blob(blob, '运行记录导入模板.xlsx');
        flash_success('模板已下载，按表头填写后即可导入');
    } catch (error) {
        action_error.value = await api_error_detail_async(error, '模板下载失败，请稍后重试');
    }
};

// —— 导入：选文件 → 上传（带进度）→ 展示后端逐行校验结果 ——
const show_import_modal = ref(false);
const import_file = ref<File | null>(null);
const importing = ref(false);
const import_percent = ref(0);
const import_phase = ref<'uploading' | 'processing'>('uploading');
const import_error = ref('');
const import_report = ref<ImportReport | null>(null);

const open_import = () => {
    import_file.value = null;
    import_error.value = '';
    import_report.value = null;
    import_percent.value = 0;
    import_phase.value = 'uploading';
    show_import_modal.value = true;
};

/** 选择文件：仅收 .xlsx（模板导出的文件同样可用）；input.value 清空以便重选同一文件 */
const pick_import_file = (event: Event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
        import_error.value = '请选择 .xlsx 格式的 Excel 文件';
        return;
    }
    import_file.value = file;
    import_error.value = '';
};

const run_import = async () => {
    const file = import_file.value;
    if (!file || importing.value) return;
    import_error.value = '';
    import_report.value = null;
    importing.value = true;
    try {
        const report = await importRecords(file, {
            on_progress: (percent) => { import_percent.value = percent; },
            on_phase: (phase) => { import_phase.value = phase; },
        });
        import_report.value = report;
        if (report.imported > 0) await fetch_records();
    } catch (error) {
        import_error.value = api_error_detail(error, '导入失败，请检查文件后重试');
    } finally {
        importing.value = false;
    }
};

onMounted(() => {
    auth_store.ensure_user();
    fetch_records();
});
</script>

<template>
    <main class="flex-1 space-y-4 overflow-y-auto p-6">
        <div class="flex flex-wrap items-end justify-between gap-3">
            <div class="min-w-0">
                <h2 class="text-lg font-semibold text-base-content">运行记录</h2>
                <p class="mt-1 text-xs text-base-content/55">
                    {{ is_superuser ? '管理全部泵站的运行记录，可新增、编辑与删除' : '仅显示你上传的运行记录，可新增与编辑' }}
                </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
                <button type="button" class="btn btn-ghost btn-sm" @click="run_download_template">下载模板</button>
                <button type="button" class="btn btn-ghost btn-sm" :disabled="exporting" @click="run_export">
                    {{ exporting ? '导出中...' : '导出' }}
                </button>
                <button type="button" class="btn btn-outline btn-primary btn-sm" @click="open_import">导入</button>
                <button type="button" class="btn btn-primary btn-sm" @click="open_create">新增记录</button>
            </div>
        </div>

        <p v-if="action_error" role="alert" class="alert alert-error text-sm">{{ action_error }}</p>
        <p v-if="action_success" role="alert" class="alert alert-success text-sm">{{ action_success }}</p>

        <!-- 筛选行：空条件不传参，查询回第 1 页 -->
        <div class="rounded-box border border-base-300 bg-base-100 p-4 shadow-[var(--shadow-card)]">
            <div class="flex flex-wrap items-end gap-3">
                <label>
                    <div class="label py-1"><span class="text-xs">泵站</span></div>
                    <select v-model="filters.station_name" class="select select-sm w-48" @change="apply_filters">
                        <option value="">全部泵站</option>
                        <option v-for="station in station_array" :key="station.station_name" :value="station.station_name">
                            {{ station.station_name }}
                        </option>
                    </select>
                </label>
                <label>
                    <div class="label py-1"><span class="text-xs">运行情况</span></div>
                    <select v-model="filters.run_status" class="select select-sm w-32" @change="apply_filters">
                        <option value="">全部情况</option>
                        <option v-for="status in RUN_STATUSES" :key="status" :value="status">{{ status }}</option>
                    </select>
                </label>
                <div class="flex gap-2 pb-0.5">
                    <button type="button" class="btn btn-primary btn-sm" :disabled="loading" @click="apply_filters">查询</button>
                    <button type="button" class="btn btn-ghost btn-sm" :disabled="loading" @click="reset_filters">重置</button>
                    <button type="button" class="btn btn-ghost btn-sm" :disabled="loading" @click="fetch_records">刷新</button>
                </div>
            </div>
        </div>

        <!-- 列表 -->
        <div class="overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-[var(--shadow-card)]">
            <div v-if="list_error" class="p-12 text-center">
                <p class="mb-3 text-sm text-error">{{ list_error }}</p>
                <button type="button" class="btn btn-sm btn-primary" @click="fetch_records">重新加载</button>
            </div>

            <div v-else-if="loading && rows.length === 0" class="overflow-x-auto">
                <div class="flex items-center gap-4 border-b border-base-300 px-4 py-3">
                    <SkeletonBlock v-for="m in 8" :key="m" class="h-4 w-20 shrink-0" />
                </div>
                <div v-for="n in 6" :key="n" class="flex items-center gap-4 px-4 py-3.5">
                    <SkeletonBlock v-for="m in 8" :key="m" class="h-4 w-20 shrink-0" />
                </div>
            </div>

            <div v-else-if="rows.length === 0" class="p-14">
                <EmptyState compact icon="inbox" title="暂无运行记录"
                    :description="(filters.station_name || filters.run_status) ? '可调整筛选条件后查询' : '点击右上角「新增记录」开始录入'" />
            </div>

            <div v-else class="overflow-x-auto">
                <table class="table">
                    <thead class="border-b border-base-300">
                        <tr class="text-xs text-base-content/60">
                            <th>序号</th>
                            <th>运行起讫时间</th>
                            <th>运行小时</th>
                            <th>进水池水位</th>
                            <th>出水池水位</th>
                            <th>净扬程</th>
                            <th>电压</th>
                            <th>电流</th>
                            <th>机温</th>
                            <th>水泵流量</th>
                            <th>运行情况</th>
                            <th>收益单位</th>
                            <th>值班人员</th>
                            <th>操作</th>
                        </tr>
                    </thead>
                    <tbody class="text-sm">
                        <tr v-for="(row, index) in rows" :key="row.id" class="hover:bg-base-300">
                            <td class="whitespace-nowrap text-base-content/60">{{ row_index(index) }}</td>
                            <td class="whitespace-nowrap text-base-content/70 tabular-nums">
                                {{ row.started_at }}<br />{{ row.ended_at }}
                            </td>
                            <td class="whitespace-nowrap tabular-nums">{{ row.run_hours }}</td>
                            <td class="whitespace-nowrap tabular-nums">{{ num_text(row.inflow_level) }}</td>
                            <td class="whitespace-nowrap tabular-nums">{{ num_text(row.outflow_level) }}</td>
                            <td class="whitespace-nowrap tabular-nums">{{ num_text(row.net_head) }}</td>
                            <td class="whitespace-nowrap tabular-nums">{{ num_text(row.voltage) }}</td>
                            <td class="whitespace-nowrap tabular-nums">{{ num_text(row.current) }}</td>
                            <td class="whitespace-nowrap tabular-nums">{{ num_text(row.machine_temp) }}</td>
                            <td class="whitespace-nowrap tabular-nums">{{ num_text(row.flow_rate) }}</td>
                            <td>
                                <span class="badge badge-sm" :class="status_badge(row.run_status)">{{ row.run_status }}</span>
                            </td>
                            <td class="max-w-[12em] truncate" :title="row.station_name">{{ row.station_name }}</td>
                            <td class="whitespace-nowrap">{{ row.operator || '—' }}</td>
                            <td class="whitespace-nowrap">
                                <div class="flex items-center gap-1">
                                    <button type="button" class="btn btn-ghost btn-xs text-primary"
                                        @click="open_edit(row)">编辑</button>
                                    <button v-if="is_superuser" type="button" class="btn btn-ghost btn-xs text-error"
                                        @click="ask_delete(row)">删除</button>
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>

        <AppPagination v-if="!list_error && total > 0" :page="page" :has-next="has_next"
            :total="total" unit="条" :page-size="PAGE_SIZE" @change="go_page" />

        <!-- 新增 / 编辑弹窗 -->
        <AppModal v-model="show_modal" max-width="max-w-3xl" :close-on-backdrop="false" :title="modal_title">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label class="text-sm text-base-content/70">
                    <span>收益单位 <span class="text-error">*</span></span>
                    <select v-model="form.station_name" class="select w-full mt-1">
                        <option value="">请选择泵站</option>
                        <option v-for="station in station_array" :key="station.station_name" :value="station.station_name">
                            {{ station.station_name }}
                        </option>
                    </select>
                </label>

                <label class="text-sm text-base-content/70">
                    <span>运行情况</span>
                    <select v-model="form.run_status" class="select w-full mt-1">
                        <option v-for="status in RUN_STATUSES" :key="status" :value="status">{{ status }}</option>
                    </select>
                </label>

                <label class="text-sm text-base-content/70">
                    <span>运行开始时间 <span class="text-error">*</span></span>
                    <input v-model="form.started_at" type="datetime-local" step="1" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>运行结束时间 <span class="text-error">*</span></span>
                    <input v-model="form.ended_at" type="datetime-local" step="1" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>运行小时（自动计算）</span>
                    <input :value="run_hours_preview" class="input w-full mt-1" readonly tabindex="-1" />
                    <span class="mt-1 block text-xs text-base-content/55">按起讫时间自动计算，保存后以服务端结果为准</span>
                </label>

                <label class="text-sm text-base-content/70">
                    <span>值班人员 <span class="text-error">*</span></span>
                    <input v-model="form.operator" maxlength="50" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>电压 <span class="text-error">*</span></span>
                    <input v-model="form.voltage" type="number" step="any" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>电流 <span class="text-error">*</span></span>
                    <input v-model="form.current" type="number" step="any" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>进水池水位</span>
                    <input v-model="form.inflow_level" type="number" step="any" placeholder="可空" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>出水池水位</span>
                    <input v-model="form.outflow_level" type="number" step="any" placeholder="可空" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>净扬程</span>
                    <input v-model="form.net_head" type="number" step="any" placeholder="可空" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>机温</span>
                    <input v-model="form.machine_temp" type="number" step="any" placeholder="可空" class="input w-full mt-1" />
                </label>

                <label class="text-sm text-base-content/70">
                    <span>水泵流量</span>
                    <input v-model="form.flow_rate" type="number" step="any" placeholder="可空" class="input w-full mt-1" />
                </label>
            </div>

            <p v-if="modal_error" class="mt-4 text-sm text-error">{{ modal_error }}</p>

            <template #footer>
                <button type="button" class="btn" @click="show_modal = false">取消</button>
                <button type="button" class="btn btn-primary" :disabled="saving"
                    :class="{ 'btn-disabled': saving }" @click="submit_form">
                    {{ saving ? '保存中...' : '保存' }}
                </button>
            </template>
        </AppModal>

        <!-- 删除确认（替代 window.confirm） -->
        <AppModal :model-value="confirm_state.show" max-width="max-w-sm" title="删除运行记录"
            @update:model-value="(value) => (confirm_state.show = value)">
            <div class="space-y-3">
                <p class="text-sm text-base-content/70">确定删除这条运行记录吗？删除后不可恢复。</p>
                <p class="text-xs text-base-content/55">
                    {{ confirm_state.target?.station_name }} · {{ confirm_state.target?.started_at }}
                </p>
            </div>
            <template #footer>
                <button type="button" class="btn" @click="confirm_state.show = false">取消</button>
                <button type="button" class="btn btn-error" :disabled="deleting"
                    :class="{ 'btn-disabled': deleting }" @click="run_delete">
                    {{ deleting ? '删除中...' : '删除' }}
                </button>
            </template>
        </AppModal>

        <!-- 导入运行记录弹窗：选文件 → 上传（带进度）→ 展示后端逐行校验结果 -->
        <AppModal v-model="show_import_modal" max-width="max-w-lg" :close-on-backdrop="false" title="导入运行记录">
            <div v-if="import_report === null" class="space-y-4">
                <ol class="list-decimal space-y-1 pl-5 text-sm text-base-content/70">
                    <li>先下载
                        <button type="button" class="link link-primary" @click="run_download_template">导入模板</button>，
                        按表头填写泵站、起讫时间、电压、电流等数据（运行小时会自动计算，不用填）
                    </li>
                    <li>选择填好的 .xlsx 文件</li>
                    <li>点击「开始导入」，系统逐行校验后写入</li>
                </ol>
                <label class="btn btn-ghost w-full border border-dashed border-base-300" :class="{ 'btn-disabled': importing }">
                    <template v-if="import_file === null">选择 Excel 文件</template>
                    <template v-else>{{ import_file.name }}</template>
                    <input type="file" class="hidden" accept=".xlsx" :disabled="importing" @change="pick_import_file" />
                </label>
                <p v-if="import_error" role="alert" class="text-sm text-error">{{ import_error }}</p>
                <div v-if="importing" class="space-y-1">
                    <progress class="progress progress-primary w-full" :value="import_percent" max="100"></progress>
                    <p class="text-xs text-base-content/55">
                        {{ import_phase === 'processing' ? '正在逐行校验数据...' : `已上传 ${import_percent}%` }}
                    </p>
                </div>
            </div>
            <div v-else class="space-y-4">
                <p role="status" class="alert alert-success text-sm">成功导入 {{ import_report.imported }} 行</p>
                <div v-if="import_report.errors.length > 0">
                    <p class="mb-2 text-sm text-base-content/70">以下 {{ import_report.errors.length }} 行未导入，请修正后重新导入：</p>
                    <ul class="max-h-56 space-y-1 overflow-y-auto rounded-box border border-base-300 p-3">
                        <li v-for="item in import_report.errors" :key="item.row" class="text-sm">
                            <span class="font-medium tabular-nums">第 {{ item.row }} 行</span>
                            <span class="text-base-content/60">：{{ item.reason }}</span>
                        </li>
                    </ul>
                </div>
                <p v-else class="text-xs text-base-content/55">全部行均导入成功，列表已刷新。</p>
            </div>
            <template #footer>
                <template v-if="import_report === null">
                    <button type="button" class="btn" :disabled="importing" @click="show_import_modal = false">取消</button>
                    <button type="button" class="btn btn-primary" :disabled="importing || import_file === null"
                        :class="{ 'btn-disabled': importing }" @click="run_import">
                        {{ importing ? '导入中...' : '开始导入' }}
                    </button>
                </template>
                <template v-else>
                    <button type="button" class="btn btn-primary" @click="show_import_modal = false">完成</button>
                </template>
            </template>
        </AppModal>
    </main>
</template>
