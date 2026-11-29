<script setup lang="ts">
import { computed } from 'vue';
import dayjs from 'dayjs';
import EmptyState from '@/components/EmptyState.vue';
import { CHANGELOG, type ChangeKind } from '@/data/changelog';

/** 分组标签与配色：数据只存 kind，展示口径集中在这里 */
const KIND_META: Record<ChangeKind, { label: string; badge: string }> = {
    feat: { label: '新增', badge: 'badge-primary' },
    improve: { label: '优化', badge: 'badge-info' },
    fix: { label: '修复', badge: 'badge-warning' },
};

const releases = CHANGELOG;
const latest_version = computed(() => releases[0]?.version ?? '');

const format_date = (date: string) => dayjs(date).format('YYYY年M月D日');
</script>

<template>
    <main class="min-h-screen bg-base-200 py-8 sm:py-10">
        <div class="page-container">
            <!-- 页头 -->
            <header class="mb-6 flex flex-col gap-1.5 sm:mb-8">
                <p class="eyebrow">Changelog</p>
                <h1 class="text-2xl font-semibold tracking-tight text-base-content sm:text-3xl">更新日志</h1>
                <p class="text-sm text-base-content/55">
                    站点每个版本的功能变化与问题修复，按时间从新到旧排列。
                </p>
                <div v-if="latest_version" class="mt-1 flex items-center gap-2 text-sm text-base-content/55">
                    <span>当前版本</span>
                    <span class="badge badge-primary badge-sm">{{ latest_version }}</span>
                </div>
            </header>

            <!-- 版本时间线 -->
            <ul v-if="releases.length" class="timeline timeline-vertical">
                <li v-for="(release, index) in releases" :key="release.version">
                    <hr v-if="index > 0" class="bg-base-300" />

                    <div class="timeline-start mb-2 text-xs text-base-content/50 md:mb-0 md:text-right">
                        <time class="num whitespace-nowrap" :datetime="release.date">{{ format_date(release.date) }}</time>
                    </div>

                    <div class="timeline-middle">
                        <span class="block size-3 rounded-full"
                            :class="index === 0 ? 'bg-primary ring-4 ring-primary/15' : 'bg-base-content/25'"></span>
                    </div>

                    <div class="timeline-end mb-8 w-full">
                        <article class="card w-full min-w-0 border bg-base-100 shadow-sm"
                            :class="index === 0 ? 'border-primary/30' : 'border-base-300'">
                            <div class="card-body gap-4 p-5 sm:p-6">
                                <!-- 版本标题行 -->
                                <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                                    <h2 class="num text-lg font-semibold text-base-content">{{ release.version }}</h2>
                                    <span v-if="index === 0" class="badge badge-primary badge-sm">最新</span>
                                    <span class="text-sm font-medium text-base-content/75">{{ release.title }}</span>
                                </div>

                                <!-- 分组条目 -->
                                <div v-for="group in release.groups" :key="group.kind" class="flex flex-col gap-2">
                                    <span class="badge badge-soft badge-sm self-start" :class="KIND_META[group.kind].badge">
                                        {{ KIND_META[group.kind].label }}
                                    </span>
                                    <ul class="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-base-content/70">
                                        <li v-for="item in group.items" :key="item">{{ item }}</li>
                                    </ul>
                                </div>
                            </div>
                        </article>
                    </div>

                    <hr v-if="index < releases.length - 1" class="bg-base-300" />
                </li>
            </ul>

            <EmptyState v-else title="暂无更新记录" icon="inbox" />
        </div>
    </main>
</template>
