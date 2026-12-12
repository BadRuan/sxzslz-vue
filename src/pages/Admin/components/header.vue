<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/store/auth';
import UserAvatar from '@/components/UserAvatar.vue';
import AvatarCropModal from '@/components/AvatarCropModal.vue';

const route = useRoute();
const router = useRouter();
const auth_store = useAuthStore();

// 各后台路由 meta.title 动态显示，避免所有页面都叫「仪表盘」
const page_title = computed(() => String(route.meta.title ?? '管理后台'));

const nickname = computed(() => auth_store.user?.nickname ?? '…');

/** 更换头像弹窗：点击顶栏头像打开（上传走 1:1 正方形裁剪，成功后即时更新） */
const show_avatar_modal = ref(false);

/** 角色文案：与昵称同一行只出现一次，避免「超级管理员」重复占位 */
const role_text = computed(() =>
    auth_store.is_superuser ? '超级管理员' : auth_store.is_normal_user ? '普通账号' : '已登录',
);

const role_badge_class = computed(() =>
    auth_store.is_superuser
        ? 'border-primary/20 bg-primary/10 text-primary'
        : 'border-base-300 text-base-content/60',
);

/** 等级标签：Lv.5 特约作者 */
const level_text = computed(() => {
    const p = auth_store.points;
    return p === null ? '' : `Lv.${p.level} ${p.level_name}`;
});

/** 当前等级内升级进度（%）：最高等级时满格 */
const level_progress = computed(() => {
    const p = auth_store.points;
    if (p === null) return 0;
    if (p.next_level_points === null) return 100;
    const span = p.next_level_points - p.level_points;
    if (span <= 0) return 100;
    const ratio = (p.total_points - p.level_points) / span;
    return Math.min(100, Math.max(0, Math.round(ratio * 100)));
});

/** 积分悬浮明细：今日/本月/连续登录，以及升级所需差额 */
const points_title = computed(() => {
    const p = auth_store.points;
    if (p === null) return '';
    const gap = p.next_level_points === null
        ? ' · 已达最高等级'
        : ` · 距下一等级还差 ${p.next_level_points - p.total_points} 分`;
    return `今日 +${p.today_points} · 本月 ${p.month_points} · 连续登录 ${p.login_streak} 天${gap}`;
});

const handle_logout = () => {
    auth_store.logout();
    // 退出后回网站首页（而非登录页）
    router.replace({ name: 'Home' });
};
</script>

<template>
    <header class="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-base-300 bg-base-100 px-4 sm:px-6">
        <div class="flex min-w-0 items-center gap-3">
            <div class="h-4 w-1 shrink-0 rounded-full bg-primary" aria-hidden="true"></div>
            <h1 class="truncate text-[0.9375rem] font-semibold text-base-content">{{ page_title }}</h1>
            <span class="hidden text-xs text-base-content/45 md:inline">管理后台</span>
        </div>

        <div class="flex shrink-0 items-center gap-2 sm:gap-3">
            <!-- 用户：头像 + 昵称 + 角色徽章（角色信息只在此处出现一次）；点击头像可更换 -->
            <div class="flex items-center gap-2">
                <button type="button" class="avatar avatar-placeholder" title="更换头像" aria-label="更换头像"
                    @click="show_avatar_modal = true">
                    <UserAvatar :url="auth_store.user?.avatar_url ?? null" :nickname="nickname" size-class="h-8 w-8" />
                </button>
                <div class="hidden items-center gap-1.5 sm:flex">
                    <span class="max-w-[8.5rem] truncate text-sm font-medium text-base-content">{{ nickname }}</span>
                    <span class="badge badge-sm whitespace-nowrap" :class="role_badge_class">{{ role_text }}</span>
                </div>
            </div>

            <!-- 积分：总分 + 等级标签 + 当前等级进度，悬停查看今日/本月/升级差额 -->
            <div v-if="auth_store.hasPoints" class="hidden w-[13rem] flex-col gap-1.5 lg:flex" :title="points_title">
                <div class="flex items-center gap-1.5">
                    <svg class="h-3 w-3 shrink-0 text-warning" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                    </svg>
                    <span class="text-[0.9375rem] font-semibold leading-none tabular-nums text-base-content">{{ auth_store.points?.total_points }}</span>
                    <span class="text-[0.625rem] leading-none text-base-content/50">分</span>
                    <span class="badge badge-sm ml-auto whitespace-nowrap border-primary/20 bg-primary/10 text-primary">
                        {{ level_text }}
                    </span>
                </div>
                <progress class="progress progress-primary h-1 w-full" :value="level_progress" max="100"></progress>
            </div>

            <div class="mx-1 hidden h-6 w-px bg-base-300 sm:block" aria-hidden="true"></div>

            <button class="btn btn-ghost btn-sm gap-1.5 rounded-lg text-base-content/60 hover:text-error" @click="handle_logout">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
                    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M15 17l5-5-5-5M20 12H9M12 20H6a2 2 0 01-2-2V6a2 2 0 012-2h6" />
                </svg>
                <span class="hidden sm:inline">退出登录</span>
            </button>
        </div>
    </header>

    <!-- 更换头像（上传 + 1:1 正方形裁剪；成功/删除后 auth_store 即时更新，顶栏随之刷新） -->
    <AvatarCropModal v-model="show_avatar_modal" :current-url="auth_store.user?.avatar_url ?? null" />
</template>
