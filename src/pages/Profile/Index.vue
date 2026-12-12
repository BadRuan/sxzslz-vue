<script setup lang="ts">
import { onMounted, ref, computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useRoute } from 'vue-router';
import { useBaseinfoStore } from '@/store/base';
import { useAuthStore } from '@/store/auth';
import UserAvatar from '@/components/UserAvatar.vue';
import { date_text } from '@/utils/formatters';
import { categories_compact } from '@/utils/category';
import { articleService, useArticleStore, type ArticleModel } from '@/store/article';
import { url_prefix } from '@/utils/baseInfo';
import { useInfiniteSentinel } from '@/composables/useInfiniteSentinel';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import EmptyState from '@/components/EmptyState.vue';
import apiService from '@/utils/apiService';
import { level_badge_class } from '@/common/levels';
import type { RuleLevel, UserProfilePoints } from '@/types/point';

const route = useRoute();
const raw_user_id = Number(route.params.id);
/** 非法作者 id（NaN / 0 / 负数）不发请求，按「暂无文章」展示 */
const user_id = Number.isInteger(raw_user_id) && raw_user_id > 0 ? raw_user_id : undefined;
const head_img = '192878a6502947989a25d49d55f39266.jpg';

// 后端无 /profile/ 专用接口：用 GET /articles/infinite?user_id= 服务端过滤作者文章（游标滚动加载）。
// 公开页面必须匿名请求：普通账号带 token 时后端会忽略 user_id 只返回本人文章，导致作者主页串号。
const PAGE_SIZE = 20;
const article_store = useArticleStore();
const { infinite_list, infinite_has_more, infinite_loading, infinite_loading_more, infinite_error } = storeToRefs(article_store);
const total = ref(0);

// infinite 响应没有 total：页头「共 N 篇」与名片「发布文章」用 page_size=1 的轻量分页请求取真实总数，
// 失败时按 0 展示且不阻塞列表
const fetch_total = async () => {
    if (user_id === undefined) {
        total.value = 0;
        return;
    }
    try {
        const res = await articleService.getArticles(
            { page: 1, page_size: 1, user_id, sort: 'create_at' },
            { anonymous: true },
        );
        total.value = res.total;
    } catch (error) {
        total.value = 0;
        console.error('获取文章总数失败:', error);
    }
};

const load_first = () => {
    article_store.resetInfiniteList();
    if (user_id === undefined) {
        total.value = 0;
        return;
    }
    void article_store.fetchInfiniteListFirst({ user_id, limit: PAGE_SIZE, sort: 'create_at' });
};

// 统计口径改为服务端 total（列表只随滚动追加，长度不等于发文总数）
const post_count = computed(() => total.value);
const view_count = computed(() =>
    infinite_list.value.reduce((sum, article) => sum + article.view_count, 0)
);

const baseinfo_store = useBaseinfoStore();
const { users } = storeToRefs(baseinfo_store);

const auth_store = useAuthStore();

/** 仅当「当前登录用户 === 本页作者」且已设置头像时展示真实头像；访客/他人主页维持站点默认图 */
const self_avatar_url = computed(() => {
    if (user_id === undefined) return null;
    if (auth_store.user?.id !== user_id) return null;
    return auth_store.user?.avatar_url ?? null;
});

// 积分公开接口：失败（后端未就绪 / 作者无积分记录）整块静默隐藏，不影响名片与文章列表。
// points_loading 用于 hero 区骨架：仅首次请求为 true，避免后续状态切换引起布局跳动
const points = ref<UserProfilePoints | null>(null);
// 等级规则表（公开接口 GET /points/rules）：补齐下一档门槛用于升级进度
const point_levels = ref<RuleLevel[]>([]);
const points_loading = ref(user_id !== undefined);

const fetch_rules = async () => {
    try {
        const data = await apiService.get<{ levels: RuleLevel[] }>('/points/rules', undefined, { skip_auth: true });
        point_levels.value = data.levels ?? [];
    } catch {
        point_levels.value = [];
    }
};

const fetch_points = async () => {
    if (user_id === undefined) return;
    try {
        points.value = await apiService.get<UserProfilePoints>(`/points/users/${user_id}`, undefined, { skip_auth: true });
    } catch {
        points.value = null;
    } finally {
        points_loading.value = false;
    }
};

/** 卡片分类展示：只显示一个二级分类名，多分类折叠为 +N（悬停 title 可看全部） */
const article_categories = (article: ArticleModel) =>
    categories_compact(article.categories);

interface ProfileProgress {
    percent: number;
    gap: number;
    /** 下一档门槛；满级为 null */
    next_threshold: number | null;
}

/** 等级进度：样式对齐积分榜「我的积分」卡；下一档门槛取自规则表，规则缺失时不显示进度 */
const profile_progress = computed<ProfileProgress | null>(() => {
    if (points.value === null || point_levels.value.length === 0) return null;
    const current = points.value.level_points;
    const next = point_levels.value
        .map((item) => item.threshold)
        .filter((threshold) => threshold > current)
        .sort((a, b) => a - b)[0];
    // 满级（无更高门槛）：进度条满格
    if (next === undefined) return { percent: 100, gap: 0, next_threshold: null };
    const span = next - current;
    const ratio = span <= 0 ? 1 : Math.min(Math.max((points.value.total_points - current) / span, 0), 1);
    return { percent: Math.round(ratio * 100), gap: next - points.value.total_points, next_threshold: next };
});

const nickname_text = (user_id: number | undefined) => {
    if (!user_id) {
        return '';
    } else {
        for (let item of users.value) {
            if (user_id == item.id) {
                return item.nickname
            }
        }
        return ''
    }
}

// 滚动到底部哨兵：进入视口且无在途请求时追加下一批
const sentinel = useInfiniteSentinel(
    () => { void article_store.loadMoreInfinite(); },
    () => infinite_has_more.value && !infinite_loading_more.value && !infinite_loading.value,
);

onMounted(
    async () => {
        load_first();
        fetch_total();
        fetch_points();
        fetch_rules();
        baseinfo_store.checkBaseinfo();
    }
);
</script>

<template>
    <main class="min-h-screen overflow-x-clip bg-base-200 py-8 sm:py-10">
        <div class="page-container">
            <!-- 装饰背景用 full-bleed 铺满视口；正文仍由 page-container 限宽，main 裁切滚动条造成的横向溢出。 -->
            <section class="rounded-box border border-base-300 bg-base-100 shadow-sm">
                <div class="flex flex-col gap-6 pt-6 px-6 pb-7 sm:flex-row sm:items-center sm:justify-between sm:gap-10 sm:px-10">
                    <div class="flex min-w-0 flex-row items-start gap-5">
                        <!-- daisyUI avatar：ring 让头像与白色卡片形成层次，明暗主题均自适应；
                             本人已设头像时展示真实头像，其余情况维持站点默认图 -->
                        <div class="avatar ring-4 ring-base-100">
                            <UserAvatar v-if="self_avatar_url" :url="self_avatar_url" :nickname="nickname_text(user_id)"
                                size-class="h-20 w-20 sm:h-24 sm:w-24" rounded-class="rounded-2xl" />
                            <div v-else class="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-base-200 sm:h-24 sm:w-24">
                                <img class="h-full w-full object-cover" :src="url_prefix.pic_prefix + head_img" alt="作者头像">
                            </div>
                        </div>
                        <div class="min-w-0 pt-1">
                            <div class="flex flex-row flex-wrap items-center gap-x-2 gap-y-1">
                                <h1 class="max-w-full truncate text-xl font-bold tracking-tight text-base-content sm:text-2xl">
                                    {{ nickname_text(user_id) }}
                                </h1>
                                <img class="h-5 w-5 shrink-0" src="/icon/v.png" alt="认证">
                                <!-- 等级 badge：加载中先占同尺寸骨架，数据到达不位移 -->
                                <SkeletonBlock v-if="points_loading" class="h-5 w-24 shrink-0 rounded-full" />
                                <span v-else-if="points" class="badge badge-sm shrink-0 whitespace-nowrap"
                                    :class="level_badge_class(points.level)">
                                    Lv{{ points.level }} · {{ points.level_name }}
                                </span>
                            </div>
                            <!-- 积分与升级进度：样式对齐积分榜「我的积分」卡；接口无数据时静默隐藏。
                                 宽度固定，避免 EmptyState 的 text-center 继承影响居中 -->
                            <div v-if="points" class="mt-2 w-56 max-w-full">
                                <p class="flex items-baseline gap-1.5">
                                    <span class="num text-2xl font-semibold leading-none text-base-content">{{ points.total_points }}</span>
                                    <span class="text-xs text-base-content/55">积分</span>
                                </p>
                                <div v-if="profile_progress" class="mt-2.5">
                                    <div class="flex items-center justify-between gap-3 text-xs text-base-content/55">
                                        <span>等级进度</span>
                                        <span v-if="profile_progress.next_threshold !== null">距下一级还差 {{ profile_progress.gap }} 分</span>
                                        <span v-else>已达最高等级</span>
                                    </div>
                                    <progress class="progress progress-primary mt-1 h-1.5" :value="profile_progress.percent" max="100"></progress>
                                </div>
                            </div>
                            <!-- 简介占位：与昵称左缘对齐（text-left 覆盖组件内 text-center） -->
                            <p class="mt-2 text-left text-sm text-base-content/50">暂无简介及其他补充信息</p>
                        </div>
                    </div>

                    <!-- 统计栏：横向三列、整卡垂直居中；每格内容居中，格间竖分隔线 + 大间距防挤压 -->
                    <dl class="flex w-full shrink-0 items-center justify-between gap-4 border-t border-base-300 pt-5 sm:w-auto sm:justify-end sm:gap-12 sm:border-none sm:pt-0">
                        <div class="flex flex-col items-center text-center">
                            <dd class="num text-xl font-semibold leading-none text-base-content sm:text-2xl">{{ post_count }}</dd>
                            <dt class="mt-1.5 whitespace-nowrap text-xs text-base-content/55">发布文章</dt>
                        </div>
                        <div class="h-8 w-px self-center bg-base-300" aria-hidden="true"></div>
                        <div class="flex flex-col items-center text-center">
                            <dd class="num text-xl font-semibold leading-none text-base-content sm:text-2xl">{{ view_count }}</dd>
                            <dt class="mt-1.5 whitespace-nowrap text-xs text-base-content/55">文章累计阅读量</dt>
                        </div>
                        <div class="h-8 w-px self-center bg-base-300" aria-hidden="true"></div>
                        <!-- 总积分：与等级同源（GET /points/users/{id}），拿不到时显示骨架占位保持列数稳定 -->
                        <div class="flex flex-col items-center text-center">
                            <dd class="num text-xl font-semibold leading-none text-base-content sm:text-2xl">
                                <template v-if="points">{{ points.total_points }}</template>
                                <SkeletonBlock v-else class="h-7 w-14 rounded" />
                            </dd>
                            <dt class="mt-1.5 whitespace-nowrap text-xs text-base-content/55">总积分</dt>
                        </div>
                    </dl>
                </div>
            </section>

            <!-- 文章动态 -->
            <section class="mt-6 overflow-hidden rounded-box border border-base-300 bg-base-100">
                <div class="flex items-center justify-between gap-3 border-b border-base-300 px-6 py-4 sm:px-8">
                    <h2 class="text-sm font-semibold text-base-content">文章动态</h2>
                    <span class="num text-xs text-base-content/50">共 {{ total }} 篇</span>
                </div>

                <TransitionGroup name="card-stagger" appear tag="ul" class="divide-y divide-base-300">
                    <li v-if="infinite_error && infinite_list.length === 0" key="error"
                        class="px-6 py-10 text-center text-sm text-error">
                        <p class="mb-3">{{ infinite_error }}</p>
                        <!-- 首屏失败时游标为空，loadMoreInfinite 是空操作，必须重新拉首批 -->
                        <button type="button" class="btn btn-xs btn-primary" @click="load_first">重试</button>
                    </li>
                    <li v-else-if="infinite_loading" key="loading">
                        <div class="divide-y divide-base-300">
                            <div v-for="i in 3" :key="i" class="flex items-center gap-4 px-6 py-4 sm:px-8">
                                <SkeletonBlock class="h-6 w-16 shrink-0" />
                                <SkeletonBlock class="h-4 min-w-0 flex-1" />
                                <SkeletonBlock class="h-3 w-16 shrink-0" />
                                <SkeletonBlock class="hidden h-3.5 w-3.5 shrink-0 sm:block" />
                            </div>
                        </div>
                    </li>
                    <li v-else-if="infinite_list.length === 0" key="empty" class="px-6 py-14">
                        <EmptyState compact icon="article" title="暂无文章" />
                    </li>
                    <li v-for="(article, index) in infinite_list" :key="article.slug" :style="{ '--stagger': index }">
                        <RouterLink :to="{ name: 'ArticleDetail', params: { slug: article.slug } }"
                            class="group flex items-center gap-4 px-6 py-4 transition-colors duration-200 hover:bg-base-200/60 sm:px-8">
                            <span
                                class="shrink-0 rounded-md bg-base-200 px-2 py-1 text-[0.6875rem] font-medium text-base-content/65 transition-colors duration-200 group-hover:bg-primary/10 group-hover:text-primary"
                                :class="article_categories(article).extra > 0 ? 'max-w-[10em] truncate' : ''"
                                :title="article_categories(article).title">
                                {{ article_categories(article).label }}
                                <span v-if="article_categories(article).extra > 0">+{{ article_categories(article).extra }}</span>
                            </span>
                            <span
                                class="min-w-0 flex-1 truncate text-sm font-medium text-base-content/75 transition-colors duration-200 group-hover:text-primary">
                                {{ article.title }}
                            </span>
                            <time class="num ml-2 shrink-0 text-xs text-base-content/50">{{ date_text(article.create_at) }}</time>
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
                                fill="none" class="hidden shrink-0 text-base-content/40 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary/60 sm:block"
                                aria-hidden="true">
                                <path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                                    stroke-linejoin="round"></path>
                            </svg>
                        </RouterLink>
                    </li>
                </TransitionGroup>

                <!-- 滚动加载状态：追加中 / 已到底 -->
                <div class="flex min-h-10 items-center justify-center border-t border-base-300 px-6 py-3 text-xs text-base-content/55">
                    <span v-if="infinite_loading_more" class="loading loading-spinner loading-xs"></span>
                    <span v-else-if="infinite_error && infinite_list.length > 0" class="flex items-center gap-3">
                        <span class="text-error">加载失败</span>
                        <button type="button" class="btn btn-xs btn-primary"
                            @click="() => { void article_store.loadMoreInfinite(); }">重试</button>
                    </span>
                    <span v-else-if="infinite_list.length > 0 && !infinite_has_more">没有更多了</span>
                </div>
                <div ref="sentinel" class="h-px" aria-hidden="true"></div>
            </section>
        </div>
    </main>
</template>
