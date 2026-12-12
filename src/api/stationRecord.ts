import apiService, { type UploadOptions } from '@/utils/apiService';
import type { PageResponse } from '@/store/article';

/** 运行情况三值，与后端 service/station_record.py 的 RUN_STATUSES 一致 */
export const RUN_STATUSES = ['正常', '异常', '停机'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/** 一条泵站运行记录（对应后端 StationRecordOut；时间为字符串 YYYY-MM-DD HH:MM:SS） */
export interface StationRecord {
    id: number;
    station_name: string;
    started_at: string;
    ended_at: string;
    /** 运行小时，只由后端按起讫时间计算，前端传值会被忽略 */
    run_hours: number;
    inflow_level: number | null;
    outflow_level: number | null;
    net_head: number | null;
    voltage: number;
    current: number;
    machine_temp: number | null;
    flow_rate: number | null;
    run_status: RunStatus;
    /** 值班人员 */
    operator: string;
    created_by: number | null;
    created_at: string;
}

/** 时间范围参数（R5）：overview 的 year 与 start_date/end_date 互斥，同传后端 400 */
export interface StationRangeQuery {
    /** 自然年（左闭右开：1 月 1 日 00:00 ~ 次年 1 月 1 日） */
    year?: number;
    /** 自定义起始日 YYYY-MM-DD，须与 end_date 成对 */
    start_date?: string;
    /** 自定义结束日 YYYY-MM-DD（含当日），须与 start_date 成对 */
    end_date?: string;
}

/** 单站汇总（对应后端 StationOverviewOut；固定 12 条，按泵站常量顺序） */
export interface StationOverview {
    station_name: string;
    latest_record: StationRecord | null;
    /** 本月 1 日 00:00 起累计运行小时（固定口径，不随范围参数变化） */
    month_run_hours: number;
    /** 所选范围（year 或 start_date~end_date，缺省当前自然年）累计运行小时 */
    year_run_hours: number;
    total_run_hours: number;
    record_count: number;
}

/** 列表查询：空串不传（后端 Optional = None） */
export interface StationRecordQuery extends StationRangeQuery {
    station_name?: string;
    run_status?: RunStatus | '';
    page?: number;
    page_size?: number;
}

/** 创建入参（必填 6 项；其余可选） */
export interface StationRecordCreate {
    station_name: string;
    started_at: string;
    ended_at: string;
    voltage: number;
    current: number;
    operator: string;
    inflow_level?: number | null;
    outflow_level?: number | null;
    net_head?: number | null;
    machine_temp?: number | null;
    flow_rate?: number | null;
    run_status?: RunStatus;
}

/** 更新入参：全部可选；可选数值显式传 null 表示清空，必填字段传 null 后端 400 */
export type StationRecordUpdate = Partial<StationRecordCreate>;

const BASE = '/station-records';

/** 公开汇总（匿名可读，不按账号收敛）；range 为 R5 时间范围参数 */
export function getPublicOverview(range: StationRangeQuery = {}): Promise<StationOverview[]> {
    return apiService.get(`${BASE}/public/overview/`, { ...range }, { skip_auth: true });
}

/** 公开明细分页（匿名可读） */
export function getPublicRecords(params: StationRecordQuery = {}): Promise<PageResponse<StationRecord>> {
    return apiService.get(`${BASE}/public/`, { ...params }, { skip_auth: true });
}

/** 登录态明细分页：超管看全量，普通账号后端强制只看本人 */
export function getRecords(params: StationRecordQuery = {}): Promise<PageResponse<StationRecord>> {
    return apiService.get(`${BASE}/`, { ...params });
}

export function createRecord(data: StationRecordCreate): Promise<StationRecord> {
    return apiService.post(`${BASE}/`, data);
}

export function updateRecord(id: number, data: StationRecordUpdate): Promise<StationRecord> {
    return apiService.patch(`${BASE}/${id}`, data);
}

export function deleteRecord(id: number): Promise<void> {
    return apiService.delete(`${BASE}/${id}`);
}

// —— 导入 / 导出（R7：GET /export、GET /template、POST /import，均需登录） ——

/** 导入结果（对应后端 POST /station-records/import 响应）：成功行数 + 逐行错误报告 */
export interface ImportReport {
    imported: number,
    errors: { row: number, reason: string }[],
}

/** 导出查询：复用列表筛选参数（station_name / run_status / year / start_date~end_date） */
export type StationRecordExportQuery = StationRecordQuery;

/** 过滤空值并拼 URL 查询串（'?' 开头）；无有效参数返回空串，避免多余 '?' */
const build_query = (params: object): string => {
    const entries = Object.entries(params)
        .filter(([, value]) => value !== undefined && value !== null && value !== '');
    if (entries.length === 0) return '';
    return `?${entries
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
        .join('&')}`;
};

/** 按当前筛选条件导出 xlsx（登录；Blob 由页面触发下载，文件名后端给定） */
export function exportRecords(params: StationRecordExportQuery = {}): Promise<Blob> {
    return apiService.download(`${BASE}/export${build_query(params)}`);
}

/** 下载导入模板 xlsx（登录；含 13 列中文表头与示例行，运行小时列标注自动计算） */
export function downloadTemplate(): Promise<Blob> {
    return apiService.download(`${BASE}/template`);
}

/** 导入运行记录 xlsx（登录；multipart 字段名 file，返回成功行数与逐行错误报告） */
export function importRecords(file: File, options: UploadOptions = {}): Promise<ImportReport> {
    return apiService.uploadWithProgress<ImportReport>(`${BASE}/import`, file, options);
}
