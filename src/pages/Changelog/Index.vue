<script setup lang="ts">
import { computed, ref } from 'vue';
import dayjs from 'dayjs';
import EmptyState from '@/components/EmptyState.vue';
import { CHANGELOG, type ChangeKind, type ChangelogRelease } from '@/data/changelog';

type FilterKind = 'all' | ChangeKind;

interface KindMeta {
    label: string;
    badge: string;
    text: string;
    /** 内联 SVG 路径，与站点图标同为 24×24、描边 1.5 风格 */
    icon: string[];
}

/** 分组标签、配色与图标：数据只存 kind，展示口径集中在这里 */
const KIND_META: Record<ChangeKind, KindMeta> = {
    feat: {
        label: '新增',
        badge: 'badge-primary',
        text: 'text-primary',
        icon: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z'],
    },
    improve: {
        label: '优化',
        badge: 'badge-info',
        text: 'text-info',
        icon: ['m3 17 6-6 4 4 8-8', 'M17 7h4v4'],
    },
    fix: {
        label: '修复',
        badge: 'badge-warning',
        text: 'text-warning',
        icon: ['M20 6 9 17l-5-5'],
    },
};

const FILTERS: { value: FilterKind; label: string }[] = [
    { value: 'all', label: '全部' },
    { value: 'feat', label: '新增' },
    { value: 'improve', label: '优化' },
    { value: 'fix', label: '修复' },
];

const active_kind = ref<FilterKind>('all');
const releases = CHANGELOG;
const latest_version = computed<string>(() => releases[0]?.version ?? '');

/** 各类型条目数，供筛选按钮展示 */
const kind_counts = computed<Record<FilterKind, number>>(() => {
    const counts: Record<FilterKind, number> = { all: 0, feat: 0, improve: 0, fix: 0 };
    for (const release of releases) {
        for (const group of release.groups) {
            counts[group.kind] += group.items.length;
            counts.all += group.items.length;
        }
    }
    return counts;
});

/** 只保留包含所选类型的版本；版本内其他分组仍在，仅淡化 */
const visible_releases = computed<ChangelogRelease[]>(() =>
    active_kind.value === 'all'
        ? releases
        : releases.filter((release) => release.groups.some((group) => group.kind === active_kind.value)),
);

const is_dimmed = (kind: ChangeKind): boolean => active_kind.value !== 'all' && kind !== active_kind.value;

const format_date = (date: string): string => dayjs(date).format('YYYY年M月D日');
const format_footnote = (date: string): string => dayjs(date).format('YYYY.MM.DD');
</script>

<template>
    <main class="min-h-screen bg-base-200 py-8 sm:py-10">
        <div class="page-container">
            <!-- 页头 -->
            <header class="mb-6 flex flex-col gap-1.5 sm:mb-8">
                <p class="eyebrow">Changelog</p>
                <h1 class="text-2xl font-semibold tracking-tight text-base-content sm:text-3xl">更新日志</h1>
                <p class="text-sm text-base-content/55">
                    站点每个版本带来什么变化，按时间从新到旧排列；可按类型筛选，只看你关心的部分。
                </p>
                <div v-if="latest_version" class="mt-1 flex items-center gap-2 text-sm text-base-content/55">
                    <span>当前版本</span>
                    <span class="num badge badge-primary badge-sm">{{ latest_version }}</span>
                </div>
            </header>

            <!-- 类型筛选 -->
            <div class="mb-6 flex flex-wrap items-center justify-between gap-3 sm:mb-8">
                <div class="join" role="group" aria-label="按类型筛选更新">
                    <button
                        v-for="filter in FILTERS"
                        :key="filter.value"
                        type="button"
                        class="btn btn-sm join-item"
                        :class="active_kind === filter.value ? 'btn-active' : 'bg-base-100 font-normal'"
                        :aria-pressed="active_kind === filter.value"
                        @click="active_kind = filter.value"
                    >
                        {{ filter.label }}
                        <span class="num ml-1 text-xs opacity-60">{{ kind_counts[filter.value] }}</span>
                    </button>
                </div>
                <p class="text-xs text-base-content/50">共 {{ kind_counts.all }} 条记录</p>
            </div>

            <!-- 版本时间线 -->
            <TransitionGroup
                v-if="visible_releases.length"
                tag="ul"
                name="release"
                class="timeline timeline-vertical [--timeline-col-start:5rem] md:[--timeline-col-start:6rem]"
            >
                <li v-for="(release, index) in visible_releases" :key="release.version">
                    <hr v-if="index > 0" class="bg-base-300" />

                    <div class="timeline-start mb-2 text-xs text-base-content/50 md:mb-0 md:w-24 md:text-right">
                        <time class="num whitespace-nowrap" :datetime="release.date">{{ format_footnote(release.date) }}</time>
                    </div>

                    <div class="timeline-middle">
                        <span
                            class="block size-3 rounded-full"
                            :class="release.version === latest_version ? 'bg-primary ring-4 ring-primary/15' : 'bg-base-content/25'"
                        ></span>
                    </div>

                    <div class="timeline-end mb-8 w-full">
                        <article
                            class="card w-full min-w-0 border bg-base-100 shadow-sm"
                            :class="release.version === latest_version ? 'border-primary/30' : 'border-base-300'"
                        >
                            <div class="card-body gap-4 p-5 sm:p-6">
                                <!-- 破坏性变更置顶 -->
                                <div v-if="release.breaking" role="alert" class="alert alert-warning alert-soft items-start">
                                    <svg
                                        class="mt-0.5 size-4 shrink-0"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        stroke-width="1.5"
                                        stroke-linecap="round"
                                        aria-hidden="true"
                                    >
                                        <path d="M12 9v4" />
                                        <path d="M12 17h.01" />
                                        <path d="M10.3 3.9 2.4 17.3a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
                                    </svg>
                                    <div class="text-sm leading-6">
                                        <p class="font-medium">升级前必读</p>
                                        <p class="text-base-content/70">{{ release.breaking }}</p>
                                    </div>
                                </div>

                                <!-- 版本标题行 -->
                                <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                    <h2 class="num text-xl font-semibold tracking-tight text-base-content">
                                        {{ release.version }}
                                    </h2>
                                    <span v-if="release.version === latest_version" class="badge badge-primary badge-sm">最新</span>
                                    <span class="text-sm font-medium text-base-content/75">{{ release.title }}</span>
                                    <time class="num ml-auto text-xs text-base-content/45 sm:hidden" :datetime="release.date">
                                        {{ format_date(release.date) }}
                                    </time>
                                </div>

                                <!-- 分组条目 -->
                                <div
                                    v-for="group in release.groups"
                                    :key="group.kind"
                                    class="flex flex-col gap-2 transition-opacity duration-200"
                                    :class="is_dimmed(group.kind) ? 'opacity-40' : ''"
                                >
                                    <div class="flex items-center gap-1.5" :class="KIND_META[group.kind].text">
                                        <svg
                                            class="size-4 shrink-0"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            stroke-width="1.5"
                                            stroke-linecap="round"
                                            stroke-linejoin="round"
                                            aria-hidden="true"
                                        >
                                            <path v-for="d in KIND_META[group.kind].icon" :key="d" :d="d" />
                                        </svg>
                                        <span class="text-xs font-medium">{{ KIND_META[group.kind].label }}</span>
                                    </div>
                                    <ul class="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-base-content/70">
                                        <li v-for="item in group.items" :key="item">{{ item }}</li>
                                    </ul>
                                </div>
                            </div>
                        </article>
                    </div>

                    <hr v-if="index < visible_releases.length - 1" class="bg-base-300" />
                </li>
            </TransitionGroup>

            <EmptyState v-else title="该类型暂无更新" description="换个类型看看，或切回「全部」。" icon="inbox" />
        </div>
    </main>
</template>

<style scoped>
.release-move,
.release-enter-active,
.release-leave-active {
    transition:
        opacity 0.2s ease,
        transform 0.2s ease;
}

.release-enter-from,
.release-leave-to {
    opacity: 0;
    transform: translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
    .release-move,
    .release-enter-active,
    .release-leave-active {
        transition: none;
    }
}
</style>
