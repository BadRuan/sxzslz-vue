/**
 * 看板派生数据（纯函数，无 Vue 依赖，供 Overview.vue 与 scripts/check-dashboard-ui.ts 共用）。
 */

interface StorageSlices {
    /** 总量 <= 0 时为 false：界面显示「磁盘信息不可用」空态，不画环 */
    available: boolean
    total: number
    used: number
    uploads: number
    /** 其他占用 = 已用 − 上传目录 */
    other: number
    /** 剩余空间 = 总量 − 已用 */
    free: number
    used_percent: number
    uploads_percent: number
    other_percent: number
    free_percent: number
}

/** 非负钳制；非有限值按 0 处理（接口降级会给 0，脏数据也不得画出负扇区） */
function clamp_zero(value: number): number {
    return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * 存储环形图三扇区：上传目录 / 其他占用（已用−上传目录）/ 剩余空间（总量−已用）。
 * 钳制规则：used <= total、uploads <= used；因此三扇区字节和恒等于 total（= 已用 + 剩余）。
 */
export function storage_slices(total: number, used: number, uploads: number): StorageSlices {
    const t = clamp_zero(total)
    const u = Math.min(clamp_zero(used), t)
    const up = Math.min(clamp_zero(uploads), u)
    const other = u - up
    const free = t - u
    const percent = (part: number) => (t > 0 ? (part / t) * 100 : 0)
    return {
        available: t > 0,
        total: t,
        used: u,
        uploads: up,
        other,
        free,
        used_percent: percent(u),
        uploads_percent: percent(up),
        other_percent: percent(other),
        free_percent: percent(free),
    }
}

/**
 * 分类柱状图取数：后端按发布量降序返回 ≤6 项（前 5 + 「其他」聚合项）。
 * 图表只画真实分类，剔除聚合项「其他」，最多 5 根。
 */
export function bar_categories<T extends { name: string; count: number }>(list: readonly T[]): T[] {
    return list.filter((c) => c.name !== '其他').slice(0, 5)
}
