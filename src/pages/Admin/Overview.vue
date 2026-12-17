<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { apiService } from '@/utils/apiService'
import { api_error_detail } from '@/utils/apiError'
import { date_text } from '@/utils/formatters'
import { useAuthStore } from '@/store/auth'
import { articleService } from '@/store/article'
import type { ArticleModel } from '@/store/article'
import { level_badge_class } from '@/common/levels'
import { action_short_text, object_type_text } from '@/utils/labels'
import { bar_categories, storage_slices } from '@/utils/dashboard'
import SkeletonBlock from '@/components/SkeletonBlock.vue'
import EmptyState from '@/components/EmptyState.vue'

const auth_store = useAuthStore()
const route = useRoute()
const router = useRouter()

interface DashboardKpi {
    article_total: number
    user_total: number
    month_new_count: number
    month_label: string
    storage_used_bytes: number
    storage_total_bytes: number
    storage_usage_percent: number
    storage_uploads_bytes: number
}
interface DailyPoint {
    date: string
    count: number
}
interface CategoryPoint {
    name: string
    count: number
}
interface ActivityItem {
    operator_name: string
    action: string
    object_type: string
    object_name: string | null
    result: string
    client_ip: string | null
    created_at: string
}
interface DashboardModel {
    kpi: DashboardKpi
    daily: DailyPoint[]
    categories: CategoryPoint[]
    activities: ActivityItem[]
}

const dashboard = ref<DashboardModel | null>(null)
const dashboard_error = ref('')
const loading = ref(false)

const fetch_dashboard = async () => {
    if (loading.value) return
    loading.value = true
    dashboard_error.value = ''
    try {
        dashboard.value = await apiService.get<DashboardModel>('/admin/dashboard')
    } catch (error) {
        dashboard_error.value = api_error_detail(error, '看板数据获取失败')
    } finally {
        loading.value = false
    }
}

function format_bytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B'
    const units = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
    const value = bytes / 1024 ** i
    return `${value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`
}

/* ---------------------------------- KPI ---------------------------------- */
const ICON_ARTICLE = 'M4 5h16M4 12h16M4 19h10'
const ICON_USERS = 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 7a3 3 0 1 0 0 .01M17 11a3 3 0 1 0 0 .01M21 19v-1a4 4 0 0 0-3-3.87'
const ICON_TREND = 'M4 17l5-5 4 3 7-8M15 7h5v5'
const ICON_DISK = 'M4 7h16v10H4zM8 12h.01M12 12h.01'

const kpi_cards = computed(() => {
    const k = dashboard.value?.kpi
    if (!k) return []
    const superuser = auth_store.is_superuser
    return [
        {
            title: superuser ? '全站文章总数' : '我的文章总数',
            value: String(k.article_total),
            subtitle: superuser ? '全站未删除文章' : '我的未删除文章',
            tone: 'bg-info/10 text-info',
            icon: ICON_ARTICLE,
        },
        {
            title: '注册用户',
            value: String(k.user_total),
            subtitle: '含停用账户',
            tone: 'bg-secondary/10 text-secondary',
            icon: ICON_USERS,
        },
        {
            title: k.month_label || '发布统计',
            value: String(k.month_new_count),
            subtitle: superuser ? '按发布时间统计' : '近 15 天',
            tone: 'bg-warning/10 text-warning',
            icon: ICON_TREND,
        },
    ]
})

/* -------------------------------- 存储环形图 -------------------------------- */
const RING_R = 46
const RING_STROKE = 14
const ring_circumference = 2 * Math.PI * RING_R
const storage = computed(() => {
    const k = dashboard.value?.kpi
    if (!k) return null
    return storage_slices(k.storage_total_bytes ?? 0, k.storage_used_bytes ?? 0, k.storage_uploads_bytes ?? 0)
})
/** 三扇区（上传目录 / 其他占用 / 剩余空间）与右侧图例同源；percent 为 0 也保留图例行 */
const ring_segments = computed(() => {
    const s = storage.value
    if (!s?.available) return []
    const rows = [
        { key: 'uploads', label: '上传目录', color: '#1890ff', percent: s.uploads_percent, bytes: s.uploads },
        { key: 'other', label: '其他占用', color: '#f59e0b', percent: s.other_percent, bytes: s.other },
        { key: 'free', label: '剩余空间', color: '#94a3b8', percent: s.free_percent, bytes: s.free },
    ]
    let offset = 0
    return rows.map((row) => {
        const len = (row.percent / 100) * ring_circumference
        const segment = { ...row, len, offset, text: format_bytes(row.bytes) }
        offset += len
        return segment
    })
})

/* --------------------------------- 面积图 --------------------------------- */
const AREA_H = 180
const PAD_L = 36
const PAD_R = 8
const PAD_T = 12
const PAD_B = 24
const area_width = ref(640)
const area_wrap = ref<HTMLElement | null>(null)
const hover_index = ref<number | null>(null)
let area_observer: ResizeObserver | null = null

const daily = computed(() => dashboard.value?.daily ?? [])
const area_max = computed(() => Math.max(1, ...daily.value.map((d) => d.count)))
const area_points = computed(() => {
    const data = daily.value
    if (!data.length) return []
    const inner_w = Math.max(1, area_width.value - PAD_L - PAD_R)
    const inner_h = AREA_H - PAD_T - PAD_B
    return data.map((d, i) => ({
        x: PAD_L + (data.length === 1 ? inner_w / 2 : (i * inner_w) / (data.length - 1)),
        y: PAD_T + inner_h - (d.count / area_max.value) * inner_h,
        date: d.date,
        count: d.count,
    }))
})
const area_line = computed(() => area_points.value.map((p) => `${p.x},${p.y}`).join(' '))
const area_fill = computed(() => {
    const pts = area_points.value
    const first = pts[0]
    const last = pts[pts.length - 1]
    if (!first || !last) return ''
    const bottom = AREA_H - PAD_B
    return `${first.x},${bottom} ${area_line.value} ${last.x},${bottom}`
})
const area_y_ticks = computed(() => {
    const inner_h = AREA_H - PAD_T - PAD_B
    return [1, 0.5, 0].map((ratio) => ({
        y: PAD_T + inner_h * (1 - ratio),
        label: Math.round(area_max.value * ratio),
    }))
})
const area_total = computed(() => daily.value.reduce((sum, d) => sum + d.count, 0))
const area_x_labels = computed(() => {
    const data = daily.value
    const first = data[0]
    const middle = data[Math.floor((data.length - 1) / 2)]
    const last = data[data.length - 1]
    if (!first || !middle || !last) return []
    return [first.date, middle.date, last.date].map((d) => d.slice(5))
})
const hover_point = computed(() =>
    hover_index.value === null ? undefined : area_points.value[hover_index.value],
)
const handle_area_move = (e: MouseEvent) => {
    const data = daily.value
    const wrap = area_wrap.value
    if (!data.length || !wrap) return
    const rect = wrap.getBoundingClientRect()
    if (rect.width <= 0) return
    const x = ((e.clientX - rect.left) / rect.width) * area_width.value
    const inner_w = Math.max(1, area_width.value - PAD_L - PAD_R)
    const ratio = Math.min(1, Math.max(0, (x - PAD_L) / inner_w))
    hover_index.value = Math.round(ratio * (data.length - 1))
}

watch(area_wrap, (el) => {
    if (!el) return
    if (!area_observer) {
        area_observer = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width
            if (w) area_width.value = Math.max(320, w)
        })
    }
    area_observer.disconnect()
    area_observer.observe(el)
    area_width.value = Math.max(320, el.clientWidth || 640)
})

/* --------------------------------- 柱状图 --------------------------------- */
const BAR_COLORS = ['#1890ff', '#8b5cf6', '#22c55e', '#f59e0b', '#0ea5e9', '#94a3b8']
const BAR_W = 300
const BAR_H = 180
const BAR_PAD_X = 8
const BAR_PAD_TOP = 20
const BAR_PAD_BOTTOM = 22
const bar_items = computed(() => {
    // 前端剔除聚合项「其他」（后端已按发布量降序），最多画 5 根
    const list = bar_categories(dashboard.value?.categories ?? [])
    const max = Math.max(1, ...list.map((c) => c.count))
    const col_w = (BAR_W - BAR_PAD_X * 2) / Math.max(1, list.length)
    return list.map((c, i) => {
        const w = Math.min(36, col_w * 0.6)
        const h = Math.max(2, (c.count / max) * (BAR_H - BAR_PAD_TOP - BAR_PAD_BOTTOM))
        const cx = BAR_PAD_X + col_w * i + col_w / 2
        return {
            ...c,
            x: cx - w / 2,
            y: BAR_H - BAR_PAD_BOTTOM - h,
            w,h,cx,
            label: c.name.length > 4 ? `${c.name.slice(0, 4)}…` : c.name,
            color: BAR_COLORS[i % BAR_COLORS.length],
        }
    })
})

/* --------------------------------- 最近活动 -------------------------------- */
const activities = computed(() => dashboard.value?.activities ?? [])
const activity_failed = (result: string) => result === 'failed'

/* --------------------------------- 积分 ---------------------------------- */
const auth_user_id = computed(() => auth_store.user?.id)
const points_to_next = computed(() => {
    const p = auth_store.points
    if (!p || p.next_level_points === null || p.next_level_points === undefined) return ''
    return String(Math.max(0, p.next_level_points - p.total_points))
})
const level_progress = computed(() => {
    const p = auth_store.points
    if (!p) return 0
    if (p.next_level_points === null || p.next_level_points === undefined) return 100
    const base = p.level_points ?? 0
    const span = p.next_level_points - base
    if (span <= 0) return 100
    return Math.min(100, Math.max(0, Math.round(((p.total_points - base) / span) * 100)))
})

/* ------------------------------- 最新文章列表 ------------------------------- */
const latest_article = ref<ArticleModel[] | undefined>(undefined)
const latest_error = ref('')
const getAdminLatestArticle = async () => {
    latest_error.value = ''
    try {
        const res = await articleService.getArticles({
            page: 1,
            page_size: 30,
            ...(auth_store.is_superuser ? {} : { user_id: auth_user_id.value }),
        })
        latest_article.value = res.data ?? []
    } catch (error) {
        latest_error.value = api_error_detail(error, '获取最新文章失败')
    }
}

/* ------------------------------- 无权限提示条 ------------------------------- */
const is_denied_visible = ref(false)
const dismiss_denied = () => {
    is_denied_visible.value = false
}
const consume_denied_query = () => {
    if (route.query.denied === 'superuser' && !auth_store.is_superuser) {
        is_denied_visible.value = true
        router.replace({ name: 'AdminOverview' })
    }
}

onMounted(() => {
    consume_denied_query()
    fetch_dashboard()
    getAdminLatestArticle()
})

onBeforeUnmount(() => {
    area_observer?.disconnect()
    area_observer = null
})
</script>

<template>
    <main class="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
        <div v-if="is_denied_visible" role="alert" class="alert alert-warning text-sm">
            <span>当前页面需要管理员权限。</span>
            <button class="btn btn-ghost btn-xs" @click="dismiss_denied">知道了</button>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
                <h2 class="text-xl font-semibold">后台概览</h2>
                <p class="mt-1 text-xs text-base-content/60">
                    {{ auth_store.is_superuser ? '全站数据总览' : '我的内容数据总览' }}
                </p>
            </div>
            <button class="btn btn-sm btn-outline" :disabled="loading" @click="fetch_dashboard">
                <span v-if="loading" class="loading loading-spinner loading-xs"></span>
                刷新
            </button>
        </div>

        <div v-if="dashboard_error" role="alert" class="alert alert-error text-sm">
            <span>{{ dashboard_error }}</span>
        </div>

        <!-- KPI -->
        <div v-if="kpi_cards.length" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div v-for="card in kpi_cards" :key="card.title" class="card rounded-box p-5">
                <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                        <div class="text-xs text-base-content/60">{{ card.title }}</div>
                        <div class="num mt-1 text-2xl font-semibold">{{ card.value }}</div>
                        <div class="mt-2 text-xs text-base-content/50">{{ card.subtitle }}</div>
                    </div>
                    <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-box" :class="card.tone">
                        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path :d="card.icon" />
                        </svg>
                    </span>
                </div>
            </div>
            <!-- 存储占用：环形饼图（上传目录 / 其他占用 / 剩余空间），总量 <= 0 走空态 -->
            <div class="card rounded-box p-5">
                <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                        <div class="text-xs text-base-content/60">存储占用</div>
                        <div v-if="storage?.available" class="mt-1 text-xs text-base-content/50">
                            已用 {{ storage.used_percent.toFixed(1) }}% · 共 {{ format_bytes(storage.total) }}
                        </div>
                        <div v-else class="mt-1 text-xs text-base-content/50">磁盘统计不可用</div>
                    </div>
                    <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-box bg-success/10 text-success">
                        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path :d="ICON_DISK" />
                        </svg>
                    </span>
                </div>
                <div v-if="storage?.available" class="mt-3 flex items-center gap-4">
                    <svg viewBox="0 0 120 120" class="h-24 w-24 shrink-0" role="img" aria-label="存储占用环形图">
                        <circle cx="60" cy="60" :r="RING_R" fill="none" stroke="currentColor" class="text-base-300" :stroke-width="RING_STROKE" />
                        <circle
                            v-for="seg in ring_segments"
                            :key="seg.key"
                            cx="60"
                            cy="60"
                            :r="RING_R"
                            fill="none"
                            :stroke="seg.color"
                            :stroke-width="RING_STROKE"
                            :stroke-dasharray="`${seg.len} ${ring_circumference - seg.len}`"
                            :stroke-dashoffset="-seg.offset"
                            transform="rotate(-90 60 60)"
                        />
                        <text x="60" y="56" text-anchor="middle" class="num fill-base-content text-xs font-semibold">{{ format_bytes(storage.total) }}</text>
                        <text x="60" y="74" text-anchor="middle" class="fill-base-content/60 text-[10px]">已用 {{ storage.used_percent.toFixed(1) }}%</text>
                    </svg>
                    <ul class="min-w-0 flex-1 space-y-1.5 text-xs">
                        <li v-for="seg in ring_segments" :key="seg.key" class="flex items-center gap-1.5">
                            <span class="h-2 w-2 shrink-0 rounded-full" :style="{ backgroundColor: seg.color }"></span>
                            <span class="shrink-0 text-base-content/60">{{ seg.label }}</span>
                            <span class="num ml-auto truncate">{{ seg.text }}</span>
                        </li>
                    </ul>
                </div>
                <EmptyState v-else-if="storage" icon="inbox" title="磁盘信息不可用" />
                <SkeletonBlock v-else class="mt-3 h-24 w-full" />
            </div>
        </div>
        <div v-else-if="loading" class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div v-for="i in 4" :key="i" class="card rounded-box p-5">
                <SkeletonBlock class="h-4 w-24" />
                <SkeletonBlock class="mt-3 h-8 w-28" />
                <SkeletonBlock class="mt-3 h-3 w-36" />
            </div>
        </div>

        <!-- 发文趋势 + 分类分布 -->
        <div class="grid gap-4 lg:grid-cols-3">
            <section class="card rounded-box p-5 lg:col-span-2">
                <div class="mb-3 flex items-center justify-between">
                    <h3 class="text-sm font-semibold">近 30 天发文趋势</h3>
                    <span v-if="dashboard" class="num text-xs text-base-content/50">共 {{ area_total }} 篇</span>
                </div>
                <div ref="area_wrap" class="relative" @mousemove="handle_area_move" @mouseleave="hover_index = null">
                    <div v-if="daily.length">
                        <svg :viewBox="`0 0 ${area_width} ${AREA_H}`" class="h-45 w-full" role="img" aria-label="近 30 天每日发文数面积图">
                            <defs>
                                <linearGradient id="dashboard-area-gradient" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stop-color="#1890ff" stop-opacity="0.16" />
                                    <stop offset="100%" stop-color="#1890ff" stop-opacity="0" />
                                </linearGradient>
                            </defs>
                            <g v-for="(tick, i) in area_y_ticks" :key="i">
                                <line :x1="PAD_L" :x2="area_width - PAD_R" :y1="tick.y" :y2="tick.y" stroke="currentColor" class="text-base-300" stroke-dasharray="4 4" />
                                <text :x="PAD_L - 6" :y="tick.y + 4" text-anchor="end" class="fill-base-content/50 text-[10px]">{{ tick.label }}</text>
                            </g>
                            <polygon :points="area_fill" fill="url(#dashboard-area-gradient)" />
                            <polyline :points="area_line" fill="none" stroke="#1890ff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
                            <g v-if="hover_point">
                                <line :x1="hover_point.x" :x2="hover_point.x" :y1="PAD_T" :y2="AREA_H - PAD_B" stroke="#1890ff" stroke-dasharray="4 4" />
                                <circle :cx="hover_point.x" :cy="hover_point.y" r="4" fill="#1890ff" stroke="white" stroke-width="2" />
                            </g>
                        </svg>
                        <div class="mt-1 flex justify-between px-9 text-[10px] text-base-content/50">
                            <span v-for="(label, i) in area_x_labels" :key="i">{{ label }}</span>
                        </div>
                        <div v-if="hover_point" class="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 rounded-lg bg-base-content px-2 py-1 text-xs text-base-100 shadow" :style="{ left: `${(hover_point.x / area_width) * 100}%` }">
                            {{ hover_point.date }} · {{ hover_point.count }} 篇
                        </div>
                    </div>
                    <EmptyState v-else-if="!loading" icon="inbox" title="暂无发布数据" />
                    <SkeletonBlock v-else class="h-40 w-full" />
                </div>
            </section>

            <section class="card rounded-box p-5">
                <h3 class="mb-3 text-sm font-semibold">分类文章分布</h3>
                <svg v-if="bar_items.length" :viewBox="`0 0 ${BAR_W} ${BAR_H}`" class="h-45 w-full" role="img" aria-label="分类文章分布柱状图">
                    <!-- ponytail: 后端 CategorySliceOut 不含 id，同父级不同名下会有重名二级分类；按索引作 key 避免 duplicate key -->
                    <g v-for="(item, i) in bar_items" :key="i">
                        <rect :x="item.x" :y="item.y" :width="item.w" :height="BAR_H - BAR_PAD_BOTTOM - item.y" rx="4" :fill="item.color">
                            <title>{{ item.name }}：{{ item.count }} 篇</title>
                        </rect>
                        <text :x="item.cx" :y="item.y - 6" text-anchor="middle" class="num fill-base-content/60 text-[10px]">{{ item.count }}</text>
                        <text :x="item.cx" :y="BAR_H - 6" text-anchor="middle" class="fill-base-content/60 text-[10px]">{{ item.label }}</text>
                    </g>
                </svg>
                <EmptyState v-else-if="!loading" icon="category" title="暂无分类数据" />
                <SkeletonBlock v-else class="h-40 w-full" />
            </section>
        </div>

        <!-- 积分 -->
        <section class="card rounded-box p-5">
            <h3 class="mb-4 text-sm font-semibold">我的积分</h3>
            <template v-if="auth_store.points">
                <div class="flex items-end gap-1">
                    <span class="num text-3xl font-semibold">{{ auth_store.points.total_points }}</span>
                    <span class="mb-0.5 text-xs text-base-content/60">分</span>
                </div>
                <div class="mt-2 flex flex-wrap items-center gap-2">
                    <span class="badge badge-sm" :class="level_badge_class(auth_store.points.level)">Lv{{ auth_store.points.level }} · {{ auth_store.points.level_name }}</span>
                    <span class="text-xs text-base-content/60">
                        {{ auth_store.points.next_level_points === null ? '已达最高等级' : `距下一等级还差 ${points_to_next} 分` }}
                    </span>
                </div>
                <progress class="progress progress-primary mt-4 h-1.5 w-full" :value="level_progress" max="100" aria-label="当前等级升级进度"></progress>
                <p class="num mt-3 text-xs text-base-content/50">
                    今日 +{{ auth_store.points.today_points }} · 本月 {{ auth_store.points.month_points }} · 连续登录 {{ auth_store.points.login_streak }} 天
                </p>
            </template>
            <template v-else>
                <SkeletonBlock class="h-4 w-20" />
                <SkeletonBlock class="mt-3 h-8 w-32" />
                <SkeletonBlock class="mt-4 h-1.5 w-full" />
                <SkeletonBlock class="mt-3 h-3 w-48" />
            </template>
        </section>


    <!-- 最近活动（去横线：表头无下边框、行无分隔线，改圆角行 hover + 留白） -->
    <section class="card overflow-hidden rounded-box">
        <div class="flex items-center justify-between px-5 pb-1 pt-4">
            <h3 class="text-sm font-semibold">最近活动</h3>
            <RouterLink :to="{ name: 'AdminLogs' }" class="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                查看全部
                <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            </RouterLink>
        </div>
        <div v-if="activities.length" class="overflow-x-auto pb-3">
            <table class="w-full text-sm">
                <thead class="bg-base-200/50 text-xs text-base-content/60">
                    <tr>
                        <th class="px-5 py-2 text-left font-medium">操作人</th>
                        <th class="px-5 py-2 text-left font-medium">操作</th>
                        <th class="px-5 py-2 text-left font-medium">对象</th>
                        <th class="px-5 py-2 text-left font-medium">结果</th>
                        <th class="px-5 py-2 text-left font-medium">IP</th>
                        <th class="px-5 py-2 text-left font-medium">时间</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(item, i) in activities" :key="i" class="transition-colors hover:bg-base-200/60">
                        <td class="whitespace-nowrap px-5 py-2.5">{{ item.operator_name || '—' }}</td>
                        <td class="whitespace-nowrap px-5 py-2.5">{{ action_short_text(item.action) }}</td>
                        <td class="whitespace-nowrap px-5 py-2.5">{{ item.object_name || object_type_text(item.object_type) }}</td>
                        <td class="px-5 py-2.5">
                            <span class="badge badge-sm" :class="activity_failed(item.result) ? 'badge-error' : 'badge-success'">
                                {{ activity_failed(item.result) ? '失败' : '成功' }}
                            </span>
                        </td>
                        <td class="num whitespace-nowrap px-5 py-2.5">{{ item.client_ip || '—' }}</td>
                        <td class="num whitespace-nowrap px-5 py-2.5">{{ date_text(item.created_at) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
        <div v-else-if="!loading" class="m-3">
            <EmptyState icon="log" title="暂无操作记录" />
        </div>
        <div v-else class="space-y-2 p-5">
            <SkeletonBlock class="h-4 w-full" />
            <SkeletonBlock class="h-4 w-full" />
            <SkeletonBlock class="h-4 w-full" />
        </div>
    </section>

        <!-- 最新文章 -->
        <section class="card overflow-hidden rounded-box">
            <div class="flex items-center justify-between px-5 pb-1 pt-4">
                <h3 class="text-sm font-semibold">{{ auth_store.is_superuser ? '全站最新文章' : '我的最新文章' }}</h3>
                <RouterLink :to="{ name: 'AdminArticleList' }" class="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                    查看更多
                    <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                </RouterLink>
            </div>
            <div v-if="latest_error" class="px-5 py-10 text-center text-sm text-error">{{ latest_error }}</div>
            <ul v-else-if="latest_article === undefined" class="space-y-1 px-3 pb-3">
                <li v-for="i in 4" :key="i" class="flex items-center gap-4 rounded-box px-2 py-3">
                    <SkeletonBlock class="h-6 w-16 shrink-0 rounded-md" />
                    <SkeletonBlock class="h-4 flex-1" />
                    <SkeletonBlock class="h-4 w-16" />
                </li>
            </ul>
            <div v-else-if="!latest_article.length" class="m-3">
                <EmptyState icon="article" title="暂无文章" />
            </div>
            <ul v-else class="space-y-1 px-3 pb-3">
                <li v-for="article in latest_article.slice(0, 6)" :key="article.slug">
                    <RouterLink :to="{ name: 'ArticleDetail', params: { slug: article.slug } }" class="group flex items-center justify-between gap-4 rounded-box px-2 py-3 transition-colors hover:bg-base-200/60">
                        <span class="flex min-w-0 items-center gap-3">
                            <span class="badge badge-soft badge-sm shrink-0">{{ article.categories?.[0]?.name || '—' }}</span>
                            <span class="truncate text-sm group-hover:text-primary">{{ article.title }}</span>
                        </span>
                        <time class="num shrink-0 text-xs text-base-content/50">{{ date_text(article.create_at) }}</time>
                    </RouterLink>
                </li>
            </ul>
        </section>


    </main>
</template>
