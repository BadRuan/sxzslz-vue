<script setup lang="ts">
/**
 * 用户头像：有 avatar_url 显示图片，否则显示默认 SVG 占位（昵称首字）。
 * 尺寸/圆角由使用方通过 sizeClass / roundedClass 传入（header / 账户列表 / 个人页各异）。
 */
import { computed } from 'vue';

const props = withDefaults(defineProps<{
    url?: string | null,
    /** 昵称首字兜底 */
    nickname?: string,
    /** Tailwind 尺寸类，默认 h-10 w-10 */
    sizeClass?: string,
    /** Tailwind 圆角类，默认 rounded-full */
    roundedClass?: string,
    alt?: string,
}>(), {
    url: undefined,
    nickname: '',
    sizeClass: 'h-10 w-10',
    roundedClass: 'rounded-full',
    alt: '',
});

const initial = computed(() => props.nickname.trim().charAt(0) || '友');
</script>

<template>
    <span class="inline-block shrink-0 overflow-hidden bg-primary/10" :class="[sizeClass, roundedClass]">
        <img v-if="url" class="h-full w-full object-cover" :src="url" :alt="alt || nickname" loading="lazy" />
        <span v-else class="flex h-full w-full items-center justify-center font-semibold text-primary"
            aria-hidden="true">
            {{ initial }}
        </span>
    </span>
</template>
