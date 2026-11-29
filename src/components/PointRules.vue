<script setup lang="ts">
import { onMounted, ref } from 'vue';
import SkeletonBlock from '@/components/SkeletonBlock.vue';
import apiService from '@/utils/apiService';
import { level_badge_class, level_label } from '@/common/levels';
import type { PointRules, RuleMilestones } from '@/types/point';

/**
 * 规则展示组件：数据自取（公开接口），供榜单页与后台「积分规则」页签复用。
 * open 默认 false：榜单页折叠展示不抢主内容；后台规则页签传 open 直接展开。
 */
withDefaults(defineProps<{ open?: boolean }>(), { open: false });

const rules = ref<PointRules | null>(null);
const loading = ref(true);

/** 匿名请求公开规则；失败静默置空——规则是辅助信息，不阻断所在页面的主内容 */
const fetch_rules = async () => {
    try {
        rules.value = await apiService.get<PointRules>('/points/rules', undefined, { skip_auth: true });
    } catch {
        rules.value = null;
    } finally {
        loading.value = false;
    }
};

onMounted(fetch_rules);

/** 里程碑四类固定顺序，表头与单元格共用，避免两处各写一遍 */
const MILESTONE_GROUPS: { key: keyof RuleMilestones, label: string }[] = [
    { key: 'view', label: '阅读' },
    { key: 'like', label: '获赞' },
    { key: 'publish', label: '发文' },
    { key: 'streak', label: '连续登录' },
];

const cap_text = (cap: number | null) => (cap === null ? '不限' : `${cap} 分/日`);
</script>

<template>
    <details class="collapse collapse-arrow rounded-box border border-base-300 bg-base-100 shadow-[var(--shadow-card)]"
        :open="open">
        <summary class="collapse-title text-base font-semibold">积分规则说明</summary>
        <div class="collapse-content">
            <!-- 骨架与真实内容同宽同高，展开时不会因加载完成而跳动 -->
            <div v-if="loading" class="space-y-2 pt-1">
                <SkeletonBlock v-for="n in 8" :key="n" class="h-4 w-full" />
            </div>
            <p v-else-if="!rules" class="text-sm text-base-content/50">积分规则暂不可用</p>
            <div v-else class="space-y-6 pt-1">
                <!-- 行为分值 -->
                <section>
                    <h3 class="mb-2 text-sm font-semibold text-base-content/80">行为分值</h3>
                    <div class="overflow-x-auto rounded-box border border-base-300">
                        <table class="table table-sm">
                            <thead>
                                <tr class="text-xs text-base-content/60">
                                    <th>行为</th>
                                    <th class="text-right">分值</th>
                                    <th class="text-right">每日上限</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="item in rules.behaviors" :key="item.action">
                                    <td>{{ item.label }}</td>
                                    <td class="num text-right font-medium">+{{ item.points }}</td>
                                    <td class="text-right text-base-content/60">{{ cap_text(item.daily_cap) }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <!-- 里程碑：四类并排，每格一列「阈值 → 奖励」 -->
                <section>
                    <h3 class="mb-2 text-sm font-semibold text-base-content/80">里程碑</h3>
                    <div class="overflow-x-auto rounded-box border border-base-300">
                        <table class="table table-sm">
                            <thead>
                                <tr class="text-xs text-base-content/60">
                                    <th v-for="group in MILESTONE_GROUPS" :key="group.key">{{ group.label }}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr>
                                    <td v-for="group in MILESTONE_GROUPS" :key="group.key" class="align-top">
                                        <ul class="space-y-1 text-xs">
                                            <li v-for="item in rules.milestones[group.key]" :key="item.threshold">
                                                满 <span class="num">{{ item.threshold }}</span>：+{{ item.points }}
                                            </li>
                                            <li v-if="rules.milestones[group.key].length === 0"
                                                class="text-base-content/40">—</li>
                                        </ul>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <!-- 等级门槛 -->
                <section>
                    <h3 class="mb-2 text-sm font-semibold text-base-content/80">等级门槛</h3>
                    <div class="overflow-x-auto rounded-box border border-base-300">
                        <table class="table table-sm">
                            <thead>
                                <tr class="text-xs text-base-content/60">
                                    <th>等级</th>
                                    <th>名称</th>
                                    <th class="text-right">累计积分</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(level, index) in rules.levels" :key="level.threshold">
                                    <td>
                                        <span class="badge badge-sm whitespace-nowrap"
                                            :class="level_badge_class(index + 1)">{{ level_label(index + 1) }}</span>
                                    </td>
                                    <td>{{ level.name }}</td>
                                    <td class="num text-right">{{ level.threshold }}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <!-- 质量系数 -->
                <section>
                    <h3 class="mb-2 text-sm font-semibold text-base-content/80">质量系数</h3>
                    <p class="text-sm text-base-content/70">{{ rules.quality.formula }}</p>
                    <p class="mt-1 text-xs text-base-content/50">封顶 ×{{ rules.quality.max }}</p>
                </section>

                <p class="border-t border-base-300 pt-3 text-xs text-base-content/50">
                    实际得分 = 基础分 × Q；里程碑奖励与管理员调分不乘 Q。
                </p>
            </div>
        </div>
    </details>
</template>
