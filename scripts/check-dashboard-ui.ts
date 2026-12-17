/**
 * 看板 UI 静态自检（无浏览器、无测试框架，纯 assert）：
 * 1) 操作日志文案映射覆盖后端 action / object_type 全集，概览页用的短标签都是两字中文；
 * 2) 存储环形图三扇区数学：空态信号、负值/溢出钳制、三扇区求和恒等；
 * 3) 分类柱状图取数：剔除「其他」、最多 5 项。
 * 4) 概览页源码布局：KPI/存储卡图标左置居中、文字居中、最近活动面板与「查看全部」入口已移除。
 *
 * 缺陷注入验证：删掉 labels 里任一映射、把短标签改成英文、去掉 bar_categories 的「其他」过滤
 * 或改坏 storage_slices 的钳制，本脚本都会红。
 *
 * 运行：npm run test:dashboard-ui
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
    ACTION_LABELS,
    ACTION_SHORT_LABELS,
    OBJECT_TYPE_LABELS,
    action_text,
    action_short_text,
    object_type_text,
} from '../src/utils/labels.ts'
import { bar_categories, storage_slices } from '../src/utils/dashboard.ts'

/** 后端 app/service 当前写入的 action 清单。脚本仅校验清单内映射：后端新增动作需人工同步到这里，无法自动发现；已删除业务的动作（如 delete_account）不再列入。 */
const BACKEND_ACTIONS = [
    'create_article',
    'update_article',
    'delete_article',
    'upload_image',
    'delete_image',
    'update_image_name',
    'upload_document',
    'delete_document',
    'update_document_name',
    'dedup_hit',
    'proceed',
    'create_account',
    'update_account',
    'admin_adjust',
    'backfill',
    'import',
    'export',
    'create_station_record',
    'update_station_record',
    'delete_station_record',
]

/** 后端 OBJECT_TYPE 全集（article/image/document/account/points/station_record） */
const BACKEND_OBJECT_TYPES = ['article', 'image', 'document', 'account', 'points', 'station_record']

const TWO_HAN = /^[\u4e00-\u9fa5]{2}$/

/* ------------------------------ 1. 文案映射 ------------------------------ */
for (const action of BACKEND_ACTIONS) {
    assert.ok(ACTION_LABELS[action], `ACTION_LABELS 缺 ${action}`)
    assert.ok(ACTION_SHORT_LABELS[action], `ACTION_SHORT_LABELS 缺 ${action}`)
    assert.match(ACTION_SHORT_LABELS[action] as string, TWO_HAN, `${action} 短标签必须是两字中文`)
}
for (const type of BACKEND_OBJECT_TYPES) {
    assert.ok(OBJECT_TYPE_LABELS[type], `OBJECT_TYPE_LABELS 缺 ${type}`)
}

assert.equal(action_short_text('create_article'), '新增')
assert.equal(action_short_text('dedup_hit'), '秒传')
assert.equal(action_short_text('admin_adjust'), '调分')
assert.equal(object_type_text('article'), '文章')
assert.equal(object_type_text('station_record'), '运行记录')
// 未知动作：概览页短标签不得回退英文原值（回退「操作」），日志页长文案保留英文便于排查
assert.match(action_short_text('future_action'), TWO_HAN, '未知 action 的短标签不得是英文裸串')
assert.equal(action_text('future_action'), 'future_action')
assert.equal(object_type_text('future_type'), '—', '未知对象类型不得渲染英文裸串')

/* ---------------------------- 2. 存储扇区数学 ---------------------------- */
// 空态：总量为 0（磁盘信息不可用）不画环
const empty = storage_slices(0, 0, 0)
assert.equal(empty.available, false)
assert.equal(empty.total, 0)
assert.equal(empty.used_percent, 0)
assert.equal(empty.uploads_percent + empty.other_percent + empty.free_percent, 0)

// 正常：三扇区 = 上传目录 / 其他占用(已用−上传目录) / 剩余空间(总量−已用)
const normal = storage_slices(1000, 400, 150)
assert.equal(normal.available, true)
assert.equal(normal.uploads, 150)
assert.equal(normal.other, 250)
assert.equal(normal.free, 600)
assert.equal(normal.uploads + normal.other + normal.free, normal.used + normal.free, '三扇区求和必须等于已用+剩余')
assert.equal(normal.uploads + normal.other + normal.free, 1000)
assert.equal(normal.used_percent, 40)
assert.ok(Math.abs(normal.uploads_percent + normal.other_percent + normal.free_percent - 100) < 1e-9)

// 钳制：uploads > used 时上传目录不超过已用，其他占用归 0
const over_uploads = storage_slices(1000, 400, 600)
assert.equal(over_uploads.uploads, 400)
assert.equal(over_uploads.other, 0)
assert.equal(over_uploads.free, 600)
assert.equal(over_uploads.uploads + over_uploads.other + over_uploads.free, 1000)

// 钳制：used > total 时已用不超过总量，剩余归 0
const over_used = storage_slices(1000, 1200, 300)
assert.equal(over_used.used, 1000)
assert.equal(over_used.uploads, 300)
assert.equal(over_used.other, 700)
assert.equal(over_used.free, 0)
assert.equal(over_used.used_percent, 100)
assert.equal(over_used.uploads + over_used.other + over_used.free, 1000)

// 钳制：负值一律归 0（磁盘统计降级时接口会给 0，历史脏数据也不得画负扇区）
const negative = storage_slices(-100, -50, -10)
assert.equal(negative.total, 0)
assert.equal(negative.used, 0)
assert.equal(negative.uploads, 0)
assert.equal(negative.other, 0)
assert.equal(negative.free, 0)
assert.equal(negative.available, false)

// 全满：无剩余扇区但仍是可用态
const full = storage_slices(1000, 1000, 1000)
assert.equal(full.available, true)
assert.equal(full.free, 0)
assert.equal(full.free_percent, 0)
assert.equal(full.uploads_percent, 100)

/* ------------------------------ 3. 柱状图取数 ----------------------------- */
const categories = [
    { name: '生活', count: 9 },
    { name: '技术', count: 7 },
    { name: '摄影', count: 5 },
    { name: '旅行', count: 4 },
    { name: '音乐', count: 3 },
    { name: '其他', count: 2 },
]
const bars = bar_categories(categories)
assert.equal(bars.length, 5, '柱状图最多 5 根')
assert.ok(bars.every((c) => c.name !== '其他'), '柱状图不得包含「其他」')
assert.deepEqual(
    bars.map((c) => c.name),
    ['生活', '技术', '摄影', '旅行', '音乐'],
    '保持后端发布量降序',
)

assert.equal(bar_categories([{ name: '其他', count: 1 }]).length, 0)
assert.deepEqual(bar_categories([]), [])

/* --------------------------- 4. 概览页源码布局 --------------------------- */
const overview_src = readFileSync(new URL('../src/pages/Admin/Overview.vue', import.meta.url), 'utf-8')

assert.ok(
    !overview_src.includes('items-start justify-between'),
    'KPI/存储卡不得回到图标与文字两端对齐的旧布局',
)
assert.ok(
    (overview_src.match(/items-center gap-3/g) ?? []).length >= 2,
    'KPI 卡与存储卡容器都必须 flex items-center gap-3（图标垂直居中）',
)
assert.ok(
    (overview_src.match(/min-w-0 flex-1 text-center/g) ?? []).length >= 2,
    'KPI 卡与存储卡的文字块都必须 min-w-0 flex-1 text-center（标题/数值/副标题居中）',
)
assert.ok(!overview_src.includes('最近活动'), '「最近活动」面板已整体移除')
assert.ok(!overview_src.includes('查看全部'), '「查看全部」入口随面板移除')

console.log(
    `check-dashboard-ui: ${BACKEND_ACTIONS.length} 个后端动作 + ${BACKEND_OBJECT_TYPES.length} 种对象类型映射完整，存储扇区 6 组边界、柱状图 3 组取数、概览页布局 5 条源码断言全部通过`,
)
