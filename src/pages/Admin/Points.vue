<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import dayjs from 'dayjs';
import AppPagination from '@/components/AppPagination.vue';
import EmptyState from '@/components/EmptyState.vue';
import PointRules from '@/components/PointRules.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import { usePermissions } from '@/composables/usePermissions';
import { useBaseinfoStore } from '@/store/base';
import type { PageResponse } from '@/store/article';
import type { PointRecord } from '@/types/point';
import { apiService } from '@/utils/apiService';
import { api_error_detail } from '@/utils/apiError';

/** 用户筛选仅超管可用：普通用户后端固定返回本人明细，传 user_id 会被忽略 */
const { is_superuser } = usePermissions();

const PAGE_SIZE = 20;

const view = ref<'records' | 'rules'>('records');

/** 空串不传参：超管不选用户 = 全站明细 */
const filters = ref({ user_id: '' });

const baseinfo = useBaseinfoStore();

const page = ref(1);
const total = ref(0);
const rows = ref<PointRecord[]>([]);
const has_next = ref(false);
const loading = ref(false);
const list_error = ref('');

const fetch_records = async () => {
    loading.value = true;
    list_error.value = '';
    try {
        const params: Record<string, unknown> = { page: page.value, page_size: PAGE_SIZE };
        const user_id = Number(filters.value.user_id);
        if (is_superuser.value && Number.isInteger(user_id) && user_id >= 1) params.user_id = user_id;
        const res = await apiService.get<PageResponse<PointRecord>>('/points/records', params);
        rows.value = res.data ?? [];
        total.value = res.total ?? 0;
        has_next.value = res.has_next ?? false;
    } catch (error) {
        rows.value = [];
        list_error.value = api_error_detail(error, '积分明细加载失败');
    } finally {
        loading.value = false;
    }
};

/** 查询：回第 1 页重查 */
const apply_filters = () => {
    page.value = 1;
    fetch_records();
};

const go_page = (target: number) => {
    if (loading.value) return; // 请求在途时忽略翻页，避免乱序响应盖掉新页数据
    page.value = target;
    fetch_records();
};

/**
 * 动作中文释义（与后端 app/service/point.py 的 action 全集对应）。
 * 未收录的新动作回退英文原样展示，避免后端加新动作后界面空白。
 */
const ACTION_LABELS: Record<string, string> = {
    publish: '发布文章',
    receive_like: '获得点赞',
    receive_view: '获得阅读',
    upload_image: '上传图片',
    upload_document: '上传文档',
    daily_login: '每日登录',
    publish_milestone: '发文里程碑',
    like_milestone: '获赞里程碑',
    view_milestone: '阅读里程碑',
    login_streak_milestone: '连续登录里程碑',
    admin_adjust: '管理员调整',
    backfill: '历史回填',
};

const action_text = (action: string) => ACTION_LABELS[action] || action;

/** 用户展示：昵称优先，/base/ 未命中时退回 id，避免整列为空 */
const user_text = (user_id: number) => baseinfo.user_nickname(user_id) || `用户 #${user_id}`;

/** 质量系数：无 Q 的行为后端给 1，展示成「—」不干扰阅读；保留两位后去掉多余 0 */
const quality_text = (quality: number) => quality === 1 ? '—' : `×${Number(quality.toFixed(2))}`;

const points_text = (points: number) => (points > 0 ? `+${points}` : String(points));

const datetime_text = (value: string) => dayjs(value).format('YYYY-MM-DD HH:mm');

onMounted(() => {
    fetch_records();
    // 用户下拉与昵称映射：失败不阻塞明细（只剩「全部用户」可选、用户列显示 id）
    void baseinfo.checkBaseinfo();
});
</script>

<template>
    <main class="flex-1 overflow-y-auto p-6">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" class="tabs tabs-box tabs-sm">
                <button type="button" role="tab" class="tab" :class="{ 'tab-active': view === 'records' }"
                    :aria-selected="view === 'records'" @click="view = 'records'">明细</button>
                <button type="button" role="tab" class="tab" :class="{ 'tab-active': view === 'rules' }"
                    :aria-selected="view === 'rules'" @click="view = 'rules'">规则</button>
            </div>
            <p v-if="view === 'records' && total > 0" class="text-xs text-base-content/50">
                共 {{ total }} 条{{ is_superuser ? (filters.user_id ? '（该用户）' : '（全站）') : '（仅自己）' }}
            </p>
        </div>

        <template v-if="view === 'records'">
            <!-- 用户筛选：仅超管可见；普通用户不需要筛选条件，直接看本人明细 -->
            <div v-if="is_superuser"
                class="mb-4 rounded-box border border-base-300 bg-base-100 p-4 shadow-[var(--shadow-card)]">
                <label class="inline-block">
                    <div class="label py-1"><span class="text-xs">用户</span></div>
                    <select v-model="filters.user_id" class="select select-sm w-52" @change="apply_filters">
                        <option value="">全部用户</option>
                        <option v-for="user in baseinfo.users" :key="user.id" :value="String(user.id)">
                            {{ user.nickname || user.slug }}
                        </option>
                    </select>
                </label>
            </div>

            <div class="overflow-hidden rounded-box border border-base-300 bg-base-100 shadow-[var(--shadow-card)]">
                <div v-if="list_error" class="p-12 text-center">
                    <p class="mb-3 text-error">{{ list_error }}</p>
                    <button type="button" class="btn btn-sm btn-primary" @click="fetch_records">重新加载</button>
                </div>
                <!-- 加载骨架：表头 + 6 行，块宽对齐真实列，避免加载→内容切换跳动 -->
                <div v-else-if="loading && rows.length === 0" class="overflow-x-auto">
                    <div class="flex items-center gap-4 border-b border-base-300 px-4 py-3">
                        <SkeletonBlock class="h-4 w-28 shrink-0" />
                        <SkeletonBlock v-if="is_superuser" class="h-4 w-20 shrink-0" />
                        <SkeletonBlock class="h-4 w-24 shrink-0" />
                        <SkeletonBlock class="h-4 w-14 shrink-0" />
                        <SkeletonBlock class="h-4 w-12 shrink-0" />
                        <SkeletonBlock class="h-4 w-12 shrink-0" />
                        <SkeletonBlock class="h-4 w-16 shrink-0" />
                        <SkeletonBlock class="h-4 min-w-0 flex-1" />
                    </div>
                    <div v-for="n in 6" :key="n" class="flex items-center gap-4 px-4 py-3.5">
                        <SkeletonBlock class="h-4 w-28 shrink-0" />
                        <SkeletonBlock v-if="is_superuser" class="h-4 w-20 shrink-0" />
                        <SkeletonBlock class="h-4 w-24 shrink-0" />
                        <SkeletonBlock class="h-4 w-14 shrink-0" />
                        <SkeletonBlock class="h-4 w-12 shrink-0" />
                        <SkeletonBlock class="h-4 w-12 shrink-0" />
                        <SkeletonBlock class="h-4 w-16 shrink-0" />
                        <SkeletonBlock class="h-4 min-w-0 flex-1" />
                    </div>
                </div>
                <div v-else-if="rows.length === 0" class="p-14">
                    <EmptyState compact icon="inbox" title="暂无积分明细"
                        :description="filters.user_id ? '该用户还没有积分记录' : undefined" />
                </div>
                <div v-else class="overflow-x-auto">
                    <table class="table table-zebra points-table">
                        <thead class="border-b border-base-300">
                            <tr class="text-xs text-base-content/60">
                                <th>时间</th>
                                <th v-if="is_superuser">用户</th>
                                <th>动作</th>
                                <th class="text-right">基础分</th>
                                <th class="text-right">质量</th>
                                <th class="text-right">得分</th>
                                <th>关联文章</th>
                                <th>原因</th>
                            </tr>
                        </thead>
                        <tbody class="text-sm">
                            <tr v-for="row in rows" :key="row.id" class="link-transition hover:bg-base-300">
                                <td class="whitespace-nowrap text-base-content/70">{{ datetime_text(row.create_at) }}</td>
                                <td v-if="is_superuser" class="whitespace-nowrap">
                                    <RouterLink :to="{ name: 'Profile', params: { id: row.user_id } }"
                                        class="link link-hover" :title="`用户 #${row.user_id}`">
                                        {{ user_text(row.user_id) }}
                                    </RouterLink>
                                </td>
                                <td class="whitespace-nowrap font-medium" :title="row.action">{{ action_text(row.action) }}</td>
                                <td class="num text-right text-base-content/70">{{ row.base_points }}</td>
                                <td class="num text-right text-base-content/55">{{ quality_text(row.quality) }}</td>
                                <td class="num text-right font-semibold"
                                    :class="row.points > 0 ? 'text-success' : row.points < 0 ? 'text-error' : 'text-base-content/60'">
                                    {{ points_text(row.points) }}
                                </td>
                                <td class="whitespace-nowrap text-base-content/60">
                                    <span v-if="row.article_id != null" :title="`文章 ID ${row.article_id}`">#{{ row.article_id }}</span>
                                    <span v-else>—</span>
                                </td>
                                <td class="max-w-[16em] truncate text-base-content/60" :title="row.reason || ''">
                                    {{ row.reason || '—' }}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <AppPagination v-if="!list_error && total > 0" class="mt-4" :page="page" :has-next="has_next"
                :total="total" unit="条" :page-size="PAGE_SIZE" @change="go_page" />
        </template>

        <!-- 规则页签：与榜单页共用同一组件，数据仍以后端为准 -->
        <PointRules v-else open />
    </main>
</template>

<style scoped>
/*
 * 斑马条纹加强：daisyUI 的 table-zebra 用 --color-base-200，
 * 与白卡底色亮度差太小几乎不可见；这里用主题变量混色加深偶数行。
 */
.points-table tbody tr:nth-child(even) {
    background-color: color-mix(in oklab, var(--color-base-200), var(--color-base-300));
}

/* 偶数行悬停：其行底色会被上面的规则盖住，需单独给更深一档的反馈色 */
@media (hover: hover) {
    .points-table tbody tr:nth-child(even):hover {
        background-color: var(--color-base-300);
    }
}
</style>
