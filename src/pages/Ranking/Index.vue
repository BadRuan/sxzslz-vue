<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import PointRules from '@/components/PointRules.vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import { useAuthStore } from '@/store/auth';
import { level_badge_class } from '@/common/levels';
import apiService from '@/utils/apiService';
import { api_error_detail } from '@/utils/apiError';
import type { PointSummary, RankingItem, RankingPeriod, RankingResponse } from '@/types/point';

const PERIODS: { value: RankingPeriod, label: string }[] = [
    { value: 'day', label: '日榜' },
    { value: 'month', label: '月榜' },
    { value: 'total', label: '总榜' },
];

const auth_store = useAuthStore();
const period = ref<RankingPeriod>('day');
const items = ref<RankingItem[]>([]);
const loading = ref(false);
const error_message = ref('');

// —— 我的积分（仅登录时请求 /points/me；失败静默降级，不影响榜单）——
const mine = ref<PointSummary | null>(null);
const mine_loading = ref(false);

// 当前档门槛由后端 level_points 给出，前端不再维护阈值副本
const level_floor = computed(() => mine.value?.level_points ?? 0);
const level_progress = computed(() => {
    const summary = mine.value;
    if (!summary) return 0;
    if (summary.next_level_points === null) return 100;
    const span = summary.next_level_points - level_floor.value;
    if (span <= 0) return 100;
    const percent = ((summary.total_points - level_floor.value) / span) * 100;
    return Math.min(100, Math.max(0, Math.round(percent)));
});
const points_to_next = computed(() => {
    const summary = mine.value;
    if (!summary || summary.next_level_points === null) return 0;
    return Math.max(0, summary.next_level_points - summary.total_points);
});

/** 满级：next_level_points 为 null，进度 100%，进度条弹跳一次 */
const is_max_level = computed(() => mine.value?.next_level_points === null);

// 快速切换 tab 时丢弃过期响应，避免旧周期结果覆盖当前选中周期
let ranking_seq = 0;

const fetch_ranking = async () => {
    const seq = ++ranking_seq;
    loading.value = true;
    error_message.value = '';
    // 切榜时先清空：避免旧周期的行和骨架同时出现在表格里
    items.value = [];
    try {
        const res = await apiService.get<RankingResponse>(
            '/points/ranking',
            { period: period.value, limit: 20 },
            { skip_auth: true },
        );
        if (seq !== ranking_seq) return;
        items.value = res.items ?? [];
    } catch (error) {
        if (seq !== ranking_seq) return;
        items.value = [];
        error_message.value = api_error_detail(error, '积分榜加载失败');
    } finally {
        if (seq === ranking_seq) loading.value = false;
    }
};

const fetch_me = async () => {
    if (!auth_store.is_logged_in()) return;
    mine_loading.value = true;
    try {
        mine.value = await apiService.get<PointSummary>('/points/me');
    } catch {
        // 后端未就绪 / 登录态异常：不展示我的积分卡片，榜单照常可用
        mine.value = null;
    } finally {
        mine_loading.value = false;
    }
};

// 首屏与切换周期共用同一入口（immediate 即首屏请求）
watch(period, () => { void fetch_ranking(); }, { immediate: true });
void fetch_me();

/** 前三名：金 / 银 / 铜；其余用普通序号 */
const rank_badge = (rank: number) => {
    if (rank === 1) return 'badge-warning';
    if (rank === 2) return 'badge-neutral';
    if (rank === 3) return 'badge-accent';
    return '';
};

const row_class = (rank: number) => {
    if (rank === 1) return 'bg-warning/5';
    if (rank === 2) return 'bg-base-200/70';
    if (rank === 3) return 'bg-accent/5';
    return '';
};
</script>

<template>
    <main class="min-h-screen bg-base-200 py-8 sm:py-10">
        <div class="page-container">
            <!-- 页头 -->
            <header class="mb-6 flex flex-col gap-1.5 sm:mb-8">
                <p class="eyebrow">Points Ranking</p>
                <h1 class="text-2xl font-semibold tracking-tight text-base-content sm:text-3xl">积分榜</h1>
                <p class="text-sm text-base-content/55">
                    发文、获赞、被阅读与每日登录都会累积积分；日榜 / 月榜、总榜实时更新。
                </p>
            </header>

            <!-- 我的积分：登录后展示，接口失败时整卡隐藏 -->
            <section v-if="mine" class="card mb-6 rounded-box p-5 sm:p-6" aria-label="我的积分">
                <div class="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                    <div class="flex flex-wrap items-center gap-3">
                        <div>
                            <p class="text-xs text-base-content/55">我的积分</p>
                            <p class="mt-1 flex items-baseline gap-1.5">
                                <span class="num text-3xl font-semibold leading-none text-base-content">
                                    {{ mine.total_points }}
                                </span>
                                <span class="text-sm text-base-content/55">分</span>
                            </p>
                        </div>
                        <span class="badge whitespace-nowrap" :class="level_badge_class(mine.level)">
                            Lv{{ mine.level }} · {{ mine.level_name }}
                        </span>
                    </div>

                    <dl class="flex items-center gap-7 sm:gap-9">
                        <div>
                            <dd class="num text-lg font-semibold leading-none text-base-content">{{ mine.day_points }}</dd>
                            <dt class="mt-1.5 text-xs text-base-content/55">今日积分</dt>
                        </div>
                        <div class="h-8 w-px bg-base-300" aria-hidden="true"></div>
                        <div>
                            <dd class="num text-lg font-semibold leading-none text-base-content">{{ mine.month_points }}</dd>
                            <dt class="mt-1.5 text-xs text-base-content/55">本月积分</dt>
                        </div>
                        <div class="h-8 w-px bg-base-300" aria-hidden="true"></div>
                        <div>
                            <dd class="num text-lg font-semibold leading-none text-base-content">{{ mine.login_streak }}</dd>
                            <dt class="mt-1.5 text-xs text-base-content/55">连续登录（天）</dt>
                        </div>
                    </dl>
                </div>

                <div class="mt-4">
                    <div class="flex items-center justify-between gap-3 text-xs text-base-content/55">
                        <span>等级进度</span>
                        <span v-if="mine.next_level_points !== null">距 Lv{{ mine.level + 1 }} 还差 {{ points_to_next }} 分</span>
                        <span v-else>已达最高等级</span>
                    </div>
                    <progress class="progress progress-primary mine-progress mt-1.5 h-1.5"
                        :class="{ 'is-max': is_max_level }" :value="level_progress" max="100"></progress>
                </div>
            </section>

            <!-- 榜单 -->
            <section class="card overflow-hidden rounded-box">
                <div class="flex flex-wrap items-center justify-between gap-3 border-b border-base-300 px-5 py-4 sm:px-6">
                    <div role="tablist" class="tabs tabs-box w-fit">
                        <button v-for="item in PERIODS" :key="item.value" type="button" role="tab"
                            class="tab" :class="{ 'tab-active': period === item.value }"
                            :aria-selected="period === item.value"
                            @click="period = item.value">
                            {{ item.label }}
                        </button>
                    </div>
                    <span class="text-xs text-base-content/50">按积分从高到低 · 每榜前 20 名</span>
                </div>

                <p v-if="error_message" class="m-5 alert alert-error text-sm" role="alert">
                    <span class="grow">{{ error_message }}</span>
                    <button type="button" class="btn btn-xs" @click="fetch_ranking">重试</button>
                </p>

                <div :key="period" class="ranking-fade-in overflow-x-auto">
                    <table class="table text-sm">
                        <thead class="border-b border-base-300 text-base-content/60">
                            <tr class="text-center">
                                <th class="w-20 px-4 py-4 font-medium">名次</th>
                                <th class="px-4 py-4 text-left font-medium">作者</th>
                                <th class="w-32 px-4 py-4 font-medium">等级</th>
                                <th class="w-28 px-4 py-4 text-right font-medium">积分</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-base-300 divide-dashed">
                            <tr v-if="loading">
                                <td colspan="4" class="px-4 py-4">
                                    <div v-for="i in 5" :key="i" class="flex items-center gap-4 py-3">
                                        <SkeletonBlock class="h-4 w-8 shrink-0" />
                                        <SkeletonBlock class="h-4 min-w-0 flex-1" />
                                        <SkeletonBlock class="h-4 w-20 shrink-0" />
                                        <SkeletonBlock class="h-4 w-12 shrink-0" />
                                    </div>
                                </td>
                            </tr>
                            <tr v-else-if="!error_message && items.length === 0">
                                <td colspan="4" class="px-6 py-10 text-center">
                                    <EmptyState compact icon="user" title="暂无积分数据"
                                        description="还没有人获得积分，发布第一篇文章即可上榜。" />
                                </td>
                            </tr>
                            <tr v-for="(item, index) in items" :key="item.user_id"
                                class="ranking-row text-center link-transition hover:bg-base-200/60"
                                :class="row_class(item.rank)"
                                :style="{ '--row-i': Math.min(index, 20) }">
                                <td class="px-4 py-3.5">
                                    <span v-if="item.rank <= 3" class="badge badge-sm font-semibold"
                                        :class="[rank_badge(item.rank), { 'medal-float': item.rank <= 3 }]">{{ item.rank }}</span>
                                    <span v-else class="num text-base-content/60">{{ item.rank }}</span>
                                </td>
                                <td class="px-4 py-3.5 text-left">
                                    <RouterLink :to="{ name: 'Profile', params: { id: item.user_id } }"
                                        class="inline-flex items-center gap-2 font-medium text-base-content/85 link-transition hover:text-primary">
                                        <span class="max-w-[16rem] truncate">{{ item.nickname }}</span>
                                        <span class="text-xs font-normal text-base-content/45">@{{ item.slug }}</span>
                                    </RouterLink>
                                </td>
                                <td class="px-4 py-3.5">
                                    <span class="badge badge-sm whitespace-nowrap" :class="level_badge_class(item.level)">
                                        Lv{{ item.level }} · {{ item.level_name }}
                                    </span>
                                </td>
                                <td class="num px-4 py-3.5 text-right font-semibold text-base-content">
                                    {{ item.points }}
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>

                <p v-if="!auth_store.is_logged_in()" class="border-t border-base-300 px-5 py-3 text-center text-xs text-base-content/50">
                    登录后可查看自己的积分与等级
                    <RouterLink :to="{ name: 'AdminLogin', query: { redirect: '/ranking' } }"
                        class="ml-1 text-primary hover:underline">去登录</RouterLink>
                </p>
            </section>

            <!-- 规则说明：随榜单页一起提供，避免用户跳到后台才能看到分值口径 -->
            <PointRules class="mt-6" open />

            <p v-if="mine_loading" class="sr-only" role="status">正在加载我的积分</p>
        </div>
    </main>
</template>

<style scoped>
/* 榜单行：逐行淡入上浮，30ms 递进，封顶 600ms（最多 20 行） */
.ranking-row {
    animation: ranking-row-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
    animation-delay: min(calc(var(--row-i, 0) * 30ms), 600ms);
}

@keyframes ranking-row-in {
    from {
        opacity: 0;
        transform: translateY(10px);
    }

    to {
        opacity: 1;
        transform: translateY(0);
    }
}

/* 切日/月/总榜：整表重挂载后淡入 */
.ranking-fade-in {
    animation: ranking-table-in 260ms ease-out both;
}

@keyframes ranking-table-in {
    from {
        opacity: 0;
    }

    to {
        opacity: 1;
    }
}

/* 前三名奖牌：轻微浮动 + 光晕 */
.medal-float {
    animation: medal-float 2.8s ease-in-out infinite;
}

@keyframes medal-float {
    0%,
    100% {
        transform: translateY(0);
        box-shadow: 0 0 0 0 transparent;
    }

    50% {
        transform: translateY(-3px);
        box-shadow: 0 0 10px 1px color-mix(in oklab, currentColor 40%, transparent);
    }
}

/* 我的积分进度：daisyUI 原生已带 0.3s，这里放慢到 600ms 更易读 */
.mine-progress::-webkit-progress-value {
    transition: inline-size 600ms cubic-bezier(0.22, 1, 0.36, 1);
}

.mine-progress::-moz-progress-bar {
    transition: inline-size 600ms cubic-bezier(0.22, 1, 0.36, 1);
}

/* 满级：进度条一次性弹跳（class 挂载时触发一次） */
.mine-progress.is-max {
    transform-origin: left center;
    animation: level-max-pop 700ms cubic-bezier(0.34, 1.56, 0.64, 1) 1;
}

@keyframes level-max-pop {
    0% {
        transform: scaleX(1);
    }

    40% {
        transform: scaleX(1.04);
    }

    100% {
        transform: scaleX(1);
    }
}

/* 用户偏好减少动态：全部关闭 */
@media (prefers-reduced-motion: reduce) {
    .ranking-row,
    .ranking-fade-in,
    .medal-float,
    .mine-progress.is-max {
        animation: none !important;
    }

    .mine-progress::-webkit-progress-value,
    .mine-progress::-moz-progress-bar {
        transition: none !important;
    }
}
</style>
