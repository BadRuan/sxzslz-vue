<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import TitleComponent from '@/components/TitleComponent.vue';
import AppPagination from '@/components/AppPagination.vue';
import EmptyState from '@/components/EmptyState.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import { useStationStore } from '@/store/station';
import {
    getPublicOverview,
    getPublicRecords,
    RUN_STATUSES,
    type RunStatus,
    type StationOverview,
    type StationRangeQuery,
    type StationRecord,
} from '@/api/stationRecord';

/** 每页条数：后端上限 50（STATION_RECORD_MAX_PAGE_SIZE），20 条与后台页一致 */
const PAGE_SIZE = 20;

const station_store = useStationStore();
const { station_array } = storeToRefs(station_store);

// —— 时间范围（R5）：年份模式默认当年；自定义模式 start/end 成对才发请求 ——
const CURRENT_YEAR = new Date().getFullYear();
/** 下拉可选年份：近 5 个自然年（含当年），更早年份走自定义范围 */
const year_options = Array.from({ length: 5 }, (_, i) => CURRENT_YEAR - i);

const range_mode = ref<'year' | 'custom'>('year');
const range_year = ref<number>(CURRENT_YEAR);
const range_start = ref('');
const range_end = ref('');

/** 组装 overview / 明细共用的范围参数；不完整或非法的范围一律不传（后端缺省=当前自然年） */
const range_params = (): StationRangeQuery => {
    if (range_mode.value === 'year') return { year: range_year.value };
    if (!range_start.value || !range_end.value) return {};
    if (range_start.value > range_end.value) return {}; // 倒置不发请求，避免后端 400
    return { start_date: range_start.value, end_date: range_end.value };
};

/** 概览卡片「{N}年累计」的标题跟随所选年份 */
const range_year_label = computed(() =>
    range_mode.value === 'year' ? `${range_year.value}年` : '所选范围'
);

// —— 12 站汇总（公开匿名接口，不按账号收敛）——
const overview = ref<StationOverview[]>([]);
const overview_loading = ref(true);
const overview_error = ref('');

const load_overview = async () => {
    overview_loading.value = true;
    overview_error.value = '';
    try {
        overview.value = (await getPublicOverview(range_params())) ?? [];
    } catch {
        overview.value = [];
        overview_error.value = '泵站汇总加载失败';
    } finally {
        overview_loading.value = false;
    }
};

/** 统计条：跨 12 站汇总，只统计后端返回的站（后端固定返回 12 条） */
const stats = computed(() => {
    let records = 0;
    let month_hours = 0;
    let year_hours = 0;
    let total_hours = 0;
    for (const item of overview.value) {
        records += item.record_count;
        month_hours += item.month_run_hours;
        year_hours += item.year_run_hours;
        total_hours += item.total_run_hours;
    }
    return { stations: overview.value.length, records, month_hours, year_hours, total_hours };
});

// —— 明细表（公开分页）——
const rows = ref<StationRecord[]>([]);
const total = ref(0);
const has_next = ref(false);
const page = ref(1);
const loading = ref(false);
const list_error = ref('');
const filters = ref<{ station_name: string; run_status: RunStatus | '' }>({ station_name: '', run_status: '' });

const fetch_records = async () => {
    loading.value = true;
    list_error.value = '';
    try {
        const params = {
            // 空串不传，后端 Optional = None
            ...(filters.value.station_name ? { station_name: filters.value.station_name } : {}),
            ...(filters.value.run_status ? { run_status: filters.value.run_status } : {}),
            ...range_params(),
            page: page.value,
            page_size: PAGE_SIZE,
        };
        const res = await getPublicRecords(params);
        rows.value = res.data ?? [];
        total.value = res.total ?? 0;
        has_next.value = res.has_next ?? false;
    } catch {
        rows.value = [];
        total.value = 0;
        has_next.value = false;
        list_error.value = '运行记录加载失败';
    } finally {
        loading.value = false;
    }
};

/** 筛选变化：回第 1 页重查 */
const apply_filters = () => {
    page.value = 1;
    fetch_records();
};

/** 时间范围变化：统计条（overview）与明细一起按新范围重拉 */
const apply_range = () => {
    load_overview();
    apply_filters();
};

/** 点卡片选单站：再点一次取消回全部 */
const toggle_station = (name: string) => {
    filters.value.station_name = filters.value.station_name === name ? '' : name;
    apply_filters();
};

const go_page = (target: number) => {
    if (loading.value) return; // 请求在途忽略翻页，避免乱序响应盖掉新页
    page.value = target;
    fetch_records();
};

// —— 展示辅助 ——
/** 全局序号：跨页连续 */
const row_index = (index: number) => (page.value - 1) * PAGE_SIZE + index + 1;

/** 空值统一 —；0 是有效值原样保留 */
const num_text = (value: number | null | undefined): string =>
    value === null || value === undefined ? '—' : String(value);

/** 累计小时保留 1 位小数（后端为浮点和，避免出现 12.3400000001） */
const hours_text = (value: number): string => value.toFixed(1);

const status_badge = (status: RunStatus): string => {
    if (status === '正常') return 'badge-success';
    if (status === '异常') return 'badge-error';
    return 'badge-neutral';
};

onMounted(() => {
    load_overview();
    fetch_records();
});
</script>

<template>
    <div class="page-container section-y space-y-8">
        <!-- 页头与统计条 -->
        <section class="space-y-6">
            <TitleComponent>
                <template #second>PUMP STATION RUN RECORDS</template>
                <template #first>泵站运行记录</template>
            </TitleComponent>
            <p class="max-w-3xl text-sm leading-relaxed text-base-content/60">
                全镇 12 座泵站的运行台账，按运行起讫时间倒序排列。可按下拉或点击站点卡片筛选单站记录。
            </p>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div class="rounded-box border border-base-300 bg-base-100 p-5 shadow-[var(--shadow-card)]">
                    <p class="text-xs text-base-content/55">总记录数</p>
                    <p class="mt-2 text-2xl font-bold tabular-nums text-base-content">
                        <span v-if="overview_loading" class="skeleton inline-block h-7 w-16 align-middle"></span>
                        <template v-else>{{ stats.records }} <span class="text-sm font-normal text-base-content/50">条</span></template>
                    </p>
                </div>
                <div class="rounded-box border border-base-300 bg-base-100 p-5 shadow-[var(--shadow-card)]">
                    <p class="text-xs text-base-content/55">本月累计运行</p>
                    <p class="mt-2 text-2xl font-bold tabular-nums text-primary">
                        <span v-if="overview_loading" class="skeleton inline-block h-7 w-16 align-middle"></span>
                        <template v-else>{{ hours_text(stats.month_hours) }} <span class="text-sm font-normal text-base-content/50">小时</span></template>
                    </p>
                </div>
                <div class="rounded-box border border-base-300 bg-base-100 p-5 shadow-[var(--shadow-card)]">
                    <p class="text-xs text-base-content/55">{{ range_year_label }}累计运行</p>
                    <p class="mt-2 text-2xl font-bold tabular-nums text-accent">
                        <span v-if="overview_loading" class="skeleton inline-block h-7 w-16 align-middle"></span>
                        <template v-else>{{ hours_text(stats.year_hours) }} <span class="text-sm font-normal text-base-content/50">小时</span></template>
                    </p>
                </div>
                <div class="rounded-box border border-base-300 bg-base-100 p-5 shadow-[var(--shadow-card)]">
                    <p class="text-xs text-base-content/55">历史累计运行</p>
                    <p class="mt-2 text-2xl font-bold tabular-nums text-secondary">
                        <span v-if="overview_loading" class="skeleton inline-block h-7 w-16 align-middle"></span>
                        <template v-else>{{ hours_text(stats.total_hours) }} <span class="text-sm font-normal text-base-content/50">小时</span></template>
                    </p>
                </div>
            </div>

            <!-- 时间范围：年份模式默认当年；自定义模式成对填写才生效 -->
            <div class="flex flex-wrap items-end gap-3 rounded-box border border-base-300 bg-base-100 p-4 shadow-[var(--shadow-card)]">
                <label>
                    <div class="label py-1"><span class="text-xs">统计范围</span></div>
                    <select v-model="range_mode" class="select select-sm w-32" :disabled="loading || overview_loading"
                        @change="apply_range">
                        <option value="year">按年份</option>
                        <option value="custom">自定义</option>
                    </select>
                </label>
                <label v-if="range_mode === 'year'">
                    <div class="label py-1"><span class="text-xs">年份</span></div>
                    <select v-model.number="range_year" class="select select-sm w-28" :disabled="loading || overview_loading"
                        @change="apply_range">
                        <option v-for="y in year_options" :key="y" :value="y">{{ y }}年</option>
                    </select>
                </label>
                <template v-else>
                    <label>
                        <div class="label py-1"><span class="text-xs">开始日期</span></div>
                        <input v-model="range_start" type="date" class="input input-sm w-40"
                            :disabled="loading || overview_loading" @change="apply_range" />
                    </label>
                    <label>
                        <div class="label py-1"><span class="text-xs">结束日期（含当日）</span></div>
                        <input v-model="range_end" type="date" class="input input-sm w-40"
                            :disabled="loading || overview_loading" @change="apply_range" />
                    </label>
                    <p v-if="range_start && range_end && range_start > range_end" class="pb-1.5 text-xs text-error">
                        开始日期不能晚于结束日期，当前暂按不限范围查询
                    </p>
                </template>
                <button type="button" class="btn btn-ghost btn-sm mb-0.5" :disabled="loading || overview_loading"
                    @click="range_mode = 'year'; range_year = CURRENT_YEAR; range_start = ''; range_end = ''; apply_range()">恢复默认</button>
            </div>
        </section>

        <!-- 12 站卡片 -->
        <section class="space-y-4">
            <h3 class="text-lg font-semibold text-base-content">各站概况</h3>

            <div v-if="overview_error" class="rounded-box border border-base-300 bg-base-100 p-10 text-center">
                <p class="mb-3 text-sm text-error">{{ overview_error }}</p>
                <button type="button" class="btn btn-sm btn-primary" @click="load_overview">重新加载</button>
            </div>

            <div v-else-if="overview_loading" class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div v-for="n in 6" :key="n" class="rounded-box border border-base-300 bg-base-100 p-5">
                    <SkeletonBlock class="h-4 w-1/2" />
                    <div class="mt-4 grid grid-cols-2 gap-3">
                        <SkeletonBlock v-for="m in 6" :key="m" class="h-3 w-3/4" />
                    </div>
                </div>
            </div>

            <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <button v-for="item in overview" :key="item.station_name" type="button"
                    class="group flex flex-col rounded-box border bg-base-100 p-5 text-left link-transition shadow-[var(--shadow-card)]"
                    :class="filters.station_name === item.station_name
                        ? 'border-primary ring-1 ring-primary/30'
                        : 'border-base-300 hover:border-primary/40'"
                    @click="toggle_station(item.station_name)">
                    <div class="flex items-start justify-between gap-3">
                        <h4 class="min-w-0 truncate text-[0.95rem] font-semibold text-base-content group-hover:text-primary"
                            :title="item.station_name">{{ item.station_name }}</h4>
                        <span v-if="item.latest_record" class="badge badge-sm shrink-0"
                            :class="status_badge(item.latest_record.run_status)">
                            {{ item.latest_record.run_status }}
                        </span>
                    </div>

                    <!-- 最近一次记录摘要 -->
                    <div v-if="item.latest_record" class="mt-3 space-y-2 text-xs text-base-content/60">
                        <p class="tabular-nums flex items-center gap-1.5 text-base-content/50">
                            <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="9" />
                                <path d="M12 7v5l3 2" />
                            </svg>
                            <span class="truncate">{{ item.latest_record.started_at }}</span>
                        </p>
                        <div class="grid grid-cols-2 gap-x-3 gap-y-1.5 tabular-nums">
                            <span>进水 {{ num_text(item.latest_record.inflow_level) }}</span>
                            <span>出水 {{ num_text(item.latest_record.outflow_level) }}</span>
                            <span>扬程 {{ num_text(item.latest_record.net_head) }}</span>
                            <span>电压 {{ num_text(item.latest_record.voltage) }}</span>
                            <span>电流 {{ num_text(item.latest_record.current) }}</span>
                            <span>机温 {{ num_text(item.latest_record.machine_temp) }}</span>
                            <span>流量 {{ num_text(item.latest_record.flow_rate) }}</span>
                        </div>
                    </div>
                    <p v-else class="mt-3 text-xs text-base-content/45">暂无运行记录</p>

                    <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-base-300 pt-3 text-xs text-base-content/55">
                        <span>本月 <b class="font-semibold tabular-nums text-base-content">{{ hours_text(item.month_run_hours) }}</b> 小时</span>
                        <span>{{ range_year_label }} <b class="font-semibold tabular-nums text-base-content">{{ hours_text(item.year_run_hours) }}</b> 小时</span>
                        <span>累计 <b class="font-semibold tabular-nums text-base-content">{{ hours_text(item.total_run_hours) }}</b> 小时</span>
                        <span>{{ item.record_count }} 条</span>
                    </div>
                </button>
            </div>
        </section>

        <!-- 明细表 -->
        <section class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
                <h3 class="text-lg font-semibold text-base-content">运行明细</h3>
                <div class="flex flex-wrap items-end gap-3">
                    <label>
                        <div class="label py-1"><span class="text-xs">泵站</span></div>
                        <select v-model="filters.station_name" class="select select-sm w-48" :disabled="loading"
                            @change="apply_filters">
                            <option value="">全部泵站</option>
                            <option v-for="station in station_array" :key="station.station_name" :value="station.station_name">
                                {{ station.station_name }}
                            </option>
                        </select>
                    </label>
                    <label>
                        <div class="label py-1"><span class="text-xs">运行情况</span></div>
                        <select v-model="filters.run_status" class="select select-sm w-32" :disabled="loading"
                            @change="apply_filters">
                            <option value="">全部情况</option>
                            <option v-for="status in RUN_STATUSES" :key="status" :value="status">{{ status }}</option>
                        </select>
                    </label>
                    <button type="button" class="btn btn-ghost btn-sm mb-0.5" :disabled="loading"
                        @click="filters = { station_name: '', run_status: '' }; apply_filters()">重置筛选</button>
                </div>
            </div>

            <div class="overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-[var(--shadow-card)]">
                <div v-if="list_error" class="p-12 text-center">
                    <p class="mb-3 text-sm text-error">{{ list_error }}</p>
                    <button type="button" class="btn btn-sm btn-primary" @click="fetch_records">重新加载</button>
                </div>

                <div v-else-if="loading && rows.length === 0" class="overflow-x-auto">
                    <div class="flex items-center gap-4 border-b border-base-300 px-4 py-3">
                        <SkeletonBlock v-for="m in 7" :key="m" class="h-4 w-20 shrink-0" />
                    </div>
                    <div v-for="n in 6" :key="n" class="flex items-center gap-4 px-4 py-3.5">
                        <SkeletonBlock v-for="m in 7" :key="m" class="h-4 w-20 shrink-0" />
                    </div>
                </div>

                <div v-else-if="rows.length === 0" class="p-14">
                    <EmptyState compact icon="inbox" title="暂无运行记录"
                        :description="(filters.station_name || filters.run_status || range_mode === 'custom') ? '可调整筛选条件或时间范围后重试' : '后台新增记录后会显示在这里'" />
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
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <AppPagination v-if="!list_error && total > 0" :page="page" :has-next="has_next"
                :total="total" unit="条" :page-size="PAGE_SIZE" @change="go_page" />
        </section>
    </div>
</template>
