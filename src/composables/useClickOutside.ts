import { onMounted, onUnmounted, type Ref } from 'vue';

/**
 * 点击元素外部时的回调
 * @param elementRef 目标元素的 ref
 * @param handler 点击外部时的处理函数
 */
export function useClickOutside(elementRef: Ref<HTMLElement | null>, handler: (event: MouseEvent) => void) {
    const handleClick = (event: MouseEvent) => {
        if (elementRef.value && !elementRef.value.contains(event.target as Node)) {
            handler(event);
        }
    };

    onMounted(() => {
        document.addEventListener('click', handleClick);
    });

    onUnmounted(() => {
        document.removeEventListener('click', handleClick);
    });
}