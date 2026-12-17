/**
 * 操作日志文案映射（后端 app/service 写入的 action / object_type 全集，见 app/service/operation_log.py 调用点）。
 * - 长中文给日志页（Logs.vue），保持原有措辞；
 * - 两字短标签给概览页活动表（列宽有限）；
 * - 未收录动作：长文案回退英文原值（日志页便于发现后端新增动作），短标签回退「操作」（概览页不出现英文裸串）。
 * 改后端动作表时同步 BACKEND_ACTIONS（scripts/check-dashboard-ui.ts 会因缺映射变红）。
 */
export const ACTION_LABELS: Record<string, string> = {
    create_article: '发布文章',
    update_article: '编辑文章',
    delete_article: '删除文章',
    upload_image: '上传图片',
    delete_image: '删除图片',
    update_image_name: '修改图片名称',
    upload_document: '上传文档',
    delete_document: '删除文档',
    update_document_name: '修改文档名称',
    create_account: '创建用户',
    update_account: '修改用户',
    delete_account: '删除用户',
    dedup_hit: '命中重复文件（秒传）',
    proceed: '正常入库',
    admin_adjust: '调整积分',
    backfill: '回填历史积分',
    import: '导入运行记录',
    export: '导出运行记录',
    create_station_record: '新增运行记录',
    update_station_record: '编辑运行记录',
    delete_station_record: '删除运行记录',
}

/** 概览页短标签：统一两字，避免表格换行 */
export const ACTION_SHORT_LABELS: Record<string, string> = {
    create_article: '新增',
    update_article: '编辑',
    delete_article: '删除',
    upload_image: '上传',
    delete_image: '删除',
    update_image_name: '改名',
    upload_document: '上传',
    delete_document: '删除',
    update_document_name: '改名',
    create_account: '新增',
    update_account: '编辑',
    delete_account: '删除',
    dedup_hit: '秒传',
    proceed: '入库',
    admin_adjust: '调分',
    backfill: '回填',
    import: '导入',
    export: '导出',
    create_station_record: '新增',
    update_station_record: '编辑',
    delete_station_record: '删除',
}

/** 对象类型中文；未收录回退「—」，界面不渲染英文裸串 */
export const OBJECT_TYPE_LABELS: Record<string, string> = {
    article: '文章',
    image: '图片',
    document: '文档',
    account: '账户',
    points: '积分',
    station_record: '运行记录',
}

export const action_text = (action: string): string => ACTION_LABELS[action] || action
export const action_short_text = (action: string): string => ACTION_SHORT_LABELS[action] || '操作'
export const object_type_text = (objectType: string): string => OBJECT_TYPE_LABELS[objectType] || '—'
