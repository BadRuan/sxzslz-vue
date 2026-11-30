<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/store/auth';

const route = useRoute();
const router = useRouter();
const auth_store = useAuthStore();

// 各后台路由 meta.title 动态显示，避免所有页面都叫「仪表盘」
const page_title = computed(() => String(route.meta.title ?? '管理后台'));

const nickname = computed(() => auth_store.user?.nickname ?? '…');

/** 头像占位：取昵称首字，比通用人形图标更有辨识度 */
const initial = computed(() => nickname.value.trim().charAt(0) || '管');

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
            <div class="flex items-center gap-2.5">
                <div class="avatar avatar-placeholder">
                    <div class="w-8 rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {{ initial }}
                    </div>
                </div>
                <div class="hidden flex-col leading-tight sm:flex">
                    <span class="max-w-[9rem] truncate text-sm font-medium text-base-content">{{ nickname }}</span>
                    <span class="text-[0.625rem] text-base-content/50">
                        {{ auth_store.is_superuser ? '超级管理员' : auth_store.is_normal_user ? '普通账号' : '已登录' }}
                    </span>
                </div>
                <span v-if="auth_store.is_superuser"
                    class="badge badge-sm whitespace-nowrap border-primary/20 bg-primary/10 text-primary">超级管理员</span>
            </div>

            <!-- 积分显示 -->
            <div v-if="auth_store.hasPoints" class="hidden items-center gap-2 px-2 py-1 rounded-lg bg-primary/10 text-primary text-sm font-medium sm:flex"
                :title="`总积分 ${auth_store.points?.total_points} | ${auth_store.points?.level_name} (Lv.${auth_store.points?.level})`">
                <svg class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                </svg>
                <span class="whitespace-nowrap">{{ auth_store.pointsDisplay }}</span>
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
</template>
