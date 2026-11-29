/**
 * 等级展示：后端 level 是 1–6 的等级序号（不是门槛积分），
 * 配色统一走 daisyUI 语义色，随明暗主题自适应，三处 badge 共用。
 */

/** 1 ghost / 2 info / 3 success / 4 warning / 5 secondary / 6 primary + 光晕；越界回退 ghost */
const LEVEL_BADGE_CLASS: Record<number, string> = {
    1: 'badge-ghost',
    2: 'badge-info',
    3: 'badge-success',
    4: 'badge-warning',
    5: 'badge-secondary',
    6: 'badge-primary shadow-sm ring-1 ring-primary/30',
};

export const level_badge_class = (level: number): string =>
    LEVEL_BADGE_CLASS[level] ?? 'badge-ghost';

/** 等级文案：Lv1 … Lv6 */
export const level_label = (level: number): string => `Lv${level}`;
